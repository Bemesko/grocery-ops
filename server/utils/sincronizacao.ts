// Aplica no banco as operações feitas no celular (#22), na ordem em que chegaram.
import type { Alvo, Catalogo, Operacao, ResultadoOperacao, TipoOperacao } from '../../shared/utils/offline'
import type { Sql } from './db'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Uma operação mais velha que isso conta como feita no limite (relógio errado no celular). */
const IDADE_MAXIMA_MS = 60 * 86_400_000

/** A compra não pode começar agora: há outra em andamento. */
class Esperar extends Error {}

export function lerOperacoes(corpo: unknown): Operacao[] {
  const ops = (corpo as { ops?: unknown } | undefined)?.ops ?? []
  if (!Array.isArray(ops)) erro(400, 'ops deve ser uma lista')
  if (ops.length > 100) erro(400, 'ops: no máximo 100 por envio')
  for (const op of ops) {
    if (!UUID.test(String(op?.id))) erro(400, 'operação sem id')
  }
  return ops as Operacao[]
}

/** Hora do toque, nunca no futuro. */
function horaDaOperacao(em: unknown): Date {
  const agora = Date.now()
  const t = typeof em === 'string' ? Date.parse(em) : NaN
  return Number.isNaN(t) ? new Date(agora) : new Date(Math.min(agora, Math.max(t, agora - IDADE_MAXIMA_MS)))
}

interface Contexto {
  em: Date
  esperando: Set<string>
  /** Cria a compra já encerrada, porque há outra em andamento. */
  encerrada: boolean
}

interface Efeito {
  entidade?: number
  encerrada?: boolean
  aoGravar?: () => unknown
}

async function resolverAlvo(tx: Sql, alvo: Alvo | undefined, ctx: Contexto): Promise<{ id: number; encerrada: boolean }> {
  if (typeof alvo === 'object' && alvo !== null) {
    if (ctx.esperando.has(alvo.op)) throw new Esperar()
    const [op] = UUID.test(String(alvo.op))
      ? await tx`select entidade_id, encerrada from operacao where id = ${alvo.op}`
      : []
    if (!op?.entidadeId) erro(409, 'Depende de uma mudança que não foi aceita')
    return { id: op.entidadeId as number, encerrada: op.encerrada as boolean }
  }
  return { id: inteiro(alvo, 'id', { obrigatorio: true, min: 1 })!, encerrada: false }
}

const executar: Record<TipoOperacao, (tx: Sql, op: Operacao, ctx: Contexto) => Promise<Efeito>> = {
  'lista.adicionar': async (tx, op, { em }) => ({ entidade: (await adicionarDoCorpo(tx, op.corpo, em)).id }),
  'lista.alterar': async (tx, op, ctx) => {
    await alterarNaLista(tx, (await resolverAlvo(tx, op.alvo, ctx)).id, op.corpo)
    return {}
  },
  'lista.remover': async (tx, op, ctx) => {
    await removerDaLista(tx, (await resolverAlvo(tx, op.alvo, ctx)).id, ctx.em)
    return {}
  },
  'lista.comprado': async (tx, op, ctx) => {
    await marcarCompradoNaLista(tx, (await resolverAlvo(tx, op.alvo, ctx)).id, ctx.em)
    return {}
  },
  'lista.reabrir': async (tx, op, ctx) => {
    await reabrirNaLista(tx, (await resolverAlvo(tx, op.alvo, ctx)).id)
    return {}
  },
  'lista.selecionar': async (tx, op) => {
    await selecionarNaLista(tx, op.corpo?.modo)
    return {}
  },
  'compra.comecar': async (tx, op, { em, encerrada }) => ({
    entidade: await comecarCompra(tx, op.corpo, { em, encerrada }),
    encerrada,
  }),
  'compra.registrar': async (tx, op, ctx) => {
    const compra = await resolverAlvo(tx, op.compra, ctx)
    const { id, daLista } = await registrarLinha(tx, compra.id, op.corpo)
    return { entidade: id, aoGravar: () => metricas.itensCarrinho.add(1, { 'grocery.from_list': daLista }) }
  },
  'compra.corrigir': async (tx, op, ctx) => {
    const compra = await resolverAlvo(tx, op.compra, ctx)
    await corrigirLinha(tx, compra.id, (await resolverAlvo(tx, op.alvo, ctx)).id, op.corpo ?? {})
    return {}
  },
  'compra.tirar': async (tx, op, ctx) => {
    const compra = await resolverAlvo(tx, op.compra, ctx)
    await tirarLinha(tx, compra.id, (await resolverAlvo(tx, op.alvo, ctx)).id)
    return {}
  },
  'compra.finalizar': async (tx, op, ctx) => {
    const { id, encerrada } = await resolverAlvo(tx, op.compra, ctx)
    await finalizarCompra(tx, id, op.corpo, { em: ctx.em, encerrada })
    const resumo = await resumoCompra(tx, id)
    return { entidade: id, aoGravar: () => anotarFinalizada(resumo) }
  },
  'compra.cancelar': async (tx, op, ctx) => {
    const { id, encerrada } = await resolverAlvo(tx, op.compra, ctx)
    await cancelarCompra(tx, id, { em: ctx.em, encerrada })
    return {}
  },
}

/**
 * Uma operação, uma transação: o efeito e o registro em `operacao` entram juntos ou nenhum entra.
 * Dois envios simultâneos do mesmo id: o segundo espera o primeiro no insert e devolve o resultado dele.
 */
async function aplicar(sql: Sql, op: Operacao, ctx: Contexto): Promise<number | null> {
  let aoGravar: Efeito['aoGravar']
  const entidade = await sql.begin(async (transacao) => {
    const tx = transacao as unknown as Sql
    const [nova] = await tx`
      insert into operacao (id, tipo) values (${op.id}, ${op.tipo}) on conflict (id) do nothing returning id
    `
    if (!nova) {
      const [feita] = await tx`select entidade_id from operacao where id = ${op.id}`
      return (feita?.entidadeId as number | null) ?? null
    }
    // Recusa só esta (celular com o app desatualizado): o resto do lote segue.
    if (!Object.hasOwn(executar, op.tipo)) erro(400, 'Atualize o app: mudança desconhecida')
    const efeito = await executar[op.tipo](tx, op, ctx)
    aoGravar = efeito.aoGravar
    await tx`
      update operacao set entidade_id = ${efeito.entidade ?? null}, encerrada = ${efeito.encerrada ?? false}
      where id = ${op.id}
    `
    return efeito.entidade ?? null
  })
  aoGravar?.()
  return entidade as number | null
}

/**
 * Aplica as operações em ordem. Uma recusa (4xx) não impede as seguintes; uma falha do servidor
 * para ali, e o resto volta no próximo envio.
 */
export async function aplicarOperacoes(sql: Sql, ops: Operacao[]): Promise<ResultadoOperacao[]> {
  const resultados: ResultadoOperacao[] = []
  const esperando = new Set<string>()
  for (const op of ops) {
    const ctx: Contexto = { em: horaDaOperacao(op.em), esperando, encerrada: false }
    try {
      let entidade: number | null
      try {
        entidade = await aplicar(sql, op, ctx)
      } catch (e) {
        if (!ehOutraEmAndamento(e)) throw e
        // As duas compras ficam separadas: a que já terminou entra pronta; a outra espera no celular.
        if (!op.encerrada) throw new Esperar()
        entidade = await aplicar(sql, op, { ...ctx, encerrada: true })
      }
      resultados.push({ id: op.id, estado: 'ok', entidade })
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode ?? 500
      if (e instanceof Esperar) {
        esperando.add(op.id)
        resultados.push({ id: op.id, estado: 'esperar' })
      } else if (status >= 400 && status < 500) {
        const mensagem = (e as Error).message
        log('warn', 'operação do celular recusada', { operacao: op.id, tipo: op.tipo, status, erro: mensagem })
        resultados.push({ id: op.id, estado: 'recusada', erro: { status, mensagem } })
      } else {
        if (ehFalhaDeConexao(e)) throw erroSemBanco()
        log('error', 'operação do celular falhou', { operacao: op.id, tipo: op.tipo, erro: String(e) })
        resultados.push({ id: op.id, estado: 'erro', erro: { status, mensagem: 'O servidor falhou ao gravar' } })
        break
      }
    }
  }
  return resultados
}

/** O que muda pouco: itens com preços, categorias e sugestões de recompra. */
export async function montarCatalogo(sql: Sql): Promise<Catalogo> {
  const hoje = hojeSP()
  const dia = await diaPreferido(sql)
  return {
    itens: await montarItens(sql),
    categorias: await montarCategorias(sql),
    proxima: await sugestoesDeRecompra(sql, hoje, dia, 'proxima'),
    seguinte: await sugestoesDeRecompra(sql, hoje, dia, 'seguinte'),
  }
}
