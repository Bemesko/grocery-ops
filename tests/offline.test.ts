// Projeção da lista e do carrinho sem conexão (#22). Rode com `make unit`. A comparação com o que o
// servidor grava está em tests/integracao/sincronizar.test.ts.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ItemResumo, ListaItem } from '../shared/types/api.ts'
import { aoRecusar, comEncerradas, projetar, type Foto, type Operacao, type TipoOperacao } from '../shared/utils/offline.ts'

const budget = {
  configurado: true, saldo: 50_000, gastoPeriodo: 0, saldoInicioPeriodo: 50_000, semana: '2026-12-21', inicio: '2026-12-23',
  fim: '2026-12-29', diaPreferido: '2026-12-25', fimCiclo: '2026-12-31', semanasRestantes: 1,
}
const item = (id: number, nome: string, extra: Partial<ItemResumo> = {}): ItemResumo => ({
  id, nome, categoriaId: 1, unidade: 'un', usos: 1, compras: 0, aliases: [], embalagem: null, ultimaQuantidade: null, precos: {}, ...extra,
})
const naLista = (id: number, itemId: number, nome: string, extra: Partial<ListaItem> = {}): ListaItem => ({
  id, itemId, nome, categoriaId: 1, unidade: 'un', quantidade: null, variante: null, prioritario: false, nestaIda: false,
  criadoEm: '2026-12-20T12:00:00Z', origem: 'app', estimativas: {}, porConteudo: [], ...extra,
})
const leite = item(1, 'Leite', {
  aliases: ['Leite integral'],
  precos: { 7: { preco: 500, quantidade: 2, variante: null, data: '2026-12-10', embalagem: null } },
  ultimaQuantidade: 2,
})
const foto: Foto = {
  em: '',
  lista: { itens: [naLista(10, 1, 'Leite'), naLista(11, 2, 'Pão', { prioritario: true })], mercados: [{ id: 7, nome: 'A' }, { id: 8, nome: 'B' }], budget, compraAtual: null },
  atual: { compra: null, itens: [], pendentes: [], budget },
  catalogo: { itens: [leite, item(2, 'Pão')], categorias: [], proxima: [], seguinte: [] },
}
let n = 0
const op = (tipo: TipoOperacao, dados: Partial<Operacao> = {}): Operacao => {
  n += 2
  return { id: `op${n}`, tipo, em: '2026-12-24T15:00:00.000Z', local: -n, ...dados }
}
const linha = (precoUnitario: number | null, extra = {}) => ({
  unidade: 'un', quantidade: 1, precoUnitario, precoPendente: precoUnitario === null, unidades: null, precoCheio: null, variante: null, embalagem: null, ...extra,
})

describe('projetar', () => {
  it('não muda a foto e ordena igual com e sem fila', () => {
    const copia = structuredClone(foto)
    const sem = projetar(foto, [])
    const com = projetar(foto, [op('lista.selecionar', { corpo: { modo: 'nenhum' } })])
    assert.deepEqual(foto, copia)
    assert.deepEqual(com.lista.itens.map((l) => l.nome), sem.lista.itens.map((l) => l.nome))
    assert.deepEqual(sem.lista.itens.map((l) => l.nome), ['Pão', 'Leite'])
  })

  it('adicionar pelo outro nome acha o item; aberto não duplica', () => {
    const v = projetar(foto, [op('lista.adicionar', { corpo: { nome: 'leite  INTEGRAL', categoriaId: 1, quantidade: '3' } })])
    assert.deepEqual(v.lista.itens.map((l) => [l.id, l.quantidade]), [[11, null], [10, '3']])
  })

  it('tirar da lista e desfazer', () => {
    const tirar = op('lista.remover', { alvo: 10 })
    assert.equal(projetar(foto, [tirar]).lista.itens.length, 1)
    const volta = op('lista.reabrir', { alvo: 10, linha: foto.lista.itens[0] })
    assert.deepEqual(projetar(foto, [tirar, volta]).lista.itens.map((l) => l.id), [11, 10])
  })

  it('compra: total, pendentes, sem preço pela estimativa e tirar do carrinho', () => {
    const comecar = op('compra.comecar', { corpo: { mercadoId: 7 } })
    const compra = { op: comecar.id }
    const pega = op('compra.registrar', { compra, corpo: { itemId: 1, ...linha(null, { quantidade: 2 }) } })
    let v = projetar(foto, [comecar, pega])
    assert.equal(v.atual.compra?.id, comecar.local)
    assert.deepEqual(v.atual.itens.map((l) => [l.nome, l.total, l.precoPendente, l.daLista]), [['Leite', 1_000, true, true]])
    // Nada estava selecionado: a lista inteira vai junto.
    assert.deepEqual(v.atual.pendentes.map((p) => [p.nome, p.nestaIda]), [['Pão', true]])
    v = projetar(foto, [comecar, pega, op('compra.tirar', { compra, alvo: { op: pega.id } })])
    assert.equal(v.atual.itens.length, 0)
    assert.equal(v.atual.pendentes.length, 2)
  })

  it('finalizar desconta do orçamento, limpa a lista e atualiza o último preço', () => {
    const comecar = op('compra.comecar', { corpo: { mercadoId: 7, levarTudo: true } })
    const compra = { op: comecar.id }
    const fila = [comecar, op('compra.registrar', { compra, corpo: { itemId: 1, ...linha(600) } }), op('compra.finalizar', { compra, corpo: { totalNota: 650 } })]
    const v = projetar(foto, fila)
    assert.equal(v.atual.compra, null)
    assert.deepEqual(v.lista.itens.map((l) => [l.nome, l.nestaIda]), [['Pão', false]])
    assert.deepEqual([v.lista.budget.saldo, v.lista.budget.gastoPeriodo, v.lista.budget.saldoInicioPeriodo], [49_350, 650, 50_000])
    assert.equal(v.itens[0]!.precos[7]!.preco, 600)
    assert.deepEqual(v.fechadas.map((f) => [f.mercado, f.total, f.itens, f.data]), [['A', 650, 1, '2026-12-24']])
  })

  it('operação que aponta para algo já enviado usa o id do servidor', () => {
    const v = projetar(foto, [op('lista.alterar', { alvo: { op: 'antiga' }, corpo: { quantidade: '4' } })], { antiga: 10 })
    const l = v.lista.itens.find((x) => x.id === 10)!
    assert.deepEqual([l.quantidade, l.estimativas], ['4', { 7: 2_000 }])
  })
})

describe('fila', () => {
  it('comEncerradas marca só a compra que a fila termina', () => {
    const [a, b] = [op('compra.comecar'), op('compra.comecar')]
    const r = comEncerradas([a, op('compra.finalizar', { compra: { op: a.id } }), b])
    assert.deepEqual(r.map((o) => Boolean(o.encerrada)), [true, false, false])
  })

  it('aoRecusar nunca perde em silêncio um preço digitado', () => {
    for (const status of [400, 404, 409, 422]) {
      for (const tipo of ['compra.registrar', 'compra.corrigir', 'compra.finalizar'] as const) {
        assert.notEqual(aoRecusar(op(tipo), { status }), 'descartar')
      }
    }
  })
})
