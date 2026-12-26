// Modelo celular × servidor (#22, docs/produto-v1.md, "Sem conexão"). As mesmas regras existem duas
// vezes: em `projetar`, no celular, e em SQL, no servidor. Aqui uma pessoa sorteada mexe na lista e
// compra, e a fila vai em lotes de qualquer tamanho. A lei: enviar nunca muda o que está na tela.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, it } from 'node:test'
import * as fc from 'fast-check'
import * as contrato from '../../shared/contratos/api.ts'
import type { ItemResumo, ListaItem } from '../../shared/types/api.ts'
import { hojeSP, somarDias } from '../../shared/utils/datas.ts'
import { comEncerradas, mudamItens, projetar, type Alvo, type Foto, type Operacao, type RespostaSincronizacao, type TipoOperacao, type Visao } from '../../shared/utils/offline.ts'
import { iniciarAmbiente, type Ambiente } from '../apoio/ambiente.ts'
import { clienteApi, conforme } from '../apoio/api.ts'
import { dadosLinha } from '../apoio/geradores-compras.ts'
import { execucoes } from '../apoio/geradores.ts'

let amb: Ambiente
let api: ReturnType<typeof clienteApi>
before(async () => {
  amb = await iniciarAmbiente()
  api = clienteApi(amb.url)
})
after(() => amb.encerrar())

/** O mesmo que app/composables/useOffline.ts faz, sem navegador. */
class Celular {
  foto!: Foto
  fila: Operacao[] = []
  ids: Record<string, number> = {}
  /** A última linha tirada da lista, para o "Desfazer". */
  tirada: { alvo: Alvo; linha: ListaItem } | null = null
  private porLocal = new Map<number, Operacao>()
  private local = 0
  private em = 0

  get visao(): Visao {
    return projetar(this.foto, this.fila, this.ids)
  }
  alvo(id: number): Alvo {
    return id < 0 ? { op: this.porLocal.get(id)!.id } : id
  }
  corpoDoItem(id: number) {
    const { nome, categoriaId } = this.porLocal.get(id + 1)?.corpo ?? {}
    return id < 0 ? { nome, categoriaId } : { itemId: id }
  }
  tocar(tipo: TipoOperacao, dados: Partial<Operacao> = {}) {
    this.local -= 2
    this.em = Math.max(Date.now(), this.em + 1)
    const op: Operacao = { id: randomUUID(), tipo, em: new Date(this.em).toISOString(), local: this.local, ...structuredClone(dados) }
    this.porLocal.set(op.local, op)
    this.fila.push(op)
  }
  async enviar(quantas = this.fila.length, inicio = false) {
    const ops = comEncerradas(this.fila).slice(0, quantas)
    const catalogo = inicio || mudamItens(this.foto, ops, this.ids)
    const pedir = async () => conforme(contrato.respostaSincronizacao, await api.post('/api/sincronizar', { ops, catalogo })) as RespostaSincronizacao
    const r = await pedir()
    assert.deepEqual(r.resultados.map((x) => [x.estado, x.erro]), ops.map(() => ['ok', undefined]), 'o servidor recusou um toque que a tela ofereceu')
    for (const x of r.resultados) if (x.entidade) this.ids[x.id] = x.entidade
    this.fila = this.fila.slice(quantas)
    this.foto = { em: '', lista: r.lista, atual: r.atual, catalogo: r.catalogo ?? this.foto.catalogo }
    return { r, pedir }
  }
}

/** O que a pessoa vê: sem os ids (provisórios até o envio) nem as contagens de uso. */
function tela({ lista, atual, itens }: Visao) {
  const semIds = (x: object | null) =>
    x && Object.fromEntries(Object.entries(x).filter(([k]) => !['id', 'itemId', 'listaItemId', 'criadoEm'].includes(k)))
  return {
    lista: lista.itens.map(semIds),
    compraDaLista: semIds(lista.compraAtual),
    budget: lista.budget,
    compra: semIds(atual.compra),
    carrinho: atual.itens.map(semIds),
    pendentes: atual.pendentes.map(semIds),
    budgetDaCompra: atual.budget,
    itens: itens
      .map(({ id: _i, usos: _u, compras: _c, ...i }: ItemResumo) => i)
      .sort((a, b) => (a.nome < b.nome ? -1 : 1)),
  }
}

const n = fc.nat(50)
const nome = fc.constantFrom('Café', 'cafe', 'Manga', 'Pão', 'PAO', 'Queijo', 'Água', 'Mandioca', 'Aipim')
const quantidade = fc.constantFrom(null, '2', '300 g', '1,5 kg', '2 pacotes', '3 un', 'umas')
const boolean = () => fc.boolean()
const toque = fc.oneof(
  fc.record({ t: fc.constant('novo' as const), nome, categoriaId: fc.integer({ min: 1, max: 3 }), nestaIda: boolean() }),
  fc.record({ t: fc.constant('existente' as const), n, nestaIda: boolean() }),
  fc.record({
    t: fc.constant('alterar' as const), n,
    corpo: fc.oneof(
      fc.record({ quantidade }), fc.record({ variante: fc.constantFrom(null, 'integral') }), fc.record({ prioritario: boolean() }), fc.record({ nestaIda: boolean() }),
    ),
  }),
  { weight: 2, arbitrary: fc.record({ t: fc.constant('sair' as const), n, tipo: fc.constantFrom('lista.remover' as const, 'lista.comprado' as const) }) },
  { weight: 2, arbitrary: fc.record({ t: fc.constant('desfazer' as const) }) },
  fc.record({ t: fc.constant('selecionar' as const), modo: fc.constantFrom('prioritarios', 'todos', 'nenhum') }),
  { weight: 3, arbitrary: fc.record({ t: fc.constant('comecar' as const), n, levarTudo: boolean() }) },
  { weight: 4, arbitrary: fc.record({ t: fc.constant('registrar' as const), n, de: fc.constantFrom('pendentes', 'itens', 'nome'), nome, dados: dadosLinha }) },
  { weight: 2, arbitrary: fc.record({ t: fc.constant('corrigir' as const), n, dados: dadosLinha, soPreco: boolean() }) },
  fc.record({ t: fc.constant('tirar' as const), n }),
  { weight: 2, arbitrary: fc.record({ t: fc.constant('finalizar' as const), totalNota: fc.option(fc.integer({ min: 1, max: 50_000 })) }) },
  fc.record({ t: fc.constant('cancelar' as const) }),
  { weight: 3, arbitrary: fc.record({ t: fc.constant('enviar' as const), quantas: fc.integer({ min: 1, max: 12 }), repetir: boolean() }) },
)
type Toque = typeof toque extends fc.Arbitrary<infer T> ? T : never

/** Faz o toque, se a tela o oferece agora. Devolve se fez. */
function fazer(c: Celular, q: Exclude<Toque, { t: 'enviar' }>): boolean {
  const { visao } = c
  const { lista, atual, itens } = visao
  const um = <T>(xs: T[], i: number): T | undefined => xs[i % xs.length]
  const compra = atual.compra && c.alvo(atual.compra.id)
  switch (q.t) {
    case 'novo':
      c.tocar('lista.adicionar', { corpo: { nome: q.nome, categoriaId: q.categoriaId, nestaIda: q.nestaIda } })
      return true
    case 'existente':
      c.tocar('lista.adicionar', { corpo: { ...c.corpoDoItem(um(itens, q.n)!.id), nestaIda: q.nestaIda } })
      return true
    case 'alterar': {
      const l = um(lista.itens, q.n)
      if (l) c.tocar('lista.alterar', { alvo: c.alvo(l.id), corpo: q.corpo })
      return Boolean(l)
    }
    case 'sair': {
      const l = um(lista.itens, q.n)
      if (!l) return false
      c.tocar(q.tipo, { alvo: c.alvo(l.id) })
      c.tirada = { alvo: c.alvo(l.id), linha: l }
      return true
    }
    case 'desfazer': {
      const { tirada } = c
      c.tirada = null
      // Se o item já foi anotado de novo, o servidor recusa e o celular não mostra nada.
      if (!tirada || lista.itens.some((l) => l.nome === tirada.linha.nome)) return false
      c.tocar('lista.reabrir', tirada)
      return true
    }
    case 'selecionar':
      c.tocar('lista.selecionar', { corpo: { modo: q.modo } })
      return true
    case 'comecar':
      if (compra) return false
      c.tocar('compra.comecar', { corpo: { mercadoId: um(lista.mercados, q.n)!.id, levarTudo: q.levarTudo } })
      return true
    case 'registrar': {
      if (!compra) return false
      const { categoriaId, ...dados } = q.dados
      const item = q.de === 'pendentes' ? um(atual.pendentes, q.n)?.itemId : q.de === 'itens' ? um(itens, q.n)!.id : undefined
      c.tocar('compra.registrar', { compra, corpo: { ...dados, ...(item ? c.corpoDoItem(item) : { nome: q.nome, categoriaId }) } })
      return true
    }
    case 'corrigir': {
      const l = um(atual.itens, q.n)
      if (!compra || !l) return false
      const { categoriaId: _c, ...novos } = q.dados
      const { unidade, unidades, precoCheio, variante, embalagem } = l
      const mesmos = { ...novos, unidade, quantidade: l.quantidade, unidades, precoCheio, variante, embalagem }
      c.tocar('compra.corrigir', { compra, alvo: c.alvo(l.id), corpo: { ...(q.soPreco ? mesmos : novos) } })
      return true
    }
    case 'tirar': {
      const l = um(atual.itens, q.n)
      if (!compra || !l) return false
      c.tocar('compra.tirar', { compra, alvo: c.alvo(l.id) })
      return true
    }
    case 'finalizar':
      if (compra) c.tocar('compra.finalizar', { compra, corpo: { totalNota: q.totalNota } })
      return Boolean(compra)
    case 'cancelar':
      if (compra) c.tocar('compra.cancelar', { compra })
      return Boolean(compra)
  }
}

/** Uma casa com histórico: café por unidade nos dois mercados, manga por kg e por unidade, aipim com outro nome. */
async function preparar() {
  await amb.limpar()
  const { sql } = amb
  const dia = (d: number) => somarDias(hojeSP(), -d)
  await sql`insert into mercado (nome) values ('Mercado A'), ('Mercado B')`
  await sql`
    insert into item (nome, nome_normalizado, categoria_id, unidade, embalagem_qtd, embalagem_unidade)
    values ('Café', 'cafe', 6, 'un', 500, 'g'), ('Manga', 'manga', 1, 'kg', null, null), ('Aipim', 'aipim', 1, 'kg', null, null)`
  await sql`insert into item_alias (alias_normalizado, alias, item_id) values ('mandioca', 'Mandioca', 3)`
  for (const [i, d] of [20, 10].entries()) {
    await sql`insert into compra (mercado_id, data, status, finalizada_em) values (${i + 1}, ${dia(d)}, 'finalizada', ${new Date(`${dia(d)}T12:00:00-03:00`)})`
  }
  await sql`
    insert into compra_item (compra_id, item_id, unidade, quantidade, preco_unitario_centavos, total_centavos, embalagem_qtd, embalagem_unidade)
    values (1, 1, 'un', 1, 2000, 2000, 500, 'g'), (1, 2, 'un', 3, 400, 1200, null, null),
      (2, 1, 'un', 2, 1500, 3000, 250, 'g'), (2, 2, 'kg', 0.9, 1100, 990, null, null)`
  await sql`insert into lista_item (item_id, quantidade) values (1, null), (2, '2')`
  await sql`insert into recarga (nome, valor_centavos, dia, desde) values ('VR', 60000, 1, ${dia(40)})`
  await sql`insert into saldo_ajuste (em, saldo_centavos) values (now() - interval '30 days', 80000)`
}

describe('modelo celular × servidor', () => {
  it('enviar a fila, em lotes de qualquer tamanho, nunca muda o que está na tela', async () => {
    const vistos = new Map<string, number>()
    await fc.assert(
      fc.asyncProperty(fc.array(toque, { minLength: 4, maxLength: 30, size: 'max' }), async (toques) => {
        await preparar()
        const c = new Celular()
        await c.enviar(0, true)
        const feitos: string[] = []
        async function enviar(quantas?: number, repetir = false) {
          const antes = tela(c.visao)
          const { r, pedir } = await c.enviar(quantas)
          assert.deepEqual(tela(c.visao), antes, `a tela mudou ao enviar, depois de: ${feitos.join(', ')}`)
          if (!repetir) return
          const { resultados, lista, atual } = await pedir()
          assert.deepEqual({ resultados, lista, atual }, { resultados: r.resultados, lista: r.lista, atual: r.atual }, 'reenviar o mesmo lote mudou algo')
        }
        for (const q of toques) {
          if (q.t === 'enviar') await enviar(q.quantas, q.repetir)
          else if (!fazer(c, q)) continue
          feitos.push(q.t === 'enviar' ? `enviar(${q.quantas})` : c.fila.at(-1)!.tipo)
          vistos.set(q.t, (vistos.get(q.t) ?? 0) + 1)
        }
        await enviar()
        // `limpar`, no próximo preparar(), confere as leis do banco.
      }),
      { seed: 20_261_227, ...execucoes(100) },
    )
    if (process.env.FC_SEED) return
    for (const t of ['novo', 'existente', 'alterar', 'sair', 'desfazer', 'selecionar', 'comecar', 'registrar', 'corrigir', 'tirar', 'finalizar', 'cancelar', 'enviar']) {
      assert.ok((vistos.get(t) ?? 0) >= 10, `quase não exercitou "${t}": ${vistos.get(t) ?? 0} vezes`)
    }
  })
})
