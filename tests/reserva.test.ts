// Reserva das marmitas: exemplos de docs/produto-v1.md ("Orçamento"). Valores fictícios. As
// regras gerais estão em tests/propriedades/reserva.test.ts.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { evolucaoSemanas, planoDasSemanas, planoDoMes, projetarBudget, type BaseBudget } from '../shared/utils/budget.ts'
import { semanasDoCiclo } from '../shared/utils/datas.ts'
import { simularSemanas, type RecargaMensal } from '../shared/utils/recargas.ts'
import { entradasDaReserva, reservaDoMes, restanteDaReserva, resumoRecente } from '../shared/utils/reserva.ts'

const SEXTA = 4
const mensal = (id: number, dia: number): RecargaMensal => ({ id, nome: `VR ${id}`, valor: 800_00, dia, desde: '2026-01-01', ate: null })

describe('reserva em vigor', () => {
  const reservas = [
    { mes: '2026-10', valor: 500_00 },
    { mes: '2026-12', valor: 0 },
  ]
  it('vale do mês dela até a próxima mudança', () => {
    assert.deepEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01'].map((m) => reservaDoMes(reservas, m)), [0, 500_00, 500_00, 0, 0])
  })
  it('sai no dia 1 de cada mês; desligada, não sai', () => {
    assert.deepEqual(entradasDaReserva(reservas, '2026-10-02', '2027-01-31').map((e) => [e.dia, e.valor]), [['2026-11-01', -500_00]])
  })
})

describe('orçamento com a reserva', () => {
  // Novembro/2026 com sexta: 4 semanas. Sem recarga cadastrada, 1.600 no saldo e 500 de reserva.
  const semanas = semanasDoCiclo('2026-11', SEXTA)
  const budgets = (saldo: number, pago: number) =>
    evolucaoSemanas(semanas, new Map(), saldo - restanteDaReserva(500_00, pago), '2026-11-06').map((s) => s.budget)

  it('antes de pagar, pagando dentro da reserva e passando dela', () => {
    assert.deepEqual(budgets(1_600_00, 0), [275_00, 275_00, 275_00, 275_00])
    assert.deepEqual(budgets(1_300_00, 300_00), [275_00, 275_00, 275_00, 275_00])
    assert.deepEqual(budgets(1_060_00, 540_00), [265_00, 265_00, 265_00, 265_00])
  })

  it('recargas nos dias 1 e 23: todo mês separa a reserva dele', () => {
    const jan = semanasDoCiclo('2027-01', SEXTA)
    const reservas = [{ mes: '2027-01', valor: 500_00 }]
    const { depois, entradas } = planoDoMes('2027-01', SEXTA, { mensais: [mensal(1, 1), mensal(2, 23)], extras: [], reservas })
    const b = simularSemanas(0, planoDasSemanas([...jan, ...depois], entradas, '2026-12-31')).map(Math.round)
    // Até a segunda recarga só há 300 (800 − 500) para 4 idas; depois, 1.100 por mês.
    assert.deepEqual(b.slice(0, 9), [75_00, 75_00, 75_00, 75_00, 275_00, 275_00, 275_00, 275_00, 275_00])
  })

  it('reserva maior que o saldo: orçamento zero, e o Mercado avisa que usa o dinheiro dela', () => {
    const base: BaseBudget = {
      configurado: true,
      saldo: 400_00,
      reservado: 500_00,
      gastoPeriodo: 0,
      saldoInicioPeriodo: -100_00,
      semana: semanas[0]!.segunda,
      inicio: semanas[0]!.inicio,
      fim: semanas[0]!.fim,
      diaPreferido: semanas[0]!.diaPreferido,
      proximas: [],
    }
    assert.equal(projetarBudget(base).budget, 0)
    assert.equal(projetarBudget(base).usaReserva, 0)
    assert.equal(projetarBudget(base, 50_00).usaReserva, 50_00)
    assert.equal(projetarBudget({ ...base, saldo: 900_00 }, 450_00).usaReserva, 50_00)
    // Se falta até no saldo todo, o aviso é outro.
    const falta = projetarBudget(base, 450_00)
    assert.deepEqual([falta.faltaSaldo, falta.usaReserva], [true, 0])
  })
})

describe('resumoRecente', () => {
  it('média e maior dos últimos 6 meses completos com pagamento', () => {
    const porMes = [
      { mes: '2026-05', total: 900_00 },
      { mes: '2026-06', total: 400_00 },
      { mes: '2026-11', total: 501_01 },
      { mes: '2026-12', total: 800_00 },
    ]
    assert.deepEqual(resumoRecente(porMes, '2026-12'), { meses: 2, media: 450_51, maior: 501_01 })
    assert.equal(resumoRecente([porMes[3]!], '2026-12'), null)
  })
})
