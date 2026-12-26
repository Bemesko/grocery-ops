// Integração: cancelar, corrigir a data e comprar o mesmo item em unidades e em kg.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import * as contrato from '../../shared/contratos/api.ts'
import { hojeSP, somarDias } from '../../shared/utils/datas.ts'
import { iniciarAmbiente, type Ambiente } from '../apoio/ambiente.ts'
import { clienteApi, conforme } from '../apoio/api.ts'
import { LINKS } from '../apoio/sefaz-falsa.ts'

let amb: Ambiente
let api: ReturnType<typeof clienteApi>
let mercadoId: number
before(async () => {
  amb = await iniciarAmbiente()
  api = clienteApi(amb.url)
})
after(() => amb.encerrar())
beforeEach(async () => {
  await amb.limpar()
  mercadoId = (await api.post<{ id: number }>('/api/mercados', { nome: 'Atacado' })).corpo.id
})

const HOJE = hojeSP()
const dia = (n: number) => somarDias(HOJE, -n)

/** Uma compra com um item, finalizada `ha` dias atrás. */
async function compra(ha: number, linha: Record<string, unknown>) {
  const { corpo } = await api.post<{ id: number }>('/api/compras', { mercadoId })
  assert.equal((await api.post(`/api/compras/${corpo.id}/itens`, { categoriaId: 1, ...linha })).status, 200)
  await api.post(`/api/compras/${corpo.id}/finalizar`)
  assert.equal((await api.patch(`/api/compras/${corpo.id}`, { data: dia(ha) })).status, 200)
  return corpo.id
}
const saldo = async () => conforme(contrato.saldo, await api.get('/api/saldo')).budget.saldo

describe('compra cancelada (#131)', () => {
  it('solta a nota, o item e o mercado', async () => {
    const { corpo: c } = await api.post<{ id: number }>('/api/compras', { mercadoId })
    const { corpo: linha } = await api.post<{ itemId: number }>(`/api/compras/${c.id}/itens`, { nome: 'Pitaia', categoriaId: 1, precoUnitario: 900, quantidade: 1, unidade: 'un' })
    assert.equal((await api.post(`/api/compras/${c.id}/nfce`, { url: LINKS.detalhada })).corpo.resultado, 'ok')
    assert.equal((await api.post(`/api/compras/${c.id}/cancelar`)).status, 200)

    assert.equal((await api.del(`/api/itens/${linha.itemId}`)).status, 200)
    const nova = await api.post<{ resultado: string; compraId: number; existente: boolean }>('/api/compras/nfce', { url: LINKS.detalhada })
    assert.deepEqual([nova.corpo.resultado, nova.corpo.existente], ['ok', false])
    assert.notEqual(nova.corpo.compraId, c.id)

    assert.equal((await api.del(`/api/mercados/${mercadoId}`)).status, 409, 'a compra nova está neste mercado')
    await api.del(`/api/compras/${nova.corpo.compraId}`)
    assert.equal((await api.del(`/api/mercados/${mercadoId}`)).status, 200)
  })
})

describe('corrigir uma compra (#132)', () => {
  it('corrigir a data dá o mesmo saldo que registrar com a data certa', async () => {
    await api.post('/api/saldo', { saldo: 100_000, dia: dia(10) })
    const { corpo } = await api.post<{ compraId: number }>('/api/compras/manual', { mercadoId, total: 7_000, data: HOJE })
    assert.equal(await saldo(), 93_000)
    await api.patch(`/api/compras/${corpo.compraId}`, { data: dia(20) })
    assert.equal(await saldo(), 100_000)
    await api.post('/api/compras/manual', { mercadoId, total: 7_000, data: dia(20) })
    assert.equal(await saldo(), 100_000)
  })

  it('data futura ou um campo inválido: nada é gravado', async () => {
    const { corpo } = await api.post<{ compraId: number }>('/api/compras/manual', { mercadoId, total: 7_000, data: dia(3) })
    const caminho = `/api/compras/${corpo.compraId}`
    const antes = await api.get(caminho)
    assert.equal((await api.patch(caminho, { totalNota: 1, data: dia(-1) })).status, 400)
    assert.equal((await api.patch(caminho, { totalNota: 1, mercadoId: 999 })).status, 404)
    assert.deepEqual(await api.get(caminho), antes)
  })

  it('confirmar a mesma data não muda a hora da compra', async () => {
    const id = await compra(0, { nome: 'Pão', precoUnitario: 900, quantidade: 1, unidade: 'un' })
    const hora = async () => (await amb.sql`select finalizada_em from compra where id = ${id}`)[0]!.finalizada_em as Date
    const antes = await hora()
    await api.patch(`/api/compras/${id}`, { data: HOJE })
    assert.deepEqual(await hora(), antes)
  })
})

describe('o mesmo item em unidades e em kg (#134)', () => {
  const unidades = { nome: 'Manga', precoUnitario: 500, quantidade: 2, unidade: 'un' }
  const quilos = { nome: 'Manga', precoUnitario: 1_200, quantidade: 0.9, unidade: 'kg' }

  it('não compara o preço por kg com o da unidade, e volta a comparar com o mesmo tipo', async () => {
    await compra(14, unidades)
    const kg = await compra(7, quilos)
    const un = await compra(0, { ...unidades, precoUnitario: 550 })
    const variacao = async (id: number) => conforme(contrato.resumoCompra, await api.get(`/api/compras/${id}`)).itens[0]!.variacao
    assert.equal(await variacao(kg), null)
    assert.equal((await variacao(un))!.percentual, 0.1)
  })

  it('em Gastos, as duas quantidades ficam separadas', async () => {
    await compra(0, unidades)
    await compra(0, quilos)
    const g = conforme(contrato.gastos, await api.get('/api/gastos'))
    assert.deepEqual(g.topItens.map((i) => [i.nome, i.quantidades, i.total]), [['Manga', { un: 2, kg: 0.9 }, 2_080]])
  })

  it('a estimativa da lista usa o preço e a quantidade da unidade do item', async () => {
    await compra(7, unidades)
    await compra(0, quilos)
    const [manga] = conforme(contrato.itemResumo.array(), await api.get('/api/itens'))
    const estimativa = async () => {
      await api.post('/api/lista', { itemId: manga!.id })
      return Object.values(conforme(contrato.respostaLista, await api.get('/api/lista')).itens[0]!.estimativas)
    }
    assert.deepEqual(await estimativa(), [1_080])
    await api.patch(`/api/itens/${manga!.id}`, { unidade: 'un' })
    assert.deepEqual(await estimativa(), [1_000])
  })
})
