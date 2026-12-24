// Integração: reserva e pagamentos das marmitas, com o saldo do VR e o orçamento. Inclui uma
// propriedade com o banco: sequências quaisquer de ações, comparadas com um modelo em memória.
// Valores fictícios.
import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import * as fc from 'fast-check'
import * as contrato from '../../shared/contratos/api.ts'
import { projetarBudget } from '../../shared/utils/budget.ts'
import { hojeSP, somarDias } from '../../shared/utils/datas.ts'
import { somarMeses } from '../../shared/utils/periodos.ts'
import { iniciarAmbiente, type Ambiente } from '../apoio/ambiente.ts'
import { clienteApi, conforme } from '../apoio/api.ts'
import { execucoes } from '../apoio/geradores.ts'

let amb: Ambiente
let api: ReturnType<typeof clienteApi>
const hoje = hojeSP()
const mes = hoje.slice(0, 7)
const mesPassado = somarMeses(mes, -1)

before(async () => {
  amb = await iniciarAmbiente()
  api = clienteApi(amb.url)
})
after(() => amb.encerrar())
beforeEach(() => amb.limpar())

const lerBudget = async () => conforme(contrato.saldo, await api.get('/api/saldo')).budget
const lerGastos = async (periodo = mes) => conforme(contrato.gastos, await api.get(`/api/gastos?periodo=${periodo}`))
const reservar = async (valor: number) => conforme(contrato.marmitas, await api.put('/api/marmitas/reserva', { valor }))
const pagar = async (valor: number, data = hoje) => conforme(contrato.marmitas, await api.post('/api/marmitas', { valor, data }))
const semanal = async () => projetarBudget(await lerBudget()).budget

describe('marmitas', () => {
  it('recusa o que é inválido', async () => {
    for (const corpo of [{ data: hoje }, { valor: 0, data: hoje }, { valor: 100 }, { valor: 100, data: somarDias(hoje, 1) }, { valor: 3_000_000_000, data: hoje }]) {
      assert.equal((await api.post('/api/marmitas', corpo)).status, 400, JSON.stringify(corpo))
    }
    for (const valor of [-1, undefined, 3_000_000_000]) assert.equal((await api.put('/api/marmitas/reserva', { valor })).status, 400)
  })

  it('a reserva sai do orçamento, não do saldo; pagar dentro dela só mexe no saldo', async () => {
    await api.post('/api/saldo', { saldo: 100_000 })
    const semReserva = await semanal()
    await reservar(50_000)
    const b = await lerBudget()
    assert.deepEqual([b.saldo, b.reservado], [100_000, 50_000])
    const comReserva = await semanal()
    assert.ok(comReserva < semReserva)

    const r = await pagar(30_000)
    assert.deepEqual([r.reserva, r.total, r.restante], [50_000, 30_000, 20_000])
    assert.equal((await lerBudget()).saldo, 70_000)
    assert.equal(await semanal(), comReserva)

    // Conferir o saldo no app do VR depois de pagar não desconta a marmita de novo.
    await api.post('/api/saldo', { saldo: 70_000 })
    assert.equal(await semanal(), comReserva)

    // Passou da reserva: a diferença sai do mercado.
    const passou = await pagar(24_000)
    assert.equal(passou.restante, 0)
    assert.ok((await semanal()) < comReserva)
    conforme(contrato.marmitas, await api.del(`/api/marmitas/${passou.pagamentos[0]!.id}`))
    assert.equal(await semanal(), comReserva)

    const g = await lerGastos()
    assert.deepEqual(g.marmitas, { total: 30_000, reserva: 50_000, restante: 20_000 })
    assert.equal(g.total, 0)
    assert.equal(g.saldo, 70_000)
    assert.equal(g.semanas!.find((s) => s.situacao === 'atual')!.budget, comReserva)

    await reservar(0)
    assert.equal((await lerBudget()).reservado, 0)
  })

  it('mês encerrado: guarda a sobra nele, e ela volta para o mês atual', async () => {
    await amb.sql`insert into reserva_marmitas (mes, valor_centavos) values (${`${mesPassado}-01`}::date, 50000)`
    await api.post('/api/saldo', { saldo: 200_000, dia: `${mesPassado}-01` })
    const antes = await lerGastos(mesPassado)
    await pagar(30_000, `${mesPassado}-10`)
    const depois = await lerGastos(mesPassado)
    assert.equal(depois.saldo, 170_000)
    assert.deepEqual(depois.semanas!.map((s) => s.budget), antes.semanas!.map((s) => s.budget))
    // No mês atual só a reserva dele está guardada: a sobra de 20.000 já é do mercado.
    const b = await lerBudget()
    assert.deepEqual([b.saldo, b.reservado], [170_000, 50_000])
    assert.deepEqual((await api.get<{ recente: unknown }>('/api/marmitas')).corpo.recente, { meses: 1, media: 30_000, maior: 30_000 })
  })

  it('mês futuro: a projeção desconta a reserva, sem mostrá-la como recarga', async () => {
    await api.post('/api/saldo', { saldo: 0 })
    await api.post('/api/recargas', { nome: 'VR', valor: 120_000, dia: 1 })
    const proximo = somarMeses(mes, 2)
    const sem = await lerGastos(proximo)
    await reservar(40_000)
    const com = await lerGastos(proximo)
    assert.equal(com.saldo, 120_000)
    assert.deepEqual(com.marmitas, { total: 0, reserva: 40_000, restante: 40_000 })
    assert.ok(com.semanas!.every((s, i) => s.budget! < sem.semanas![i]!.budget!))
    assert.ok(com.semanas!.flatMap((s) => s.recargas ?? []).every((e) => e.valor > 0))
  })
})

describe('propriedade: qualquer sequência de ações', () => {
  type Acao =
    | { tipo: 'pagar'; valor: number; ha: number }
    | { tipo: 'apagar'; qual: number }
    | { tipo: 'reservar'; valor: number }
    | { tipo: 'conferir' }
  const acao: fc.Arbitrary<Acao> = fc.oneof(
    fc.record({ tipo: fc.constant('pagar' as const), valor: fc.integer({ min: 1, max: 30_000 }), ha: fc.integer({ min: 0, max: 35 }) }),
    fc.record({ tipo: fc.constant('apagar' as const), qual: fc.nat(10) }),
    fc.record({ tipo: fc.constant('reservar' as const), valor: fc.nat(60_000) }),
    fc.record({ tipo: fc.constant('conferir' as const) }),
  )

  it('saldo e reserva batem com o modelo, e informar o saldo que o app já mostra não muda o orçamento', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(acao, { minLength: 1, maxLength: 10 }), async (acoes) => {
        await amb.limpar()
        await api.post('/api/saldo', { saldo: 1_000_000, dia: somarDias(hoje, -40) })
        let informado = 1_000_000
        let reserva = 0
        // `sai`: o pagamento é mais novo que o último saldo informado.
        let pagos: { id: number; valor: number; data: string; sai: boolean }[] = []
        let conferiu = false
        for (const a of acoes) {
          if (a.tipo === 'pagar') {
            const data = somarDias(hoje, -a.ha)
            const antes = new Set(pagos.map((p) => p.id))
            const r = await pagar(a.valor, data)
            pagos.push({ id: r.pagamentos.find((p) => !antes.has(p.id))!.id, valor: a.valor, data, sai: !conferiu || data === hoje })
          } else if (a.tipo === 'apagar') {
            const alvo = pagos[a.qual % Math.max(1, pagos.length)]
            if (!alvo) continue
            await api.del(`/api/marmitas/${alvo.id}`)
            pagos = pagos.filter((p) => p !== alvo)
          } else if (a.tipo === 'reservar') {
            reserva = a.valor
            await reservar(a.valor)
          } else {
            const antes = await lerGastos()
            const lista = await lerBudget()
            informado = lista.saldo
            await api.post('/api/saldo', { saldo: informado })
            pagos = pagos.map((p) => ({ ...p, sai: false }))
            conferiu = true
            assert.deepEqual(await lerBudget(), lista)
            // Sem ajuste nem recarga no mês, Gastos não mostra orçamento: o ajuste passa a mostrar.
            if (antes.saldo !== null) assert.deepEqual(await lerGastos(), antes)
          }
          const b = await lerBudget()
          const soma = (lista: typeof pagos) => lista.reduce((t, p) => t + p.valor, 0)
          assert.equal(b.saldo, informado - soma(pagos.filter((p) => p.sai)))
          assert.equal(b.reservado, Math.max(0, reserva - soma(pagos.filter((p) => p.data.startsWith(mes)))))
        }
      }),
      execucoes(20),
    )
  })
})
