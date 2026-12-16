// Integração: sugestões de recompra (#19), pela API real com Postgres, conferindo o contrato.
// A API sempre grava a compra com a data de hoje; aqui ela é recuada por SQL, como em nota-oficial.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import * as contrato from '../../shared/contratos/api.ts'
import { diaDaSemana, hojeSP, somarDias } from '../../shared/utils/datas.ts'
import { iniciarAmbiente, type Ambiente } from '../apoio/ambiente.ts'
import { clienteApi, conforme } from '../apoio/api.ts'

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
  mercadoId = (await api.post<{ id: number }>('/api/mercados', { nome: 'Mercado A' })).corpo.id
})

/** Compra finalizada de um item, `diasAtras` dias atrás. */
async function compraHa(diasAtras: number, nome: string, quantidade = 1) {
  const c = await api.post<{ id: number }>('/api/compras', { mercadoId })
  const r = await api.post(`/api/compras/${c.corpo.id}/itens`, {
    nome,
    categoriaId: 6,
    quantidade,
    unidade: 'un',
    precoUnitario: 500,
  })
  assert.equal(r.status, 200, JSON.stringify(r.corpo))
  await api.post(`/api/compras/${c.corpo.id}/finalizar`, {})
  const dia = somarDias(hojeSP(), -diasAtras)
  await amb.sql`update compra set data = ${dia}::date, finalizada_em = ${dia}::date + interval '12 hours' where id = ${c.corpo.id}`
}

const sugeridos = async () => conforme(contrato.respostaSugestoes, await api.get('/api/lista/sugestoes')).sugestoes

describe('sugestões de recompra', () => {
  it('sem histórico suficiente, não sugere nada', async () => {
    await compraHa(28, 'Café')
    await compraHa(14, 'Café')
    assert.deepEqual(await sugeridos(), [])
  })

  it('sugere o item que já passou do ritmo e não o que acabou de ser comprado', async () => {
    // Café: a cada 14 dias, última há 14 (passou). Arroz: a cada 28 dias, última há 1.
    for (const d of [42, 28, 14]) await compraHa(d, 'Café')
    for (const d of [57, 29, 1]) await compraHa(d, 'Arroz')

    const s = await sugeridos()
    assert.deepEqual(
      s.map((x) => [x.nome, x.diasDesde, x.duracaoDias, x.compras]),
      [['Café', 14, 14, 3]],
    )
    assert.equal(s[0]!.ultimaCompra, somarDias(hojeSP(), -14))
  })

  it('a quantidade comprada alonga a duração: 2 pacotes na última compra seguram a sugestão', async () => {
    await compraHa(42, 'Leite')
    await compraHa(28, 'Leite')
    await compraHa(14, 'Leite', 2)
    assert.deepEqual(await sugeridos(), [])
  })

  it('não sugere o que já está na lista', async () => {
    for (const d of [42, 28, 14]) await compraHa(d, 'Café')
    const { itemId } = (await sugeridos())[0]!
    await api.post('/api/lista', { itemId })
    assert.deepEqual(await sugeridos(), [])
  })

  it('adiar esconde a sugestão e diz até quando', async () => {
    for (const d of [42, 28, 14]) await compraHa(d, 'Café')
    const { itemId } = (await sugeridos())[0]!
    const r = await api.post<{ ok: boolean; ate: string }>(`/api/itens/${itemId}/adiar-sugestao`)
    assert.equal(r.status, 200)
    assert.equal(r.corpo.ate, somarDias(hojeSP(), 14))
    assert.deepEqual(await sugeridos(), [])
  })

  it('o adiamento termina no prazo', async () => {
    for (const d of [42, 28, 14]) await compraHa(d, 'Café')
    const { itemId } = (await sugeridos())[0]!
    await api.post(`/api/itens/${itemId}/adiar-sugestao`)
    await amb.sql`update item set sugestao_adiada_ate = ${somarDias(hojeSP(), -1)}::date where id = ${itemId}`
    assert.equal((await sugeridos()).length, 1)
  })

  it('horizonte seguinte (#99): sugere o que acaba antes da ida depois desta', async () => {
    // Ida hoje; Café a cada 14 dias, última há 5: não acaba até hoje, mas acaba antes da próxima semana.
    await api.put('/api/configuracao', { diaPreferido: diaDaSemana(hojeSP()) })
    for (const d of [33, 19, 5]) await compraHa(d, 'Café')
    assert.deepEqual(await sugeridos(), [])
    const seguinte = conforme(contrato.respostaSugestoes, await api.get('/api/lista/sugestoes?horizonte=seguinte'))
    assert.deepEqual(seguinte.sugestoes.map((s) => [s.nome, s.diasDesde]), [['Café', 5]])
  })

  it('horizonte inválido dá 400', async () => {
    assert.equal((await api.get('/api/lista/sugestoes?horizonte=amanha')).status, 400)
  })

  it('adiar item que não existe dá 404', async () => {
    assert.equal((await api.post('/api/itens/999/adiar-sugestao')).status, 404)
  })
})
