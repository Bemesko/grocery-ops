// Lista e Mercado sem conexão (#22, docs/produto-v1.md, "Sem conexão"). A tela é sempre
// `projetar(foto, fila)`: a última resposta do servidor mais as operações que ainda não foram
// enviadas. Funções puras: o armazenamento e o envio ficam em app/composables/useOffline.ts, e a
// aplicação no banco em server/utils/sincronizacao.ts.
import type {
  Categoria,
  Compra,
  CompraItem,
  DadosLinha,
  ItemResumo,
  ListaItem,
  Mercado,
  PendenteMercado,
  RespostaCompraAtual,
  RespostaLista,
  Sugestao,
} from '../types/api.ts'
import type { BaseBudget } from './budget.ts'
import { hojeSP } from './datas.ts'
import {
  estimarNoMercado,
  estimarPorMercado,
  quantidadeEstimada,
  referenciaPara,
  referenciasDoItem,
  variacaoDePreco,
} from './estimativas.ts'
import { limparNome, normalizarNome, totalItem } from './texto.ts'

/** Algo que já existe no servidor (id) ou que uma operação anterior criou (id da operação). */
export type Alvo = number | { op: string }

export type TipoOperacao =
  | 'lista.adicionar'
  | 'lista.alterar'
  | 'lista.remover'
  | 'lista.comprado'
  | 'lista.reabrir'
  | 'lista.selecionar'
  | 'compra.comecar'
  | 'compra.registrar'
  | 'compra.corrigir'
  | 'compra.tirar'
  | 'compra.finalizar'
  | 'compra.cancelar'

export interface Operacao {
  /** UUID gerado no celular: o servidor aplica cada um uma vez só. */
  id: string
  tipo: TipoOperacao
  /** Hora do toque (ISO). Vira a data da compra, mesmo se o envio for dias depois. */
  em: string
  /** Linha da lista ou do carrinho. */
  alvo?: Alvo
  compra?: Alvo
  corpo?: Record<string, unknown>
  /** Só em compra.comecar: a fila também tem o fim dela (pode entrar mesmo havendo outra). */
  encerrada?: boolean
  // Daqui para baixo, só o celular usa.
  /** Id provisório (negativo) do que a operação cria; o item novo fica com `local - 1`. */
  local: number
  /** Nome mostrado na lista de pendentes e recusadas. */
  nome?: string
  /** A linha tirada da lista, para reabrir sem conexão. */
  linha?: ListaItem
}

export interface ResultadoOperacao {
  id: string
  /** esperar: há outra compra em andamento. erro: falha do servidor, tenta de novo depois. */
  estado: 'ok' | 'esperar' | 'recusada' | 'erro'
  /** Id do que a operação criou. */
  entidade?: number | null
  erro?: { status: number; mensagem: string }
}

/** Parte pesada da foto: só vem quando pedida ou quando muda. */
export interface Catalogo {
  itens: ItemResumo[]
  categorias: Categoria[]
  proxima: Sugestao[]
  seguinte: Sugestao[]
}

export interface RespostaSincronizacao {
  resultados: ResultadoOperacao[]
  lista: RespostaLista
  atual: RespostaCompraAtual
  catalogo: Catalogo | null
}

export interface Foto {
  /** Quando o servidor respondeu (ISO, relógio do celular). */
  em: string
  lista: RespostaLista
  atual: RespostaCompraAtual
  catalogo: Catalogo
}

/** Compra finalizada neste celular que o servidor ainda não recebeu. */
export interface CompraFechada {
  id: number
  mercado: string
  data: string
  total: number
  itens: number
  foraDaLista: number
  budget: BaseBudget
}

export interface Visao {
  lista: RespostaLista
  atual: RespostaCompraAtual
  itens: ItemResumo[]
  proxima: Sugestao[]
  seguinte: Sugestao[]
  fechadas: CompraFechada[]
}

/**
 * O servidor recusou uma operação guardada (4xx): ela nunca vai passar do jeito que está. Ex.: o
 * outro celular já tirou o item da lista (404), ou excluiu a compra (404) ou a cancelou (409).
 *
 * - 'descartar': some sem dizer nada.
 * - 'avisar': some, com um aviso na tela.
 * - 'guardar': fica em Ajustes → "Envio pendente", para tentar de novo ou descartar à mão.
 *
 * TODO(Bemesko): ajuste ao que vocês esperam no dia a dia. O padrão nunca perde um preço digitado,
 * e silencia só o que o outro celular já resolveu.
 */
export function aoRecusar(op: Operacao, erro: { status: number }): 'descartar' | 'avisar' | 'guardar' {
  if (op.tipo === 'compra.registrar' || op.tipo === 'compra.corrigir' || op.tipo === 'compra.finalizar') return 'guardar'
  if (op.tipo === 'compra.comecar' || op.tipo === 'lista.adicionar') return 'guardar'
  if (erro.status === 404 || erro.status === 409) return 'descartar'
  return 'avisar'
}

/** Marca o começo das compras que a própria fila também termina. */
export function comEncerradas(fila: Operacao[]): Operacao[] {
  const terminadas = new Set(
    fila
      .filter((o) => o.tipo === 'compra.finalizar' || o.tipo === 'compra.cancelar')
      .map((o) => (typeof o.compra === 'object' ? o.compra.op : '')),
  )
  return fila.map((o) => (o.tipo === 'compra.comecar' && terminadas.has(o.id) ? { ...o, encerrada: true } : o))
}

const porPrioridadeENome = (a: { prioritario: boolean; nome: string }, b: { prioritario: boolean; nome: string }) =>
  Number(b.prioritario) - Number(a.prioritario) || a.nome.localeCompare(b.nome, 'pt-BR')

/**
 * O que a tela mostra. `ids` traduz a operação que criou algo no id dele, quando o servidor já
 * respondeu; o que ainda está na fila usa o id provisório.
 */
export function projetar(foto: Foto, fila: Operacao[], ids: Record<string, number> = {}): Visao {
  // Sem operações, a foto vale como veio.
  if (!fila.length) {
    const { itens, proxima, seguinte } = foto.catalogo
    const naLista = new Set(foto.lista.itens.map((l) => l.itemId))
    const fora = (s: Sugestao) => !naLista.has(s.itemId)
    // A mesma ordem com ou sem fila (a do banco depende da collation): a linha não pula ao ser enviada.
    return {
      lista: { ...foto.lista, itens: [...foto.lista.itens].sort(porPrioridadeENome) },
      atual: { ...foto.atual, pendentes: [...foto.atual.pendentes].sort(porPrioridadeENome) },
      itens,
      proxima: proxima.filter(fora),
      seguinte: seguinte.filter(fora),
      fechadas: [],
    }
  }

  const provisorios = new Map(fila.map((o) => [o.id, o.local]))
  const idDe = (alvo: Alvo | undefined): number | undefined =>
    typeof alvo === 'object' ? (ids[alvo.op] ?? provisorios.get(alvo.op)) : alvo

  const mercados: Mercado[] = foto.lista.mercados
  const nomesMercados = new Map(mercados.map((m) => [m.id, m.nome]))
  const itens = foto.catalogo.itens.map((i) => ({ ...i }))
  const itemPorId = new Map(itens.map((i) => [i.id, i]))
  const estimadosPeloServidor = new Map(foto.atual.pendentes.map((p) => [p.listaItemId, p]))
  let lista = foto.lista.itens.map((l) => ({ ...l }))
  let compra: Compra | null = foto.atual.compra && { ...foto.atual.compra }
  let linhas: CompraItem[] = foto.atual.itens.map((l) => ({ ...l }))
  let budget: BaseBudget = { ...foto.atual.budget }
  const fechadas: CompraFechada[] = []

  function resolverItem(op: Operacao): ItemResumo | null {
    const c = op.corpo ?? {}
    if (c.itemId) return itemPorId.get(c.itemId as number) ?? null
    const nome = limparNome(String(c.nome ?? ''))
    const chave = normalizarNome(nome)
    const existente =
      itens.find((i) => normalizarNome(i.nome) === chave) ??
      itens.find((i) => i.aliases.some((a) => normalizarNome(a) === chave))
    if (existente) return existente
    const novo: ItemResumo = {
      id: op.local - 1,
      nome,
      categoriaId: c.categoriaId as number,
      unidade: (c.unidade as ItemResumo['unidade']) ?? 'un',
      usos: 1,
      compras: 0,
      aliases: [],
      embalagem: null,
      ultimaQuantidade: null,
      precos: {},
    }
    itens.push(novo)
    itemPorId.set(novo.id, novo)
    return novo
  }

  function estimarLinha(l: ListaItem) {
    const item = itemPorId.get(l.itemId)
    if (!item) return
    const qtd = quantidadeEstimada(l.quantidade, item.ultimaQuantidade?.[item.unidade], item.unidade)
    Object.assign(l, estimarPorMercado(referenciasDoItem(item.precos, item.unidade), qtd, item.embalagem))
  }

  /** Preenche a linha do carrinho como o servidor fará (server/utils/carrinho.ts). */
  function preencher(l: CompraItem, d: DadosLinha) {
    const refs = referenciasDoItem(itemPorId.get(l.itemId)?.precos, d.unidade)
    const estimado = () => referenciaPara(refs, compra!.mercadoId)?.preco ?? 0
    // Continuar "sem preço" na mesma unidade mantém a estimativa que a linha já tem.
    const mantem = l.precoPendente && l.unidade === d.unidade
    l.unidade = d.unidade
    l.quantidade = d.quantidade
    l.precoUnitario = d.precoPendente ? (mantem ? l.precoUnitario : estimado()) : (d.precoUnitario ?? l.precoUnitario)
    l.precoPendente = d.precoPendente
    l.precoCheio = d.precoCheio
    l.variante = d.variante
    l.unidades = d.unidade === 'kg' ? d.unidades : null
    l.embalagem = d.unidade === 'un' ? d.embalagem : null
    l.total = totalItem(l.quantidade, l.precoUnitario)
    l.variacao = variacaoDePreco(refs, nomesMercados, compra!.mercadoId, l.precoUnitario, l.embalagem, l.variante)
  }

  const daCompra = (op: Operacao) => compra !== null && idDe(op.compra) === compra.id
  const tirarDaLista = (op: Operacao) => {
    const id = idDe(op.alvo)
    lista = lista.filter((l) => l.id !== id)
  }

  const aplicar: Record<TipoOperacao, (op: Operacao) => void> = {
    'lista.adicionar': (op) => {
      const c = op.corpo ?? {}
      const item = resolverItem(op)
      if (!item) return
      const quantidade = (c.quantidade as string | null) ?? null
      const aberto = lista.find((l) => l.itemId === item.id)
      if (aberto) {
        aberto.nestaIda ||= Boolean(c.nestaIda)
        if (quantidade) aberto.quantidade = quantidade
        return
      }
      const nova: ListaItem = {
        id: op.local,
        itemId: item.id,
        nome: item.nome,
        categoriaId: item.categoriaId,
        unidade: item.unidade,
        quantidade,
        variante: null,
        prioritario: Boolean(c.prioritario),
        nestaIda: Boolean(compra) || Boolean(c.nestaIda),
        criadoEm: op.em,
        origem: 'app',
        estimativas: {},
        porConteudo: [],
      }
      estimarLinha(nova)
      lista.push(nova)
    },
    'lista.alterar': (op) => {
      const l = lista.find((x) => x.id === idDe(op.alvo))
      if (!l) return
      Object.assign(l, op.corpo)
      if (op.corpo && 'quantidade' in op.corpo) {
        estimarLinha(l)
        estimadosPeloServidor.delete(l.id)
      }
    },
    'lista.remover': tirarDaLista,
    'lista.comprado': tirarDaLista,
    'lista.reabrir': (op) => {
      const id = idDe(op.alvo)
      if (op.linha && id !== undefined && !lista.some((l) => l.id === id || l.itemId === op.linha!.itemId)) {
        lista.push({ ...op.linha, id })
      }
    },
    'lista.selecionar': (op) => {
      const modo = op.corpo?.modo
      for (const l of lista) l.nestaIda = modo === 'prioritarios' ? l.prioritario : modo === 'todos'
    },
    'compra.comecar': (op) => {
      const mercadoId = op.corpo?.mercadoId as number
      if (op.corpo?.levarTudo || !lista.some((l) => l.nestaIda)) for (const l of lista) l.nestaIda = true
      compra = {
        id: ids[op.id] ?? op.local,
        mercadoId,
        mercado: nomesMercados.get(mercadoId) ?? '',
        status: 'em_andamento',
        data: hojeSP(new Date(op.em)),
        origem: 'app',
        totalNota: null,
        total: 0,
        totalItens: 0,
      }
      linhas = []
      estimadosPeloServidor.clear()
    },
    'compra.registrar': (op) => {
      if (!daCompra(op)) return
      const item = resolverItem(op)
      if (!item) return
      const d = op.corpo as DadosLinha | undefined
      if (!d) return
      item.unidade = d.unidade
      if (d.unidade === 'un') item.embalagem ??= d.embalagem
      const naLista = lista.some((l) => l.itemId === item.id) && !linhas.some((l) => l.itemId === item.id && l.daLista)
      const nova = {
        id: op.local,
        itemId: item.id,
        nome: item.nome,
        categoriaId: item.categoriaId,
        daLista: naLista,
        precoPendente: false,
        precoUnitario: 0,
      } as CompraItem
      preencher(nova, d)
      linhas.push(nova)
    },
    'compra.corrigir': (op) => {
      const l = daCompra(op) ? linhas.find((x) => x.id === idDe(op.alvo)) : undefined
      const d = op.corpo as DadosLinha | undefined
      if (l && d) preencher(l, d)
    },
    'compra.tirar': (op) => {
      if (daCompra(op)) linhas = linhas.filter((l) => l.id !== idDe(op.alvo))
    },
    'compra.finalizar': (op) => {
      if (!daCompra(op) || !compra) return
      const data = hojeSP(new Date(op.em))
      const total = (op.corpo?.totalNota as number | null) ?? compra.totalNota ?? linhas.reduce((s, l) => s + l.total, 0)
      if (budget.configurado) {
        const naSemana = data >= budget.inicio && data <= budget.fim
        budget = {
          ...budget,
          saldo: budget.saldo - total,
          gastoPeriodo: budget.gastoPeriodo + (naSemana ? total : 0),
          saldoInicioPeriodo: budget.saldoInicioPeriodo - (naSemana ? 0 : total),
        }
      }
      for (const l of linhas) {
        const item = itemPorId.get(l.itemId)
        if (!item) continue
        item.ultimaQuantidade = { ...(item.ultimaQuantidade ?? {}), [l.unidade]: l.quantidade }
        if (l.precoPendente) continue
        const { precoUnitario: preco, quantidade, variante, embalagem } = l
        const ref = { preco, quantidade, variante, data, embalagem }
        item.precos = { ...item.precos, [compra.mercadoId]: { ...item.precos[compra.mercadoId], [l.unidade]: ref } }
      }
      const pegos = new Set(linhas.filter((l) => l.daLista).map((l) => l.itemId))
      lista = lista.filter((l) => !pegos.has(l.itemId))
      for (const l of lista) l.nestaIda = false
      fechadas.push({
        id: compra.id,
        mercado: compra.mercado,
        data,
        total,
        itens: linhas.length,
        foraDaLista: linhas.filter((l) => l.daLista === false).length,
        budget,
      })
      encerrar()
    },
    'compra.cancelar': (op) => {
      if (daCompra(op)) encerrar()
    },
  }

  /** Sai da compra; se o servidor tem outra em andamento (do outro celular), ela volta a aparecer. */
  function encerrar() {
    const outra = foto.atual.compra
    const volta = outra && outra.id !== compra?.id ? outra : null
    compra = volta && { ...volta }
    linhas = volta ? foto.atual.itens.map((l) => ({ ...l })) : []
  }

  for (const op of fila) aplicar[op.tipo](op)

  lista.sort(porPrioridadeENome)
  const noCarrinho = new Set(linhas.filter((l) => l.daLista).map((l) => l.itemId))
  const emCurso = compra as Compra | null
  const pendentes: PendenteMercado[] = !emCurso
    ? []
    : lista
        .filter((l) => !noCarrinho.has(l.itemId))
        .map((l) => {
          const item = itemPorId.get(l.itemId)
          const doServidor = estimadosPeloServidor.get(l.id)
          const estimado =
            doServidor || !item
              ? { estimativa: doServidor?.estimativa ?? null, estimativaOutroMercado: doServidor?.estimativaOutroMercado ?? false }
              : estimarNoMercado(
                  referenciasDoItem(item.precos, item.unidade),
                  emCurso.mercadoId,
                  quantidadeEstimada(l.quantidade, item.ultimaQuantidade?.[item.unidade], item.unidade),
                  item.embalagem,
                )
          const { itemId, nome, categoriaId, unidade, quantidade, variante, prioritario, nestaIda } = l
          return { listaItemId: l.id, itemId, nome, categoriaId, unidade, quantidade, variante, prioritario, nestaIda, ...estimado }
        })
  const abertos = new Set(lista.map((l) => l.itemId))
  const foraDaLista = (s: Sugestao) => !abertos.has(s.itemId)
  return {
    lista: {
      itens: lista,
      mercados,
      budget,
      compraAtual: emCurso && { id: emCurso.id, mercadoId: emCurso.mercadoId, mercado: emCurso.mercado },
    },
    atual: { compra: emCurso, itens: linhas, pendentes, budget },
    itens,
    proxima: foto.catalogo.proxima.filter(foraDaLista),
    seguinte: foto.catalogo.seguinte.filter(foraDaLista),
    fechadas,
  }
}
