// Regras de budget semanal (docs/produto-v1.md, "Orçamento"). Rode com `make unit`.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { evolucaoSemanas, planoDoMes, projetarBudget, type BaseBudget } from '../shared/utils/budget.ts'
import { diaPreferidoDa, diasDaIdaAtrasada, semanaDaCompra, semanaEfetiva, semanasDoCiclo, validarDia } from '../shared/utils/datas.ts'
import type { RecargaMensal } from '../shared/utils/recargas.ts'

const SEXTA = 4
const SEGUNDA = 0

describe('semanaDaCompra', () => {
  it('segunda e terça são da semana corrente', () => {
    assert.equal(semanaDaCompra('2026-11-09'), '2026-11-09') // segunda
    assert.equal(semanaDaCompra('2026-11-10'), '2026-11-09') // terça
  })
  it('de quarta a domingo, da semana seguinte', () => {
    assert.equal(semanaDaCompra('2026-11-11'), '2026-11-16') // quarta
    assert.equal(semanaDaCompra('2026-11-13'), '2026-11-16') // sexta
    assert.equal(semanaDaCompra('2026-11-08'), '2026-11-09') // domingo
  })
})

describe('diaPreferidoDa', () => {
  it('sexta da janela (quarta a terça) da semana', () => {
    assert.equal(diaPreferidoDa('2026-11-16', SEXTA), '2026-11-13')
  })
  it('segunda e terça caem na própria semana', () => {
    assert.equal(diaPreferidoDa('2026-11-16', SEGUNDA), '2026-11-16')
    assert.equal(diaPreferidoDa('2026-11-16', 1), '2026-11-17')
  })
})

describe('semanasDoCiclo', () => {
  it('novembro/2026 com sexta: idas em 6, 13, 20 e 27', () => {
    const s = semanasDoCiclo('2026-11', SEXTA)
    assert.deepEqual(
      s.map((x) => [x.segunda, x.inicio, x.fim, x.diaPreferido]),
      [
        // o dia 1 (domingo) seria da semana com ida em 30/out: vai para a 1ª semana de novembro
        ['2026-11-09', '2026-11-01', '2026-11-10', '2026-11-06'],
        ['2026-11-16', '2026-11-11', '2026-11-17', '2026-11-13'],
        ['2026-11-23', '2026-11-18', '2026-11-24', '2026-11-20'],
        // a ida de sexta 27 vale para a semana de 30/11 e sai do saldo de novembro
        ['2026-11-30', '2026-11-25', '2026-11-30', '2026-11-27'],
      ],
    )
  })

  it('dezembro/2026: compra na terça dia 1 vai para a 1ª semana de dezembro', () => {
    const s = semanasDoCiclo('2026-12', SEXTA)
    assert.deepEqual(s[0], { segunda: '2026-12-07', inicio: '2026-12-01', fim: '2026-12-08', diaPreferido: '2026-12-04' })
    assert.equal(semanaEfetiva('2026-12-01', SEXTA).segunda, '2026-12-07')
  })

  it('mês que termina na quinta: compras de quarta e quinta ficam na última semana do mês', () => {
    // dez/2026 termina numa quinta (31); a sexta seguinte (1/jan) é do ciclo de janeiro
    const s = semanasDoCiclo('2026-12', SEXTA)
    const ultima = s.at(-1)!
    assert.equal(ultima.diaPreferido, '2026-12-25')
    assert.equal(ultima.fim, '2026-12-31')
    assert.equal(semanaEfetiva('2026-12-30', SEXTA).segunda, ultima.segunda)
  })

  it('ida atrasada: compra no domingo 1/11 vira a semana de 2/11 e novembro tem 5 semanas', () => {
    assert.deepEqual(diasDaIdaAtrasada('2026-11', SEXTA), { inicio: '2026-11-01', fim: '2026-11-03' })
    const s = semanasDoCiclo('2026-11', SEXTA, true)
    assert.deepEqual(
      s.map((x) => [x.segunda, x.inicio, x.fim, Boolean(x.atrasada)]),
      [
        ['2026-11-02', '2026-11-01', '2026-11-03', true],
        ['2026-11-09', '2026-11-04', '2026-11-10', false],
        ['2026-11-16', '2026-11-11', '2026-11-17', false],
        ['2026-11-23', '2026-11-18', '2026-11-24', false],
        ['2026-11-30', '2026-11-25', '2026-11-30', false],
      ],
    )
    // a ida de sexta 6/11 continua na semana de 9/11
    assert.equal(semanaEfetiva('2026-11-06', SEXTA, true).segunda, '2026-11-09')
  })

  it('mês cuja primeira janela começa no dia 1 não tem ida atrasada', () => {
    // out/2026: quinta 1/10 já é da semana de 5/10 (ida sexta 2/10)
    assert.equal(diasDaIdaAtrasada('2026-10', SEXTA), null)
    assert.equal(semanasDoCiclo('2026-10', SEXTA, true).length, semanasDoCiclo('2026-10', SEXTA).length)
  })

  it('cobre todos os dias do mês, sem buracos', () => {
    for (const mes of ['2026-02', '2026-11', '2026-12', '2027-03']) {
      for (const p of [0, 1, 2, 3, 4, 5, 6]) {
        const s = semanasDoCiclo(mes, p)
        assert.equal(s[0]!.inicio, `${mes}-01`)
        for (let i = 1; i < s.length; i++) assert.ok(s[i]!.inicio > s[i - 1]!.fim)
        for (const x of s) assert.equal(x.diaPreferido.slice(0, 7), mes)
      }
    }
  })
})

/** `n` semanas depois da atual, no mesmo mês e sem recarga. */
const semRecarga = (n: number) => ['2026-11-13', '2026-11-20', '2026-11-27'].slice(0, n).map((ida) => ({ ida, entradas: [] }))

function base(parcial: Partial<BaseBudget>): BaseBudget {
  return {
    configurado: true,
    saldo: 0,
    gastoPeriodo: 0,
    saldoInicioPeriodo: 0,
    semana: '2026-11-09',
    inicio: '2026-11-01',
    fim: '2026-11-10',
    diaPreferido: '2026-11-06',
    proximas: semRecarga(3),
    ...parcial,
  }
}

describe('projetarBudget', () => {
  it('domingo 8/nov, saldo R$ 660 depois da ida de sexta 6: R$ 220 nas próximas 3 semanas', () => {
    const gasto = 300_00
    const p = projetarBudget(base({ saldo: 660_00, gastoPeriodo: gasto, saldoInicioPeriodo: 660_00 + gasto }))
    assert.equal(p.budget, 240_00) // (660 + 300) / 4
    assert.equal(p.restante, -60_00)
    assert.equal(p.proximasSemanas, 220_00)
    assert.equal(p.semanasDepois, 3)
  })

  it('transbordo do carrinho divide o que sobra pelas semanas seguintes', () => {
    const p = projetarBudget(base({ saldo: 880_00, saldoInicioPeriodo: 880_00 }), 280_00)
    assert.equal(p.budget, 220_00)
    assert.equal(p.excedeu, true)
    assert.equal(p.proximasSemanas, 200_00)
  })

  it('última semana do ciclo não tem próximas semanas', () => {
    const p = projetarBudget(base({ saldo: 200_00, saldoInicioPeriodo: 200_00, proximas: [] }), 50_00)
    assert.equal(p.budget, 200_00)
    assert.equal(p.proximasSemanas, null)
    assert.equal(p.ultimoPeriodo, true)
  })
})

describe('evolucaoSemanas', () => {
  const semanas = semanasDoCiclo('2026-11', SEXTA)

  it('reconstrói o budget de cada semana a partir do saldo de agora', () => {
    // recarga de 1.200; gastos: 300 (sem. 9/11) e 240 (sem. 16/11); hoje é 18/11 (sem. 23/11)
    const gastos = new Map([
      ['2026-11-09', 300_00],
      ['2026-11-16', 240_00],
    ])
    const e = evolucaoSemanas(semanas, gastos, 660_00, '2026-11-18')
    assert.deepEqual(
      e.map((x) => [x.segunda, x.budget, x.gasto, x.situacao]),
      [
        ['2026-11-09', 300_00, 300_00, 'passada'], // 1.200 / 4
        ['2026-11-16', 300_00, 240_00, 'passada'], // 900 / 3
        ['2026-11-23', 330_00, 0, 'atual'], // 660 / 2
        ['2026-11-30', 330_00, 0, 'futura'],
      ],
    )
  })

  it('ajuste para mais no fim do mês não leva o dinheiro novo às semanas passadas', () => {
    // 1.200 no início; 300 e 240 gastos; na semana de 23/11 (hoje) o ajuste somou 1.000 ao saldo de 660
    const gastos = new Map([
      ['2026-11-09', 300_00],
      ['2026-11-16', 240_00],
    ])
    const vistos = new Map([
      ['2026-11-09', 660_00],
      ['2026-11-16', 660_00],
      ['2026-11-23', 1_00], // só vale para semana passada
    ])
    const e = evolucaoSemanas(semanas, gastos, 1_660_00, '2026-11-18', undefined, vistos)
    assert.deepEqual(e.map((x) => x.budget), [300_00, 300_00, 830_00, 830_00])
  })

  it('a semana atual guarda o orçamento inteiro: o gasto dela não mexe nas futuras', () => {
    // domingo 8/nov, saldo 660 depois de 135,01 gastos na semana de 9/11: (660 + 135,01) / 4
    const e = evolucaoSemanas(semanas, new Map([['2026-11-09', 135_01]]), 660_00, '2026-11-08')
    assert.equal(e[0]!.situacao, 'atual')
    assert.equal(e[0]!.budget, 198_75)
    assert.deepEqual(
      e.slice(1).map((x) => [x.budget, x.situacao]),
      [
        [198_75, 'futura'],
        [198_75, 'futura'],
        [198_75, 'futura'],
      ],
    )
  })

  it('#64: compra pequena antes da ida principal não infla a última semana', () => {
    // 20/11: saldo 412,63 antes das compras da semana de 23/11 (2 semanas restantes);
    // a compra de 25,11 já foi finalizada, a de 216,34 ainda não
    const semanasNov = semanasDoCiclo('2026-11', SEXTA).slice(-2)
    const saldoFim = 412_63 - 25_11
    const e = evolucaoSemanas(semanasNov, new Map([['2026-11-23', 25_11]]), saldoFim, '2026-11-20')
    assert.equal(e[0]!.budget, 206_32) // 412,63 / 2
    assert.equal(e[1]!.budget, 206_31) // não 387,52
    assert.equal(e[1]!.situacao, 'futura')
  })

  it('estourar a semana atual já desconta o excedente das futuras', () => {
    const semanasNov = semanasDoCiclo('2026-11', SEXTA).slice(-2)
    // 412,63 no início da semana de 23/11; gastou 300 (budget 206,32) e sobraram 112,63
    const e = evolucaoSemanas(semanasNov, new Map([['2026-11-23', 300_00]]), 112_63, '2026-11-20')
    assert.equal(e[0]!.budget, 206_32)
    assert.equal(e[1]!.budget, 112_63) // não 206,31
    assert.equal(e[1]!.repassado, 206_31 - 112_63)
  })

  it('estouro dividido entre as semanas futuras (4 semanas, 323,99 na atual)', () => {
    const dez = semanasDoCiclo('2026-12', SEXTA)
    const e = evolucaoSemanas(dez, new Map([[dez[0]!.segunda, 323_99]]), 662_25, dez[0]!.inicio)
    assert.equal(e[0]!.budget, 246_56)
    assert.deepEqual(e.slice(1).map((x) => x.budget), [220_75, 220_75, 220_75])
    assert.equal(e[1]!.repassado, 246_56 - 220_75)
  })

  it('gasto abaixo do orçamento não mexe nas futuras nem marca repasse', () => {
    const e = evolucaoSemanas(semanas, new Map([['2026-11-09', 135_01]]), 660_00, '2026-11-08')
    assert.ok(e.slice(1).every((x) => x.repassado === undefined))
  })

  it('sem ajuste de saldo no ciclo, só o gasto', () => {
    const e = evolucaoSemanas(semanas, new Map([['2026-11-09', 100_00]]), null, '2026-12-05')
    assert.equal(e[0]!.budget, null)
    assert.equal(e[0]!.gasto, 100_00)
    assert.ok(e.every((x) => x.situacao === 'passada'))
  })
})

describe('validarDia', () => {
  it('só uma data que existe, no formato AAAA-MM-DD', () => {
    assert.deepEqual(['2026-11-06', '2028-02-29'].map(validarDia), ['2026-11-06', '2028-02-29'])
    for (const ruim of ['2026-02-30', '2027-02-29', '2026-13-01', '2026-11-6', '2026-11-06T10:00', 'x2026-11-06', '', null, 20261106, ['2026-11-06']]) assert.equal(validarDia(ruim), null, String(ruim))
  })
})

describe('projetarBudget: os limites', () => {
  it('gastar exatamente o orçamento, ou o saldo todo, não é passar', () => {
    const p = projetarBudget(base({ saldo: 200_00, saldoInicioPeriodo: 200_00, proximas: [] }), 200_00)
    assert.deepEqual([p.excedeu, p.faltaSaldo, p.saldoApos, p.restante, p.semanasDepois], [false, false, 0, 0, 0])
    const q = projetarBudget(base({ saldo: 200_00, saldoInicioPeriodo: 200_00, proximas: [] }), 200_01)
    assert.deepEqual([q.excedeu, q.faltaSaldo, q.saldoApos, q.usaReserva], [true, true, -1, 0])
  })
  it('a compra que passa do livre usa a reserva, até o saldo inteiro', () => {
    const usa = (compra: number) => projetarBudget(base({ saldo: 200_00, reservado: 50_00, saldoInicioPeriodo: 150_00, proximas: [] }), compra).usaReserva
    assert.deepEqual([usa(150_00), usa(150_01), usa(200_00), usa(200_01)], [0, 1, 50_00, 0])
  })
})

describe('planoDoMes', () => {
  const mensal = (parcial: Partial<RecargaMensal> = {}): RecargaMensal => ({ id: 1, nome: 'VR', valor: 800_00, dia: 1, desde: '2026-01-01', ate: null, ...parcial })
  const extra = (dia: string) => ({ recarga: null, nome: 'Extra', valor: 1, dia })
  const dias = (p: { entradas: { dia: string }[] }) => p.entradas.map((e) => e.dia)

  it('sem recarga mensal valendo, o plano para no fim do mês', () => {
    // A última ida de outubro é na sexta 30: a recarga que terminou até ela não conta em novembro.
    for (const mensais of [[], [mensal({ ate: '2026-10-30' })]]) {
      const p = planoDoMes('2026-11', SEXTA, { mensais, extras: [extra('2026-11-01'), extra('2026-11-30'), extra('2026-10-31'), extra('2026-12-01')] })
      assert.deepEqual([p.depois, dias(p)], [[], ['2026-11-01', '2026-11-30']])
    }
    assert.deepEqual(planoDoMes('2026-11', SEXTA, { mensais: [], extras: [] }).reservas, [])
  })
  it('com uma mensal, vai até 3 meses depois do último mostrado, tudo em ordem de dia', () => {
    const p = planoDoMes('2026-11', SEXTA, { mensais: [mensal({ ate: '2026-10-31' }), mensal()], extras: [extra('2026-11-15'), extra('2027-02-28')], reservas: [{ mes: '2026-12', valor: 100_00 }] })
    assert.deepEqual([p.depois[0]!.inicio, p.depois.at(-1)!.fim], ['2026-12-01', '2027-02-28'])
    assert.deepEqual(dias(p), ['2026-11-01', '2026-11-15', '2026-12-01', '2026-12-01', '2027-01-01', '2027-01-01', '2027-02-01', '2027-02-01', '2027-02-28'])
    assert.equal(planoDoMes('2026-11', SEXTA, { mensais: [mensal({ ate: '2026-10-31' })], extras: [] }).depois.length > 0, true)
    assert.equal(planoDoMes('2026-11', SEXTA, { mensais: [mensal()], extras: [] }, '2026-12').depois.at(-1)!.fim, '2027-03-31')
  })
  it('a recarga entre a última ida e o fim do mês anterior já conta neste', () => {
    assert.equal(dias(planoDoMes('2026-11', SEXTA, { mensais: [mensal({ dia: 31 })], extras: [] }))[0], '2026-10-31')
    assert.equal(dias(planoDoMes('2026-11', SEXTA, { mensais: [mensal({ dia: 30 })], extras: [] }))[0], '2026-11-30')
  })
})

describe('evolucaoSemanas: gastar exatamente o orçamento', () => {
  it('não marca repasse, e a reserva não aparece como recarga', () => {
    const nov = semanasDoCiclo('2026-11', SEXTA)
    const reserva = { recarga: null, reserva: true as const, nome: 'Marmitas', valor: -100_00, dia: '2026-11-01' }
    const e = evolucaoSemanas(nov, new Map([[nov[0]!.segunda, 100_00]]), 300_00, '2026-11-06', { depois: [], mensais: [], entradas: [reserva] })
    assert.deepEqual(e.map((x) => [x.budget, x.repassado, x.recargas]), Array(4).fill([100_00, undefined, undefined]))
  })
})
