// Projeção da lista e do carrinho sem conexão (#22). Rode com `make unit`. A comparação com o que o
// servidor grava está em tests/integracao/sincronizar.test.ts.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Compra, CompraItem, ItemResumo, ListaItem } from '../shared/types/api.ts'
import { aoRecusar, comEncerradas, mudamItens, projetar, type Foto, type Operacao, type TipoOperacao } from '../shared/utils/offline.ts'

const budget = {
  configurado: true, saldo: 50_000, gastoPeriodo: 0, saldoInicioPeriodo: 50_000, semana: '2026-12-21', inicio: '2026-12-23',
  fim: '2026-12-29', diaPreferido: '2026-12-25', proximas: [],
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
  precos: { 7: { un: { preco: 500, quantidade: 2, variante: null, data: '2026-12-10', embalagem: null } } },
  ultimaQuantidade: { un: 2 },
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
    assert.equal(v.itens[0]!.precos[7]!.un!.preco, 600)
    assert.deepEqual(v.fechadas.map((f) => [f.mercado, f.total, f.itens, f.data]), [['A', 650, 1, '2026-12-24']])
  })

  it('#134: o preço por kg não apaga nem usa o da unidade', () => {
    const comecar = op('compra.comecar', { corpo: { mercadoId: 7 } })
    const compra = { op: comecar.id }
    const semPreco = op('compra.registrar', { compra, corpo: { itemId: 1, ...linha(null) } })
    const emKg = (preco: number | null) => op('compra.corrigir', { compra, alvo: { op: semPreco.id }, corpo: linha(preco, { unidade: 'kg', quantidade: 0.9 }) })
    // Continua sem preço, mas em kg: os R$ 5,00 da unidade não servem.
    assert.deepEqual(projetar(foto, [comecar, semPreco, emKg(null)]).atual.itens.map((l) => [l.precoUnitario, l.total]), [[0, 0]])
    const v = projetar(foto, [comecar, semPreco, emKg(1200), op('compra.finalizar', { compra })])
    assert.equal(projetar(foto, [comecar, semPreco, emKg(1200)]).atual.itens[0]!.variacao, null)
    assert.deepEqual([v.itens[0]!.precos[7]!.un!.preco, v.itens[0]!.precos[7]!.kg!.preco, v.itens[0]!.ultimaQuantidade], [500, 1200, { un: 2, kg: 0.9 }])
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

describe('aoRecusar', () => {
  it('guarda o que a pessoa digitou; some calado só o que o outro celular já resolveu; avisa do resto', () => {
    const guardados: TipoOperacao[] = ['compra.registrar', 'compra.corrigir', 'compra.finalizar', 'compra.comecar', 'lista.adicionar']
    for (const status of [400, 404, 409, 422]) for (const t of guardados) assert.equal(aoRecusar(op(t), { status }), 'guardar', t)
    const resto: TipoOperacao[] = ['lista.alterar', 'lista.remover', 'lista.comprado', 'lista.reabrir', 'lista.selecionar', 'compra.tirar', 'compra.cancelar']
    for (const t of resto) assert.deepEqual([404, 409, 400, 422].map((status) => aoRecusar(op(t), { status })), ['descartar', 'descartar', 'avisar', 'avisar'], t)
  })
  it('comEncerradas: cancelar também termina; compra do servidor e outras operações não são marcadas', () => {
    const [a, b, pega] = [op('compra.comecar'), op('compra.comecar'), op('compra.registrar')]
    const fila = [a, pega, op('compra.tirar', { compra: { op: b.id } }), op('compra.cancelar', { compra: { op: a.id } }), op('compra.finalizar', { compra: 5 }), b, op('compra.finalizar', { compra: { op: pega.id } })]
    assert.deepEqual(comEncerradas(fila).map((o) => Boolean(o.encerrada)), [true, false, false, false, false, false, false])
  })
})

describe('projetar: a lista', () => {
  const sugestao = (itemId: number) => ({ itemId, nome: `s${itemId}`, categoriaId: 1, ultimaCompra: '2026-12-01', diasDesde: 20, duracaoDias: 20, compras: 3 })
  const comSugestoes: Foto = { ...foto, catalogo: { ...foto.catalogo, proxima: [sugestao(1), sugestao(3)], seguinte: [sugestao(2), sugestao(4)] } }
  const daLista = (v: ReturnType<typeof projetar>, itemId: number) => v.lista.itens.find((l) => l.itemId === itemId)

  it('sugestão que já está na lista não aparece, com ou sem fila', () => {
    const ver = (fila: Operacao[]) => {
      const v = projetar(comSugestoes, fila)
      return [v.proxima.map((s) => s.itemId), v.seguinte.map((s) => s.itemId)]
    }
    assert.deepEqual(ver([]), [[3], [4]])
    assert.deepEqual(ver([op('lista.remover', { alvo: 10 })]), [[1, 3], [4]])
  })
  it('item novo entra na lista e no catálogo com o que foi digitado; repetir o nome não cria outro', () => {
    const novo = op('lista.adicionar', { corpo: { nome: '  café   moído ', categoriaId: 4, quantidade: '2', prioritario: true } })
    const v = projetar(foto, [novo, op('lista.adicionar', { corpo: { nome: 'CAFE MOIDO', categoriaId: 9, nestaIda: true } })])
    const itemId = novo.local - 1
    assert.deepEqual(v.itens.at(-1), {
      id: itemId, nome: 'Café moído', categoriaId: 4, unidade: 'un', usos: 1, compras: 0, aliases: [], embalagem: null, ultimaQuantidade: null, precos: {},
    })
    assert.equal(v.itens.length, 3)
    assert.deepEqual(daLista(v, itemId), {
      id: novo.local, itemId, nome: 'Café moído', categoriaId: 4, unidade: 'un', quantidade: '2', variante: null, prioritario: true, nestaIda: true,
      criadoEm: novo.em, origem: 'app', estimativas: {}, porConteudo: [],
    })
    const kg = projetar(foto, [op('lista.adicionar', { corpo: { nome: 'Uva', categoriaId: 1, unidade: 'kg' } })])
    assert.deepEqual([kg.itens.at(-1)!.unidade, daLista(kg, kg.itens.at(-1)!.id)!.nestaIda], ['kg', false])
  })
  it('item que tem o nome vence outro que o tem como alias; basta um dos aliases', () => {
    const f: Foto = { ...foto, lista: { ...foto.lista, itens: [] }, catalogo: { ...foto.catalogo, itens: [item(5, 'Aipim', { aliases: ['Mandioca', 'Macaxeira'] }), item(6, 'Mandioca')] } }
    const id = (nome: string) => projetar(f, [op('lista.adicionar', { corpo: { nome, categoriaId: 1 } })]).lista.itens[0]!.itemId
    assert.deepEqual([id('mandioca'), id('macaxeira'), id('aipim')], [6, 5, 5])
  })
  it('estima pelo preço de cada mercado e refaz a conta quando a quantidade muda', () => {
    const vazia = { ...foto, lista: { ...foto.lista, itens: [] } }
    const add = op('lista.adicionar', { corpo: { itemId: 1 } })
    assert.deepEqual(daLista(projetar(vazia, [add]), 1)!.estimativas, { 7: 1000 })
    const v = projetar(vazia, [add, op('lista.alterar', { alvo: { op: add.id }, corpo: { quantidade: '3' } })])
    assert.deepEqual([daLista(v, 1)!.quantidade, daLista(v, 1)!.estimativas], ['3', { 7: 1500 }])
    assert.deepEqual(projetar(vazia, [op('lista.adicionar', { corpo: { itemId: 99 } })]).lista.itens, [])
  })
  it('adicionar o que já está na lista: sem quantidade, mantém a que tinha; marca para esta ida, nunca desmarca', () => {
    const f = { ...foto, lista: { ...foto.lista, itens: [naLista(10, 1, 'Leite', { quantidade: '5' }), naLista(11, 2, 'Pão', { nestaIda: true })] } }
    const v = projetar(f, [op('lista.adicionar', { corpo: { itemId: 1, nestaIda: true } }), op('lista.adicionar', { corpo: { itemId: 2 } })])
    assert.deepEqual(v.lista.itens.map((l) => [l.id, l.quantidade, l.nestaIda]), [[10, '5', true], [11, null, true]])
  })
  it('alterar mexe só naquela linha; numa que já saiu, em nada', () => {
    const v = projetar(foto, [op('lista.alterar', { alvo: 11, corpo: { prioritario: false, variante: 'integral' } }), op('lista.alterar', { alvo: 99, corpo: { quantidade: '9' } })])
    assert.deepEqual(v.lista.itens.map((l) => [l.id, l.prioritario, l.variante, l.quantidade]), [[10, false, null, null], [11, false, 'integral', null]])
  })
  it('desfazer não duplica: nem a mesma linha, nem o item que voltou por outro caminho', () => {
    const volta = op('lista.reabrir', { alvo: 10, linha: foto.lista.itens[0] })
    assert.equal(projetar(foto, [volta]).lista.itens.length, 2)
    const outra = op('lista.adicionar', { corpo: { itemId: 1 } })
    assert.deepEqual(projetar(foto, [op('lista.comprado', { alvo: 10 }), outra, volta]).lista.itens.map((l) => l.id), [11, outra.local])
    assert.equal(projetar(foto, [op('lista.remover', { alvo: 10 }), op('lista.reabrir', { alvo: 10 })]).lista.itens.length, 1)
  })
  it('selecionar: prioritários, todos ou nenhum', () => {
    const marcados = (...modos: string[]) => projetar(foto, modos.map((modo) => op('lista.selecionar', { corpo: { modo } }))).lista.itens.filter((l) => l.nestaIda).map((l) => l.nome)
    assert.deepEqual([marcados('todos'), marcados('todos', 'prioritarios'), marcados('todos', 'nenhum')], [['Pão', 'Leite'], ['Pão'], []])
  })
})

describe('projetar: o carrinho', () => {
  const COMPRA: Compra = { id: 50, mercadoId: 7, mercado: 'A', status: 'em_andamento', data: '2026-12-24', origem: 'app', totalNota: null, total: 0, totalItens: 0 }
  const noCarrinho = (id: number, itemId: number, extra: Partial<CompraItem> = {}): CompraItem => ({
    id, itemId, nome: `c${itemId}`, categoriaId: 1, unidade: 'un', quantidade: 1, precoUnitario: 300, precoCheio: null, variante: null, embalagem: null,
    daLista: true, listaItemId: null, total: 300, precoPendente: false, unidades: null, variacao: null, ...extra,
  })
  const pendente = (l: ListaItem, estimativa: number | null) => ({
    listaItemId: l.id, itemId: l.itemId, nome: l.nome, categoriaId: 1, unidade: l.unidade, quantidade: l.quantidade, variante: null,
    prioritario: l.prioritario, nestaIda: l.nestaIda, estimativa, estimativaOutroMercado: true,
  })
  const [lLeite, lPao] = foto.lista.itens as [ListaItem, ListaItem]
  const emCurso: Foto = { ...foto, atual: { compra: COMPRA, itens: [], pendentes: [pendente(lLeite, 777), pendente(lPao, 888)], budget } }
  const naCompra = (tipo: TipoOperacao, dados: Partial<Operacao> = {}) => op(tipo, { compra: 50, ...dados })

  it('começar: leva só o que estava marcado, ou tudo quando pedido', () => {
    const marcado = { ...foto, lista: { ...foto.lista, itens: [{ ...lLeite, nestaIda: true }, lPao] } }
    const ida = (corpo: object) => projetar(marcado, [op('compra.comecar', { corpo: { mercadoId: 8, ...corpo } })])
    assert.deepEqual(ida({}).lista.itens.map((l) => l.nestaIda), [false, true])
    assert.deepEqual(ida({ levarTudo: true }).lista.itens.map((l) => l.nestaIda), [true, true])
    const v = ida({})
    assert.deepEqual(v.atual.compra, { ...COMPRA, id: v.atual.compra!.id, mercadoId: 8, mercado: 'B' })
    assert.deepEqual(v.lista.compraAtual, { id: v.atual.compra!.id, mercadoId: 8, mercado: 'B' })
    // Sem preço no B: vale o do A, e a tela avisa.
    assert.deepEqual(v.atual.pendentes.map((p) => [p.nome, p.estimativa, p.estimativaOutroMercado]), [['Pão', null, false], ['Leite', 1000, true]])
    assert.equal(projetar(foto, [op('lista.remover', { alvo: 10 })]).lista.compraAtual, null)
  })
  it('sem fila, os pendentes seguem a mesma ordem; com fila, valem as estimativas do servidor até a quantidade mudar', () => {
    assert.deepEqual(projetar(emCurso, []).atual.pendentes.map((p) => p.nome), ['Pão', 'Leite'])
    const est = (fila: Operacao[]) => projetar(emCurso, fila).atual.pendentes.map((p) => p.estimativa)
    assert.deepEqual(est([op('lista.alterar', { alvo: 10, corpo: { prioritario: false } })]), [888, 777])
    assert.deepEqual(est([op('lista.alterar', { alvo: 10, corpo: { quantidade: '3' } })]), [888, 1500])
  })
  it('durante a compra, o que entra na lista já vai nesta ida', () => {
    const v = projetar(emCurso, [op('lista.adicionar', { corpo: { nome: 'Uva', categoriaId: 1 } })])
    assert.equal(v.lista.itens.find((l) => l.nome === 'Uva')!.nestaIda, true)
    assert.equal(projetar(foto, [op('lista.adicionar', { corpo: { nome: 'Uva', categoriaId: 1, nestaIda: true } })]).lista.itens.find((l) => l.nome === 'Uva')!.nestaIda, true)
  })
  it('registrar: da lista, repetido e de fora dela; o pego sai dos pendentes', () => {
    const pega = (itemId: number) => naCompra('compra.registrar', { corpo: { itemId, ...linha(500) } })
    const v = projetar({ ...emCurso, catalogo: { ...foto.catalogo, itens: [...foto.catalogo.itens, item(3, 'Uva')] } }, [pega(1), pega(1), pega(3), pega(99)])
    assert.deepEqual(v.atual.itens.map((l) => [l.nome, l.daLista, l.total, l.precoPendente]), [['Leite', true, 500, false], ['Leite', false, 500, false], ['Uva', false, 500, false]])
    assert.deepEqual(v.atual.pendentes.map((p) => p.nome), ['Pão'])
  })
  it('por kg guarda as unidades; por unidade, a embalagem, que só vira a habitual se não havia', () => {
    const [e800, e1] = [{ qtd: 800, unidade: 'g' }, { qtd: 1, unidade: 'kg' }]
    const pega = (extra: object) => naCompra('compra.registrar', { corpo: { itemId: 1, ...linha(500, { unidades: 4, ...extra }) } })
    const v = projetar(emCurso, [pega({ embalagem: e800 }), pega({ embalagem: e1 }), pega({ unidade: 'kg', embalagem: e1 })])
    assert.deepEqual(v.atual.itens.map((l) => [l.unidades, l.embalagem]), [[null, e800], [null, e1], [4, null]])
    assert.deepEqual([v.itens[0]!.embalagem, v.itens[0]!.unidade], [e800, 'kg'])
    assert.equal(projetar(emCurso, [pega({ unidade: 'kg', embalagem: e1 })]).itens[0]!.embalagem, null)
  })
  it('corrigir e tirar mexem só naquela linha', () => {
    const f = { ...emCurso, atual: { ...emCurso.atual, itens: [noCarrinho(60, 1), noCarrinho(61, 2)] } }
    const precos = (fila: Operacao[]) => projetar(f, fila).atual.itens.map((l) => [l.id, l.precoUnitario, l.quantidade, l.total])
    assert.deepEqual(precos([naCompra('compra.corrigir', { alvo: 61, corpo: linha(450, { quantidade: 2 }) })]), [[60, 300, 1, 300], [61, 450, 2, 900]])
    assert.deepEqual(precos([naCompra('compra.tirar', { alvo: 60 })]), [[61, 300, 1, 300]])
    assert.deepEqual(precos([naCompra('compra.corrigir', { alvo: 99, corpo: linha(1) })]), [[60, 300, 1, 300], [61, 300, 1, 300]])
  })
  it('operação de outra compra não mexe nesta, e sem compra nenhuma não faz nada', () => {
    const f = { ...emCurso, atual: { ...emCurso.atual, itens: [noCarrinho(60, 1)] } }
    const deOutra: Operacao[] = [
      op('compra.registrar', { compra: 51, corpo: { itemId: 2, ...linha(1) } }), op('compra.corrigir', { compra: 51, alvo: 60, corpo: linha(1) }),
      op('compra.tirar', { compra: 51, alvo: 60 }), op('compra.finalizar', { compra: 51 }), op('compra.cancelar', { compra: 51 }),
    ]
    const v = projetar(f, deOutra)
    assert.deepEqual([v.atual.compra, v.atual.itens, v.fechadas], [{ ...COMPRA, total: 300, totalItens: 300 }, f.atual.itens, []])
    for (const o of deOutra) assert.deepEqual([projetar(foto, [o]).atual, projetar(foto, [{ ...o, compra: undefined }]).fechadas], [foto.atual, []], o.tipo)
  })
  it('finalizar: soma os itens sem nota, guarda só preço informado e tira da lista só o que veio dela', () => {
    const itensDaCompra = [noCarrinho(60, 1, { listaItemId: 10, quantidade: 4, total: 1200, variante: 'integral' }), noCarrinho(61, 2, { daLista: false, precoPendente: true, total: 50 })]
    const f = { ...emCurso, lista: { ...foto.lista, itens: foto.lista.itens.map((l) => ({ ...l, nestaIda: true })) }, atual: { ...emCurso.atual, itens: itensDaCompra } }
    const v = projetar(f, [naCompra('compra.finalizar', { corpo: { totalNota: null } })])
    assert.deepEqual(v.fechadas, [{ id: 50, mercado: 'A', data: '2026-12-24', total: 1250, itens: 2, foraDaLista: 1, budget: v.lista.budget }])
    assert.deepEqual(v.itens.map((i) => [i.ultimaQuantidade, i.precos]), [
      [{ un: 4 }, { 7: { un: { preco: 300, quantidade: 4, variante: 'integral', data: '2026-12-24', embalagem: null } } }],
      [{ un: 1 }, {}],
    ])
    assert.deepEqual([v.lista.itens.map((l) => [l.nome, l.nestaIda]), v.atual.itens, v.atual.pendentes, v.atual.compra], [[['Pão', false]], [], [], null])
    // Item apagado noutro celular não impede de fechar.
    assert.equal(projetar({ ...f, atual: { ...f.atual, itens: [noCarrinho(60, 99)] } }, [naCompra('compra.finalizar')]).fechadas.length, 1)
  })
  it('compra fora da semana sai do saldo do começo dela; sem orçamento, nada muda', () => {
    const fechar = (em: string, b = budget) => {
      const f = { ...emCurso, atual: { ...emCurso.atual, budget: b, itens: [noCarrinho(60, 1)] } }
      const r = projetar(f, [naCompra('compra.finalizar', { em, corpo: { totalNota: 1000 } })]).lista.budget
      return [r.saldo, r.gastoPeriodo, r.saldoInicioPeriodo]
    }
    const dentro = [49_000, 1000, 50_000]
    const fora = [49_000, 0, 49_000]
    // 23 a 29/12, no dia de São Paulo (3 h a menos).
    assert.deepEqual(['2026-12-23T03:00:00Z', '2026-12-30T02:59:00Z'].map((em) => fechar(em)), [dentro, dentro])
    assert.deepEqual(['2026-12-23T02:59:00Z', '2026-12-30T03:00:00Z'].map((em) => fechar(em)), [fora, fora])
    assert.deepEqual(fechar('2026-12-24T15:00:00Z', { ...budget, configurado: false }), [50_000, 0, 50_000])
  })
  it('ao terminar a compra da fila, volta a que o outro celular tem aberta', () => {
    const f = { ...emCurso, atual: { ...emCurso.atual, itens: [noCarrinho(60, 1)] } }
    const comecar = op('compra.comecar', { corpo: { mercadoId: 8 } })
    const v = projetar(f, [comecar, op('compra.cancelar', { compra: { op: comecar.id } })])
    assert.deepEqual([v.atual.compra, v.atual.itens], [{ ...COMPRA, total: 300, totalItens: 300 }, f.atual.itens])
    const fim = projetar(f, [naCompra('compra.cancelar')])
    assert.deepEqual([fim.atual.compra, fim.atual.itens, fim.lista.compraAtual], [null, [], null])
  })

  // Daqui para baixo, o que tests/integracao/modelo-offline.test.ts achou de diferente do servidor.
  it('o total da compra é o da nota ou, sem ela, a soma do carrinho', () => {
    const total = (totalNota: number | null) => {
      const c = projetar({ ...emCurso, atual: { ...emCurso.atual, compra: { ...COMPRA, totalNota } } }, [naCompra('compra.registrar', { corpo: { itemId: 1, ...linha(500) } })]).atual.compra!
      return [c.total, c.totalItens]
    }
    assert.deepEqual([total(null), total(650)], [[500, 500], [650, 500]])
  })
  it('comprar em kg leva a linha da lista para kg, com a estimativa de kg; só a embalagem nova também a refaz', () => {
    const emKg = naCompra('compra.registrar', { corpo: { itemId: 1, ...linha(1200, { unidade: 'kg' }) } })
    const leiteNaLista = (fila: Operacao[]) => {
      const l = projetar(emCurso, fila).lista.itens.find((x) => x.itemId === 1)!
      return [l.unidade, l.estimativas]
    }
    assert.deepEqual(leiteNaLista([emKg]), ['kg', {}])
    assert.deepEqual(leiteNaLista([naCompra('compra.registrar', { corpo: { itemId: 1, ...linha(1200) } })]), ['un', {}], 'nada mudou no item: fica a do servidor')
    assert.deepEqual(leiteNaLista([naCompra('compra.registrar', { corpo: { itemId: 1, ...linha(1200, { embalagem: { qtd: 1, unidade: 'l' } }) } })]), ['un', { 7: 1000 }])
  })
  it('mudar a quantidade ao anotar de novo refaz a estimativa dos pendentes', () => {
    const v = projetar(emCurso, [op('lista.adicionar', { corpo: { itemId: 1, quantidade: '3' } })])
    assert.deepEqual(v.atual.pendentes.map((p) => [p.nome, p.estimativa]), [['Pão', 888], ['Leite', 1500]])
  })
  it('finalizar atualiza a estimativa do que continua na lista', () => {
    const fila = [naCompra('compra.registrar', { corpo: { itemId: 1, ...linha(600) } }), op('lista.remover', { alvo: 10 }), op('lista.adicionar', { corpo: { itemId: 1 } }), naCompra('compra.finalizar')]
    assert.deepEqual(projetar(emCurso, fila).lista.itens.map((l) => [l.nome, l.estimativas]), [['Pão', {}], ['Leite', { 7: 600 }]])
  })
  it('tirar da lista o que já foi pego e anotar de novo: é outra linha, ainda por pegar', () => {
    const pega = naCompra('compra.registrar', { corpo: { itemId: 1, ...linha(600) } })
    const fila = [pega, op('lista.remover', { alvo: 10 }), op('lista.adicionar', { corpo: { itemId: 1 } })]
    assert.deepEqual(projetar(emCurso, fila).atual.pendentes.map((p) => p.nome), ['Pão', 'Leite'])
    const v = projetar(emCurso, [...fila, { ...pega, id: 'outra', local: -9000 }])
    assert.deepEqual([v.atual.pendentes.map((p) => p.nome), v.atual.itens.map((l) => l.daLista)], [['Pão'], [true, true]])
  })
  it('a compra que a fila já terminou não volta quando a seguinte termina', () => {
    const comecar = op('compra.comecar', { corpo: { mercadoId: 8 } })
    const v = projetar(emCurso, [naCompra('compra.finalizar'), comecar, op('compra.finalizar', { compra: { op: comecar.id } })])
    assert.deepEqual([v.atual.compra, v.fechadas.length], [null, 2])
  })
  it('desfazer "tirar da lista" de um item novo já enviado: a linha volta com o id certo do item', () => {
    const volta = op('lista.reabrir', { alvo: 40, linha: naLista(-7, -8, 'Pão') })
    const v = projetar({ ...foto, lista: { ...foto.lista, itens: [] } }, [volta, op('lista.adicionar', { corpo: { itemId: 2 } })])
    assert.deepEqual(v.lista.itens.map((l) => [l.id, l.itemId]), [[40, 2]])
    const apagado = op('lista.reabrir', { alvo: 40, linha: naLista(-7, -8, 'Sumiu') })
    assert.deepEqual(projetar(foto, [apagado]).lista.itens.map((l) => l.nome), ['Pão', 'Leite', 'Sumiu'])
  })
  it('mudamItens: só quando muda a unidade ou aparece a primeira embalagem', () => {
    const pega = (extra: object) => [naCompra('compra.registrar', { corpo: { itemId: 1, ...linha(500, extra) } })]
    const e = { qtd: 1, unidade: 'l' }
    assert.deepEqual([mudamItens(emCurso, []), mudamItens(emCurso, pega({})), mudamItens(emCurso, pega({ unidade: 'kg' })), mudamItens(emCurso, pega({ embalagem: e }))], [false, false, true, true])
    const comEmbalagem = { ...emCurso, catalogo: { ...foto.catalogo, itens: [{ ...leite, embalagem: { qtd: 2, unidade: 'l' as const } }] } }
    assert.equal(mudamItens(comEmbalagem, pega({ embalagem: e })), false)
    assert.equal(mudamItens(emCurso, [naCompra('compra.registrar', { compra: { op: 'antiga' }, corpo: { itemId: 1, ...linha(500, { unidade: 'kg' }) } })], { antiga: 50 }), true)
  })
})
