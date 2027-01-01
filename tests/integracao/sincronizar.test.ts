// Integração: operações feitas sem conexão (#22). Cada uma vale uma vez só, com a hora do celular, e
// o que o celular projeta sozinho (shared/utils/offline.ts) é o que o servidor grava.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import * as contrato from '../../shared/contratos/api.ts'
import { hojeSP, somarDias } from '../../shared/utils/datas.ts'
import { projetar, type Foto, type Operacao, type RespostaSincronizacao } from '../../shared/utils/offline.ts'
import { iniciarAmbiente, type Ambiente } from '../apoio/ambiente.ts'
import { clienteApi, conforme } from '../apoio/api.ts'
import { LINKS } from '../apoio/sefaz-falsa.ts'

let amb: Ambiente
let api: ReturnType<typeof clienteApi>

before(async () => {
  amb = await iniciarAmbiente()
  api = clienteApi(amb.url)
})
after(() => amb.encerrar())
beforeEach(() => amb.limpar())

const LATICINIOS = 3
let local = 0
function op(tipo: Operacao['tipo'], dados: Partial<Operacao> = {}): Operacao {
  local -= 2
  return { id: randomUUID(), tipo, em: new Date().toISOString(), local, ...dados }
}
async function enviar(ops: Operacao[] = [], catalogo = true) {
  const r = await api.post('/api/sincronizar', { ops, catalogo })
  return conforme(contrato.respostaSincronizacao, r) as RespostaSincronizacao
}
const estados = (r: RespostaSincronizacao) => r.resultados.map((x) => x.estado)
const foto = (r: RespostaSincronizacao): Foto => ({ em: '', lista: r.lista, atual: r.atual, catalogo: r.catalogo! })
const mercado = async (nome = 'Mercado A') => (await api.post<{ id: number }>('/api/mercados', { nome })).corpo.id
const linha = (precoUnitario: number | null, extra = {}) => ({
  unidade: 'un',
  quantidade: 1,
  precoUnitario,
  precoPendente: precoUnitario === null,
  unidades: null,
  precoCheio: null,
  variante: null,
  embalagem: null,
  ...extra,
})

/** Uma ida inteira sem conexão: item novo na lista, começar, registrar, corrigir e finalizar. */
function idaCompleta(mercadoId: number, em = new Date().toISOString()) {
  const naLista = op('lista.adicionar', { em, corpo: { nome: 'Queijo minas', categoriaId: LATICINIOS } })
  const comecar = op('compra.comecar', { em, corpo: { mercadoId, levarTudo: true }, encerrada: true })
  const compra = { op: comecar.id }
  const queijo = op('compra.registrar', { em, compra, corpo: { ...linha(3_000), nome: 'Queijo minas', categoriaId: LATICINIOS } })
  const chiclete = op('compra.registrar', { em, compra, corpo: { ...linha(300, { quantidade: 2 }), nome: 'Chiclete', categoriaId: 12 } })
  const corrigir = op('compra.corrigir', { em, compra, alvo: { op: queijo.id }, corpo: linha(2_500) })
  const finalizar = op('compra.finalizar', { em, compra, corpo: { totalNota: null } })
  return [naLista, comecar, queijo, chiclete, corrigir, finalizar]
}

describe('sincronizar', () => {
  it('sem operações, devolve a foto; o catálogo só quando pedido', async () => {
    assert.ok((await enviar()).catalogo)
    assert.equal((await enviar([], false)).catalogo, null)
  })

  it('a ida inteira num envio só vira uma compra, com a lista atendida', async () => {
    const r = await enviar(idaCompleta(await mercado()))
    assert.deepEqual(estados(r), Array(6).fill('ok'))
    assert.equal(r.atual.compra, null)
    assert.equal(r.lista.itens.length, 0)
    const id = r.resultados.at(-1)!.entidade
    const resumo = conforme(contrato.resumoCompra, await api.get(`/api/compras/${id}`))
    assert.deepEqual(resumo.itens.map((i) => [i.nome, i.total, i.daLista]), [
      ['Queijo minas', 2_500, true],
      ['Chiclete', 600, false],
    ])
  })

  it('reenviar o mesmo lote, em sequência ou ao mesmo tempo, não duplica nada', async () => {
    const ops = idaCompleta(await mercado())
    const todas = await Promise.all([enviar(ops), enviar(ops), enviar(ops)])
    const depois = await enviar(ops)
    for (const r of [...todas, depois]) assert.deepEqual(estados(r), Array(6).fill('ok'))
    assert.deepEqual(depois.resultados, todas[0]!.resultados)
    const [n] = await amb.sql`select (select count(*)::int from compra) as compras, (select count(*)::int from compra_item) as linhas`
    assert.deepEqual({ ...n }, { compras: 1, linhas: 2 })
  })

  it('a compra fica com a data do celular e não desconta de um saldo informado depois dela', async () => {
    const mercadoId = await mercado()
    const ontem = new Date(Date.now() - 86_400_000)
    await api.post('/api/saldo', { saldo: 50_000 })
    const r = await enviar(idaCompleta(mercadoId, ontem.toISOString()))
    const resumo = await api.get<{ compra: { data: string } }>(`/api/compras/${r.resultados.at(-1)!.entidade}`)
    assert.equal(resumo.corpo.compra.data, somarDias(hojeSP(), -1))
    assert.equal(r.lista.budget.saldo, 50_000)
  })

  it('hora no futuro (relógio errado) vale como agora', async () => {
    const r = await enviar(idaCompleta(await mercado(), '2099-01-01T12:00:00.000Z'))
    const resumo = await api.get<{ compra: { data: string } }>(`/api/compras/${r.resultados.at(-1)!.entidade}`)
    assert.equal(resumo.corpo.compra.data, hojeSP())
  })

  it('uma recusa não impede as outras; o que dependia dela também é recusado', async () => {
    const sumiu = op('lista.alterar', { alvo: 999, corpo: { prioritario: true } })
    const comecar = op('compra.comecar', { corpo: { mercadoId: 999 } })
    const registrar = op('compra.registrar', { compra: { op: comecar.id }, corpo: { ...linha(100), nome: 'X', categoriaId: 12 } })
    const boa = op('lista.adicionar', { corpo: { nome: 'Pão', categoriaId: 2 } })
    const r = await enviar([sumiu, comecar, registrar, boa])
    assert.deepEqual(estados(r), ['recusada', 'recusada', 'recusada', 'ok'])
    assert.deepEqual(r.lista.itens.map((i) => i.nome), ['Pão'])
    // A recusa não fica gravada: tentar de novo avalia outra vez.
    const [n] = await amb.sql`select count(*)::int as n from operacao`
    assert.equal(n!.n, 1)
  })

  it('operação sem id é 400; de tipo desconhecido, só ela é recusada', async () => {
    assert.equal((await api.post('/api/sincronizar', { ops: [{ id: 'x', tipo: 'lista.adicionar' }] })).status, 400)
    const r = await enviar([op('constructor' as Operacao['tipo']), op('lista.adicionar', { corpo: { nome: 'Pão', categoriaId: 2 } })])
    assert.deepEqual(estados(r), ['recusada', 'ok'])
  })
})

describe('outra compra em andamento', () => {
  async function comOutra() {
    const [a, b] = [await mercado('Mercado A'), await mercado('Mercado B')]
    await api.post('/api/lista', { nome: 'Arroz', categoriaId: 6 })
    const outra = (await api.post<{ id: number }>('/api/compras', { mercadoId: b, levarTudo: true })).corpo.id
    return { a, outra }
  }

  it('a que já terminou entra separada, sem mexer na seleção da outra', async () => {
    const { a, outra } = await comOutra()
    const r = await enviar(idaCompleta(a))
    assert.deepEqual(estados(r), Array(6).fill('ok'))
    assert.equal(r.atual.compra?.id, outra)
    assert.equal(r.atual.itens.length, 0)
    assert.deepEqual(r.lista.itens.map((i) => [i.nome, i.nestaIda]), [['Arroz', true]])
    const compras = await api.get<{ mercado: string; itens: number }[]>('/api/compras')
    assert.deepEqual(compras.corpo.map((c) => [c.mercado, c.itens]), [['Mercado A', 2]])
  })

  it('a que ainda está aberta espera, e entra quando a outra termina', async () => {
    const { a, outra } = await comOutra()
    const comecar = op('compra.comecar', { corpo: { mercadoId: a } })
    const registrar = op('compra.registrar', { compra: { op: comecar.id }, corpo: { ...linha(100), nome: 'Bala', categoriaId: 12 } })
    const naLista = op('lista.adicionar', { corpo: { nome: 'Pão', categoriaId: 2 } })
    assert.deepEqual(estados(await enviar([comecar, registrar, naLista])), ['esperar', 'esperar', 'ok'])
    await api.post(`/api/compras/${outra}/finalizar`)
    const r = await enviar([comecar, registrar])
    assert.deepEqual(estados(r), ['ok', 'ok'])
    assert.deepEqual(r.atual.itens.map((i) => i.nome), ['Bala'])
  })
})

describe('a projeção do celular bate com o servidor', () => {
  const semIds = <T extends object>(l: T) => {
    const { id: _a, itemId: _b, listaItemId: _c, criadoEm: _d, ...resto } = l as Record<string, unknown>
    return resto
  }

  it('estimativas, variação, pendentes e orçamento', async () => {
    const [a, b] = [await mercado('Mercado A'), await mercado('Mercado B')]
    await api.post('/api/saldo', { saldo: 80_000 })
    // Recarga mensal: o que o orçamento da semana tem depende dela (#138).
    assert.equal((await api.post('/api/recargas', { nome: 'VR', valor: 60_000, dia: 1 })).status, 200)
    // Histórico: café de tamanhos diferentes nos dois mercados e banana só em um.
    for (const [mercadoId, preco, qtd] of [[a, 2_000, 1], [b, 1_200, 0.5]] as const) {
      const c = (await api.post<{ id: number }>('/api/compras', { mercadoId })).corpo.id
      await api.post(`/api/compras/${c}/itens`, { nome: 'Café', categoriaId: 6, ...linha(preco, { embalagem: { qtd, unidade: 'kg' } }) })
      if (mercadoId === b) {
        await api.post(`/api/compras/${c}/itens`, { nome: 'Banana', categoriaId: 1, ...linha(599, { unidade: 'kg', quantidade: 1.234 }) })
      }
      await api.post(`/api/compras/${c}/finalizar`)
    }
    await api.post('/api/lista', { nome: 'Sabão', categoriaId: 7 })
    const antes = foto(await enviar())
    const idDe = (nome: string) => antes.catalogo.itens.find((i) => i.nome === nome)!.id

    const cafe = op('lista.adicionar', { corpo: { itemId: idDe('Café'), quantidade: '2' } })
    const banana = op('lista.adicionar', { corpo: { itemId: idDe('Banana') } })
    const novo = op('lista.adicionar', { corpo: { nome: 'Água de coco', categoriaId: 11 } })
    const prioridade = op('lista.alterar', { alvo: { op: novo.id }, corpo: { prioritario: true, variante: '1 L' } })
    const comecar = op('compra.comecar', { corpo: { mercadoId: a, levarTudo: true } })
    const compra = { op: comecar.id }
    const pegaCafe = op('compra.registrar', {
      compra,
      corpo: { itemId: idDe('Café'), ...linha(1_900, { embalagem: { qtd: 800, unidade: 'g' } }) },
    })
    const semPreco = op('compra.registrar', { compra, corpo: { itemId: idDe('Banana'), ...linha(null, { unidade: 'kg', quantidade: 0.9, unidades: 5 }) } })
    const naCompra = [cafe, banana, novo, prioridade, comecar, pegaCafe, semPreco]
    const projetado = projetar(antes, naCompra)
    const real = await enviar(naCompra)

    assert.deepEqual(projetado.atual.itens.map(semIds), real.atual.itens.map(semIds))
    assert.deepEqual(projetado.atual.pendentes.map(semIds), projetar(foto(real), []).atual.pendentes.map(semIds))
    assert.deepEqual(projetado.lista.itens.map(semIds), projetar(foto(real), []).lista.itens.map(semIds))
    assert.deepEqual(projetado.atual.budget, real.atual.budget)

    const fim = [op('compra.finalizar', { compra, corpo: { totalNota: null } })]
    const ids = Object.fromEntries(real.resultados.map((r) => [r.id, r.entidade!]))
    const depois = projetar(foto(real), fim, ids)
    const fechado = await enviar(fim)
    assert.deepEqual(depois.lista.budget, fechado.lista.budget)
    assert.deepEqual(depois.lista.itens.map(semIds), projetar(foto(fechado), []).lista.itens.map(semIds))
    const precos = (itens: { nome: string; precos: unknown; ultimaQuantidade: unknown }[]) =>
      itens.map((i) => [i.nome, i.precos, i.ultimaQuantidade]).sort((x, y) => String(x[0]).localeCompare(String(y[0])))
    assert.deepEqual(precos(depois.itens), precos(fechado.catalogo!.itens))
  })
})

describe('rotas com ações repetidas e limites (#135, #125)', () => {
  it('começar e finalizar ao mesmo tempo: uma vale, as outras são 409', async () => {
    const mercadoId = await mercado()
    const tres = <T>(acao: () => Promise<T>) => Promise.all([acao(), acao(), acao()])
    const comecos = await tres(() => api.post<{ id: number }>('/api/compras', { mercadoId }))
    assert.deepEqual(comecos.map((r) => r.status).sort(), [200, 409, 409])
    const id = comecos.find((r) => r.status === 200)!.corpo.id
    const fins = await tres(() => api.post(`/api/compras/${id}/finalizar`))
    assert.deepEqual(fins.map((r) => r.status).sort(), [200, 409, 409])
  })

  it('número acima do limite do banco é 400', async () => {
    assert.equal((await api.get('/api/compras/99999999999')).status, 400)
    assert.equal((await api.post('/api/saldo', { saldo: 99_999_999_999 })).status, 400)
  })

  it('a ordem das categorias é uma lista de ids que cabem no banco', async () => {
    const ordem = (corpo: unknown) =>
      fetch(`${amb.url}/api/categorias/ordem`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) })
    for (const ruim of [{ ids: [1] }, [1, 2_147_483_648], [1e300], [0], ['1'], null]) assert.equal((await ordem(ruim)).status, 400, JSON.stringify(ruim))
    assert.equal((await ordem([1, 2])).status, 200)
  })

  it('finalizar sem total mantém o da nota já lida', async () => {
    const mercadoId = await mercado()
    const { id } = (await api.post<{ id: number }>('/api/compras', { mercadoId })).corpo
    const lida = await api.post<{ resultado: string; conferencia: { aPagar: number } }>(`/api/compras/${id}/nfce`, { url: LINKS.simples })
    assert.equal(lida.corpo.resultado, 'ok')
    const r = await api.post<{ compra: { totalNota: number } }>(`/api/compras/${id}/finalizar`, { totalNota: null })
    assert.equal(r.corpo.compra.totalNota, lida.corpo.conferencia.aPagar)
  })
})
