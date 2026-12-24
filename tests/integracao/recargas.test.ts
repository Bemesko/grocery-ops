// Integração: recargas do VR (mensais e extras), o saldo que sobe sozinho e a migração da
// antiga recarga mensal. Nomes e valores fictícios.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import * as contrato from '../../shared/contratos/api.ts'
import { migracoes } from '../../server/db/migracoes.ts'
import { hojeSP, somarDias, ultimoDiaDoMes } from '../../shared/utils/datas.ts'
import { projetarBudget } from '../../shared/utils/budget.ts'
import { iniciarAmbiente, type Ambiente } from '../apoio/ambiente.ts'
import { clienteApi, conforme } from '../apoio/api.ts'

let amb: Ambiente
let api: ReturnType<typeof clienteApi>
const hoje = hojeSP()
const ontem = somarDias(hoje, -1)

before(async () => {
  amb = await iniciarAmbiente()
  api = clienteApi(amb.url)
})
after(() => amb.encerrar())
beforeEach(() => amb.limpar())

const saldo = async () => conforme(contrato.saldo, await api.get('/api/saldo')).budget.saldo
const lerRecargas = async () => conforme(contrato.recargas, await api.get('/api/recargas'))
const diaDe = (d: string) => Number(d.slice(8))
/** Recarga cadastrada há tempo: a API só cria de hoje em diante. */
async function recargaAntiga(dia: number, valor: number) {
  const [r] = await amb.sql`
    insert into recarga (nome, valor_centavos, dia, desde) values ('VR A', ${valor}, ${dia}, ${somarDias(hoje, -200)}::date) returning id
  `
  return r!.id as number
}

describe('recargas mensais', () => {
  it('cadastrar, renomear, apagar e recusar o que é inválido', async () => {
    for (const corpo of [{ valor: 100, dia: 1 }, { nome: 'A', dia: 1 }, { nome: 'A', valor: 0, dia: 1 }, { nome: 'A', valor: 100, dia: 32 }, { nome: 'A', valor: 100, dia: 0 }, { nome: 'A', valor: 3_000_000_000, dia: 1 }]) {
      assert.equal((await api.post('/api/recargas', corpo)).status, 400, JSON.stringify(corpo))
    }
    conforme(contrato.recargas, await api.post('/api/recargas', { nome: 'VR A', valor: 80_000, dia: 1 }))
    const r = conforme(contrato.recargas, await api.post('/api/recargas', { nome: 'VR B', valor: 70_000, dia: 23 }))
    assert.deepEqual(r.recargas.map((x) => [x.nome, x.valor, x.dia]), [['VR A', 80_000, 1], ['VR B', 70_000, 23]])
    assert.ok(r.recargas.every((x) => x.proxima > hoje))
    const id = r.recargas[1]!.id
    assert.equal(conforme(contrato.recargas, await api.patch(`/api/recargas/${id}`, { nome: 'VR C' })).recargas[1]!.nome, 'VR C')
    assert.equal((await api.patch('/api/recargas/9999', { nome: 'X' })).status, 404)
    assert.equal(conforme(contrato.recargas, await api.del(`/api/recargas/${id}`)).recargas.length, 1)
  })

  it('entra sozinha no saldo no dia dela, uma vez', async () => {
    await api.post('/api/saldo', { saldo: 10_000, dia: ontem })
    await recargaAntiga(diaDe(hoje), 50_000)
    assert.equal(await saldo(), 60_000)
    // A Lista e Gastos usam o mesmo saldo e o mesmo orçamento.
    const b = conforme(contrato.saldo, await api.get('/api/saldo')).budget
    const g = conforme(contrato.gastos, await api.get('/api/gastos'))
    assert.equal(g.saldo, 60_000)
    assert.equal(g.semanas!.find((s) => s.situacao === 'atual')!.budget, projetarBudget(b).budget)
    const futura = g.semanas!.find((s) => s.situacao === 'futura')
    if (futura) assert.equal(futura.budget, projetarBudget(b).semanalNormal)
  })

  it('ajuste no dia da recarga já a inclui', async () => {
    await recargaAntiga(diaDe(hoje), 50_000)
    await api.post('/api/saldo', { saldo: 60_000 })
    assert.equal(await saldo(), 60_000)
    await amb.limpar()
    await recargaAntiga(diaDe(ontem), 50_000)
    await api.post('/api/saldo', { saldo: 60_000, dia: ontem })
    assert.equal(await saldo(), 60_000)
  })

  it('editar ou apagar depois de cair não muda o saldo', async () => {
    await api.post('/api/saldo', { saldo: 10_000, dia: somarDias(hoje, -3) })
    const id = await recargaAntiga(diaDe(hoje), 50_000)
    await api.patch(`/api/recargas/${id}`, { valor: 90_000 })
    assert.equal(await saldo(), 60_000)
    const [nova] = (await lerRecargas()).recargas
    assert.equal(nova!.valor, 90_000)
    assert.ok(nova!.proxima > ultimoDiaDoMes(hoje))
    // Outra mudança no mesmo mês, para um dia que já passou ou não: continua valendo no mês que vem.
    await api.patch(`/api/recargas/${nova!.id}`, { dia: 31 })
    const [outra] = (await lerRecargas()).recargas
    assert.ok(outra!.proxima > ultimoDiaDoMes(hoje))
    assert.equal(await saldo(), 60_000)
    await api.del(`/api/recargas/${outra!.id}`)
    assert.equal((await lerRecargas()).recargas.length, 0)
    assert.equal(await saldo(), 60_000)
  })
})

describe('recarga extra', () => {
  it('hoje soma mesmo depois de um ajuste de hoje; apagar desfaz', async () => {
    await api.post('/api/saldo', { saldo: 10_000 })
    const antes = projetarBudget(conforme(contrato.saldo, await api.get('/api/saldo')).budget).budget
    const r = conforme(contrato.recargas, await api.post('/api/recargas/extras', { nome: 'Retroativo', valor: 40_000, dia: hoje }))
    assert.equal(r.extras[0]!.situacao, 'somada')
    assert.equal(await saldo(), 50_000)
    assert.ok(projetarBudget(conforme(contrato.saldo, await api.get('/api/saldo')).budget).budget > antes)
    await api.del(`/api/recargas/extras/${r.extras[0]!.id}`)
    assert.equal(await saldo(), 10_000)
  })

  it('passada, futura, antes do ajuste e sem saldo', async () => {
    const nova = async (dia: string) =>
      conforme(contrato.recargas, await api.post('/api/recargas/extras', { nome: dia, valor: 1_000, dia })).extras.find((x) => x.nome === dia)!.situacao
    assert.equal(await nova(ontem), 'sem_saldo')
    await api.post('/api/saldo', { saldo: 10_000, dia: somarDias(hoje, -2) })
    assert.equal(await saldo(), 11_000)
    assert.equal(await nova(somarDias(hoje, 5)), 'futura')
    assert.equal(await nova(somarDias(hoje, -4)), 'incluida')
    assert.equal(await saldo(), 11_000)
    assert.equal((await api.post('/api/recargas/extras', { nome: 'X', valor: 1_000, dia: '2026-02-30' })).status, 400)
  })
})

describe('migração 012', () => {
  it('a antiga recarga mensal vira uma recarga no dia 1; sem ela, nada é criado', async () => {
    const sql012 = migracoes.find((m) => m.id === '012_recargas')!.sql
    const testar = (valor: string | null) =>
      amb.sql
        .begin(async (tx) => {
          await tx`drop table recarga, recarga_extra`
          if (valor) await tx`insert into configuracao (chave, valor) values ('recarga_mensal', ${valor}::text::jsonb)`
          await tx.unsafe(sql012)
          const linhas = await tx`select nome, valor_centavos, dia, desde::text, ate from recarga`
          const [resto] = await tx`select count(*)::int as n from configuracao where chave = 'recarga_mensal'`
          throw Object.assign(new Error('desfazer'), { linhas: [...linhas], resto: resto!.n })
        })
        .catch((e) => e as { linhas: Record<string, unknown>[]; resto: number })
    const com = (await testar('150000')) as { linhas: Record<string, unknown>[]; resto: number }
    assert.deepEqual(com.linhas, [{ nome: 'VR', valor_centavos: 150_000, dia: 1, desde: hoje, ate: null }])
    assert.equal(com.resto, 0)
    assert.deepEqual(((await testar(null)) as { linhas: unknown[] }).linhas, [])
  })
})
