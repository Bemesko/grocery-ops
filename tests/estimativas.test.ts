// Estimativas e variação de preço (docs/produto-v1.md, "Estimativas" e "↑↓ do preço").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { detectarReduflacao } from '../shared/utils/embalagem.ts'
import { compararMercados } from '../shared/utils/comparacao.ts'
import {
  estimarNoMercado, estimarPorMercado, naUnidade, quantidadeEstimada, referenciaPara, referenciasDoItem, variacaoDePreco, type ReferenciaMercado,
} from '../shared/utils/estimativas.ts'

const ref = (mercadoId: number, preco: number, data: string, extra: Partial<ReferenciaMercado> = {}): ReferenciaMercado => ({
  mercadoId, unidade: 'un', preco, data, quantidade: 1, variante: null, embalagem: null, ...extra,
})
const g = (qtd: number) => ({ qtd, unidade: 'g' as const })
const NOMES = new Map([[7, 'Atacado'], [8, 'Bairro']])

describe('preço de referência', () => {
  const refs = [ref(7, 500, '2026-12-01'), ref(8, 600, '2026-12-10'), ref(9, 700, '2026-12-05')]
  it('o deste mercado; sem ele, o mais recente dos outros', () => {
    assert.equal(referenciaPara(refs, 7)?.preco, 500)
    assert.equal(referenciaPara(refs, 1)?.preco, 600)
    assert.equal(referenciaPara([], 7), null)
  })
  it('no mesmo dia, vale a hora em que a compra foi finalizada', () => {
    const as = (h: string) => ({ finalizadaEm: new Date(`2026-12-10T${h}:00Z`) })
    assert.equal(referenciaPara([ref(7, 500, '2026-12-10', as('18:00')), ref(8, 600, '2026-12-10', as('10:00'))], 1)?.preco, 500)
    assert.equal(referenciaPara([ref(7, 500, '2026-12-10', as('10:00')), ref(8, 600, '2026-12-10', as('18:00'))], 1)?.preco, 600)
  })
  it('o mercado vem da chave', () => {
    const { mercadoId, unidade: _u, ...p } = ref(8, 600, '2026-12-10')
    assert.deepEqual(referenciasDoItem({ [mercadoId]: { un: p } }, 'un'), [{ ...p, unidade: 'un', mercadoId: 8 }])
    assert.deepEqual(referenciasDoItem(undefined, 'un'), [])
  })
  it('#134: o preço da unidade e o do kg não se misturam', () => {
    const { mercadoId: _m, unidade: _u, ...p } = ref(7, 500, '2026-12-10')
    const manga = { 7: { un: p, kg: { ...p, preco: 1200 } }, 8: { un: p } }
    assert.deepEqual(referenciasDoItem(manga, 'kg').map((r) => [r.mercadoId, r.preco]), [[7, 1200]])
    const refs = [ref(7, 500, '2026-12-10'), ref(7, 1200, '2026-12-11', { unidade: 'kg' })]
    assert.deepEqual([naUnidade(refs, 'un'), naUnidade(refs, 'kg'), naUnidade(undefined, 'un')], [[refs[0]], [refs[1]], []])
  })
})

describe('estimativas', () => {
  it('quantidade: a da lista, senão a última, senão 1', () => {
    assert.deepEqual([quantidadeEstimada('3', 2, 'un'), quantidadeEstimada(null, 2, 'un'), quantidadeEstimada(null, null, 'un')], [3, 2, 1])
    // "2 kg" não diz quantos pacotes são.
    assert.equal(quantidadeEstimada('2 kg', 4, 'un'), 4)
  })
  it('800 g × 1 kg: leva tudo para a embalagem habitual e diz quais converteu', () => {
    const refs = [ref(7, 800, '2026-12-01', { embalagem: g(800) }), ref(8, 1100, '2026-12-02', { embalagem: g(1000) }), ref(9, 900, '2026-12-03')]
    assert.deepEqual(estimarPorMercado(refs, 2, g(1000)), { estimativas: { 7: 2000, 8: 2200, 9: 1800 }, porConteudo: [7] })
  })
  it('sem habitual, a base é a embalagem da compra mais recente que tem uma', () => {
    const refs = [ref(7, 800, '2026-12-01', { embalagem: g(800) }), ref(8, 1000, '2026-12-02', { embalagem: g(1000) }), ref(9, 900, '2026-12-03')]
    assert.deepEqual(estimarPorMercado(refs, 1, null), { estimativas: { 7: 1000, 8: 1000, 9: 900 }, porConteudo: [7] })
  })
  it('litro e quilo não se convertem', () => {
    const refs = [ref(7, 800, '2026-12-01', { embalagem: { qtd: 1, unidade: 'l' } })]
    assert.deepEqual(estimarPorMercado(refs, 1, g(500)), { estimativas: { 7: 800 }, porConteudo: [] })
  })
  it('no mercado: avisa quando a referência é de outro', () => {
    assert.deepEqual(estimarNoMercado([ref(8, 600, '2026-12-10')], 7, 2, null), { estimativa: 1200, estimativaOutroMercado: true })
    assert.deepEqual(estimarNoMercado([], 7, 2, null), { estimativa: null, estimativaOutroMercado: false })
  })
})

describe('↑↓ do preço', () => {
  it('com a compra anterior neste mercado; sem ela, diz qual foi o outro', () => {
    const refs = [ref(7, 400, '2026-12-01'), ref(8, 600, '2026-12-10')]
    const base = { porConteudo: null, reduflacao: null }
    assert.deepEqual(variacaoDePreco(refs, NOMES, 7, 500), { anterior: 400, percentual: 0.25, outroMercado: null, ...base })
    assert.deepEqual(variacaoDePreco([refs[1]!], NOMES, 7, 300), { anterior: 600, percentual: -0.5, outroMercado: 'Bairro', ...base })
    assert.deepEqual([variacaoDePreco([], NOMES, 7, 500), variacaoDePreco([ref(7, 0, '2026-12-01')], NOMES, 7, 500)], [null, null])
  })
  it('preço por kg que arredonda para zero: sem porcentagem (seria infinita)', () => {
    const refs = [ref(7, 1, '2026-12-01', { embalagem: g(3000) })]
    assert.equal(variacaoDePreco(refs, NOMES, 7, 500, g(1000)), null)
    assert.equal(detectarReduflacao({ preco: 1, embalagem: g(3000) }, { preco: 500, embalagem: g(1000) }), null)
  })
  it('embalagem que encolheu: compara por kg e aponta a reduflação, a não ser de outra marca', () => {
    const refs = [ref(7, 1000, '2026-12-01', { embalagem: g(1000), variante: 'Marca A' })]
    const mesma = variacaoDePreco(refs, NOMES, 7, 1000, g(800), 'marca a')!
    assert.deepEqual([mesma.anterior, mesma.percentual, mesma.porConteudo], [1000, 0.25, '/kg'])
    assert.deepEqual(mesma.reduflacao, { de: g(1000), para: g(800), percentual: 0.25 })
    assert.ok(variacaoDePreco(refs, NOMES, 7, 1000, g(800), null)!.reduflacao)
    assert.equal(variacaoDePreco(refs, NOMES, 7, 1000, g(800), 'Marca B')!.reduflacao, null)
  })
})

describe('mercado mais barato', () => {
  const M = [{ id: 7, nome: 'Atacado' }, { id: 8, nome: 'Bairro' }, { id: 9, nome: 'Feira' }]
  const itens = (...e: Record<string, number>[]) => e.map((estimativas) => ({ estimativas }))
  it('item com preço num mercado só não conta para ninguém', () => {
    const c = compararMercados(itens({ 7: 100, 8: 120 }, { 8: 1 }, { 7: 900 }), M)
    assert.deepEqual(c, { maisBarato: M[0], pares: [{ mercado: M[1], itens: 1, total: 120, totalMaisBarato: 100 }] })
  })
  it('empate no índice: o de mais itens, depois o nome', () => {
    assert.equal(compararMercados(itens({ 7: 100, 9: 100 }, { 8: 100, 9: 100 }), M)?.maisBarato.nome, 'Feira')
    assert.equal(compararMercados(itens({ 7: 100, 8: 100 }), [...M].reverse())?.maisBarato.nome, 'Atacado')
  })
  it('sem dois mercados em comum não há comparação; preço zero não quebra a conta', () => {
    assert.equal(compararMercados(itens({ 7: 100 }, { 8: 100 }), M), null)
    assert.equal(compararMercados([], M), null)
    assert.deepEqual(compararMercados(itens({ 7: 0, 8: 0 }), M)?.pares.map((p) => p.total), [0])
  })
})
