// Recargas do VR: dias em que caem e divisão do dinheiro (docs/produto-v1.md, "Orçamento").
// Valores e nomes fictícios.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { evolucaoSemanas, planoDasSemanas, projetarBudget, type BaseBudget } from '../shared/utils/budget.ts'
import { semanasDoCiclo } from '../shared/utils/datas.ts'
import {
  diaNoMes,
  entradaDaExtra,
  idaDa,
  ocorrencias,
  orcamentoDaSemana,
  proximaRecarga,
  semanasNoHorizonte,
  simularSemanas,
  somarEntradas,
  type Entrada,
  type RecargaMensal,
} from '../shared/utils/recargas.ts'

const SEXTA = 4
const mensal = (id: number, dia: number, valor: number, parcial: Partial<RecargaMensal> = {}): RecargaMensal => ({
  id,
  nome: `VR ${id}`,
  valor,
  dia,
  desde: '2026-01-01',
  ate: null,
  ...parcial,
})
const extra = (dia: string, valor: number): Entrada => ({ recarga: null, nome: 'Extra', valor, dia })
const semanasDe = (...meses: string[]) => meses.flatMap((m) => semanasDoCiclo(m, SEXTA))
const INICIO_2027 = ['2027-01', '2027-02', '2027-03', '2027-04', '2027-05']

/** Orçamentos simulados a partir de janeiro/2027, com o plano montado como no servidor. */
function simular(mensais: RecargaMensal[], extras: Entrada[] = [], saldo = 0) {
  const semanas = semanasDe(...INICIO_2027)
  const entradas = [...mensais.flatMap((r) => ocorrencias(r, '2027-01-01', semanas.at(-1)!.fim)), ...extras]
  const plano = planoDasSemanas(semanas, entradas, '2026-12-31')
  return { plano, budgets: simularSemanas(saldo, plano) }
}

describe('dias da recarga', () => {
  it('em mês mais curto cai no último dia', () => {
    assert.equal(diaNoMes('2027-02', 31), '2027-02-28')
    assert.equal(diaNoMes('2028-02', 31), '2028-02-29')
    assert.equal(diaNoMes('2027-01', 31), '2027-01-31')
    assert.equal(diaNoMes('2027-01', 1), '2027-01-01')
  })
  it('só cai entre `desde` e `ate`, e atravessa o ano', () => {
    const r = mensal(1, 23, 800_00, { desde: '2026-11-24', ate: '2027-01-23' })
    assert.deepEqual(
      ocorrencias(r, '2026-01-01', '2027-12-31').map((e) => e.dia),
      ['2026-12-23', '2027-01-23'],
    )
    assert.equal(ocorrencias(r, '2026-01-01', '2027-02-28', true).length, 3)
  })
  it('próxima: depois de hoje, ou depois do começo dela', () => {
    assert.equal(proximaRecarga(mensal(1, 23, 1), '2026-12-23'), '2027-01-23')
    assert.equal(proximaRecarga(mensal(1, 23, 1), '2026-12-22'), '2026-12-23')
    assert.equal(proximaRecarga(mensal(1, 31, 1), '2027-01-31'), '2027-02-28')
    assert.equal(proximaRecarga(mensal(1, 5, 1, { desde: '2027-01-01' }), '2026-12-02'), '2027-01-05')
  })
})

describe('semana e horizonte', () => {
  const semanas = semanasDe('2027-01', '2027-02', '2027-03')
  it('a recarga conta na primeira ida no dia dela ou depois', () => {
    const plano = planoDasSemanas(semanas, ocorrencias(mensal(1, 23, 1), '2027-01-01', '2027-01-31'), '2027-01-01')
    assert.equal(plano.find((s) => s.entradas.length)!.ida, '2027-01-29') // 23/1 é sábado, depois da ida de 22
  })
  it('a extra já caída conta na semana em que caiu; a futura, só na ida seguinte', () => {
    const naSemana = (hoje: string) => planoDasSemanas(semanas, [extra('2027-01-24', 1)], hoje).find((s) => s.entradas.length)!.ida
    assert.equal(naSemana('2027-01-24'), '2027-01-22') // domingo, na janela da ida de 22
    assert.equal(naSemana('2027-01-20'), '2027-01-29')
  })
  it('vai até a véspera da última próxima recarga; sem mensal, até o fim do mês', () => {
    const h = (es: Entrada[]) => {
      const p = planoDasSemanas(semanas, es, '2027-01-01')
      return semanasNoHorizonte(p[0]!.ida, p.slice(1))
    }
    const jan = semanasDe('2027-01').length
    assert.equal(h([]), jan - 1)
    assert.equal(h(ocorrencias(mensal(1, 1, 1), '2027-01-01', '2027-03-31')), jan - 1)
    assert.equal(h([extra('2027-02-20', 1)]), jan - 1)
  })
})

// O coração da regra: `orcamentoDaSemana` em shared/utils/recargas.ts.
describe('orcamentoDaSemana', () => {
  it('sem entradas, divide o saldo pelas semanas', () => {
    assert.equal(orcamentoDaSemana(1_200_00, [0, 0, 0]), 300_00)
    assert.equal(orcamentoDaSemana(200_00, []), 200_00)
  })
  it('não conta com o dinheiro que ainda não caiu', () => {
    assert.equal(orcamentoDaSemana(800_00, [0, 0, 0, 800_00]), 200_00)
  })
  it('guarda para depois quando a próxima recarga é menor', () => {
    // (1.000 + 200) / 4, e não 1.000 na semana antes da recarga
    assert.equal(orcamentoDaSemana(1_000_00, [200_00, 0, 0]), 300_00)
  })
  it('com várias entradas, vale o trecho mais apertado', () => {
    // 600/2 = 300; (600 + 100)/4 = 175; (600 + 100 + 900)/6 = 266
    assert.equal(orcamentoDaSemana(600_00, [0, 100_00, 0, 900_00, 0]), 175_00)
  })
  it('saldo negativo se divide pelas semanas', () => {
    assert.equal(orcamentoDaSemana(-100_00, [0]), -50_00)
  })
})

describe('simularSemanas', () => {
  const duas = [mensal(1, 1, 800_00), mensal(2, 23, 800_00)]

  it('dias 1 e 23: menores enquanto a segunda não cai, depois iguais', () => {
    const { budgets } = simular(duas)
    assert.deepEqual(budgets.slice(0, 13).map(Math.round), [...Array(4).fill(200_00), ...Array(9).fill(400_00)])
  })
  it('extra de R$ 1.000 em 29/1: 4 semanas de 650 e volta a 400', () => {
    const { budgets } = simular(duas, [extra('2027-01-29', 1_000_00)])
    assert.deepEqual(budgets.slice(3, 11).map(Math.round), [200_00, 650_00, 650_00, 650_00, 650_00, 400_00, 400_00, 400_00])
  })
  it('extra futura não aumenta as semanas antes dela', () => {
    const { budgets } = simular(duas, [extra('2027-01-20', 1_000_00)])
    assert.deepEqual(budgets.slice(0, 3).map(Math.round), [200_00, 200_00, 200_00])
  })
  it('uma recarga no dia 1: a recarga dividida pelas semanas do mês, como antes', () => {
    const { budgets, plano } = simular([mensal(1, 1, 1_600_00)])
    for (const mes of INICIO_2027.slice(0, 4)) {
      const doMes = budgets.filter((_, i) => plano[i]!.ida.startsWith(mes))
      for (const b of doMes) assert.equal(Math.round(b), Math.round(1_600_00 / doMes.length))
    }
  })
  it('nunca gasta mais do que já caiu', () => {
    for (const [d1, v1, d2, v2] of [[1, 300, 23, 1300], [1, 1300, 23, 300], [5, 700, 31, 650], [15, 10, 16, 2000]] as const) {
      const { plano, budgets } = simular([mensal(1, d1, v1 * 100), mensal(2, d2, v2 * 100)], [extra('2027-02-10', 500_00)])
      let saldo = 0
      plano.slice(0, 18).forEach((s, i) => {
        saldo += somarEntradas(s.entradas) - budgets[i]!
        assert.ok(saldo > -1 && budgets[i]! >= 0, `${s.ida}: ${saldo}`)
      })
    }
  })
})

describe('Lista, Mercado e Gastos com recargas', () => {
  const mensais = [mensal(1, 1, 800_00), mensal(2, 23, 800_00)]
  const jan = semanasDe('2027-01')
  const depois = semanasDe('2027-02', '2027-03', '2027-04')
  const entradas = mensais.flatMap((r) => ocorrencias(r, '2027-01-01', '2027-04-30'))

  it('estouro na semana atual reduz só até a recarga que o cobre', () => {
    // 8/1: gastou 200 na primeira semana e 350 nesta (orçamento 200)
    const gastos = new Map([
      [jan[0]!.segunda, 200_00],
      [jan[1]!.segunda, 350_00],
    ])
    const e = evolucaoSemanas(jan, gastos, 250_00, '2027-01-08', { depois, mensais, entradas })
    assert.deepEqual(e.map((s) => s.budget), [200_00, 200_00, 125_00, 125_00, 400_00])
    assert.deepEqual(e.map((s) => s.repassado), [undefined, undefined, 75_00, 75_00, undefined])
    assert.deepEqual(e[4]!.recargas!.map((r) => r.dia), ['2027-01-23'])

    // O Mercado, com a mesma compra ainda no carrinho, mostra o mesmo.
    const base: BaseBudget = {
      configurado: true,
      saldo: 600_00,
      gastoPeriodo: 0,
      saldoInicioPeriodo: 600_00,
      semana: jan[1]!.segunda,
      inicio: jan[1]!.inicio,
      fim: jan[1]!.fim,
      diaPreferido: jan[1]!.diaPreferido,
      proximas: planoDasSemanas([...jan, ...depois], entradas, '2027-01-08').slice(2),
    }
    const p = projetarBudget(base, 350_00)
    assert.deepEqual([p.budget, p.semanalNormal, p.proximasSemanas, p.semanasDepois], [200_00, 200_00, 125_00, 2])
  })

  it('semana passada não muda com recarga cadastrada depois dela', () => {
    const nov = semanasDe('2026-11')
    const sem = evolucaoSemanas(nov, new Map(), 1_200_00, '2026-12-24')
    const novas = mensais.map((r) => ({ ...r, desde: '2026-12-24' }))
    const com = evolucaoSemanas(nov, new Map(), 1_200_00, '2026-12-24', {
      depois: semanasDe('2026-12', '2027-01', '2027-02'),
      mensais: novas,
      entradas: novas.flatMap((r) => ocorrencias(r, '2026-10-31', '2027-02-28')),
    })
    assert.deepEqual(com, sem)
  })

  it('editar a recarga não muda a semana passada', () => {
    const dados = (ms: RecargaMensal[]) => ({ depois, mensais: ms, entradas: ms.flatMap((r) => ocorrencias(r, '2027-01-01', '2027-04-30')) })
    const antes = evolucaoSemanas(jan, new Map(), 1_600_00, '2027-02-10', dados(mensais))
    const editada = [mensais[0]!, { ...mensais[1]!, ate: '2027-02-09' }, mensal(3, 23, 2_000_00, { desde: '2027-02-10' })]
    assert.deepEqual(evolucaoSemanas(jan, new Map(), 1_600_00, '2027-02-10', dados(editada)), antes)
  })

  it('recarga que caiu depois da ida conta na semana seguinte', () => {
    // sábado 23/1: o dinheiro já está no saldo (900 = 100 + 800), mas é da ida de 29/1
    const e = evolucaoSemanas(jan, new Map(), 900_00, '2027-01-23', { depois, mensais, entradas })
    assert.equal(e[3]!.situacao, 'atual')
    assert.equal(e[3]!.budget, 100_00)
    assert.equal(e[4]!.budget, 400_00)
  })

  it('saldo menor que a recarga que acabou de cair: orçamento zero, nunca negativo', () => {
    // sábado 23/1 com 500 no saldo: a semana atual e as passadas ficam em 0 e a de 29/1 parte dos 500
    const e = evolucaoSemanas(jan, new Map(), 500_00, '2027-01-23', { depois, mensais, entradas })
    assert.ok(e.every((s) => s.budget! >= 0))
    assert.equal(e[3]!.budget, 0)
    assert.equal(e[4]!.budget, 325_00) // (500 + 800) / 4
  })

  it('a ida atrasada recebe a recarga do dia 1', () => {
    const semanas = semanasDoCiclo('2026-11', SEXTA, true)
    assert.equal(idaDa(semanas[0]!), '2026-11-01')
    const plano = planoDasSemanas(semanas, ocorrencias(mensais[0]!, '2026-11-01', '2026-11-30'), '2026-11-02')
    assert.equal(plano[0]!.entradas.length, 1)
  })
})

describe('os limites das recargas', () => {
  it('conta no próprio dia de `desde` e de `ate`, e não no seguinte', () => {
    const dias = (p: Partial<RecargaMensal>, semFim = false) => ocorrencias(mensal(1, 10, 1, p), '2026-12-01', '2027-02-28', semFim).map((o) => o.dia)
    assert.deepEqual(dias({ desde: '2026-12-10', ate: '2027-01-10' }), ['2026-12-10', '2027-01-10'])
    assert.deepEqual(dias({ desde: '2026-12-11', ate: '2027-01-09' }), [])
    assert.deepEqual(dias({ ate: '2027-01-09' }, true), ['2026-12-10', '2027-01-10', '2027-02-10'])
    assert.deepEqual(dias({ ate: '2027-12-31' }), ['2026-12-10', '2027-01-10', '2027-02-10'])
    assert.deepEqual(ocorrencias(mensal(1, 31, 1), '2027-01-01', '2027-01-30'), [])
  })
  it('a próxima: também a que começa bem depois e a que já foi encerrada', () => {
    assert.equal(proximaRecarga(mensal(1, 5, 1, { desde: '2027-06-01' }), '2026-12-02'), '2027-06-05')
    assert.equal(proximaRecarga(mensal(1, 5, 1, { ate: '2026-12-03' }), '2026-12-02'), '2026-12-05')
  })
  it('a extra entra no dia de São Paulo', () => {
    const x = { id: 3, nome: 'Retroativo', valor: 500_00, em: new Date('2027-01-24T01:00:00Z') }
    assert.deepEqual(entradaDaExtra(x), { recarga: null, nome: 'Retroativo', valor: 500_00, dia: '2027-01-23' })
  })
  it('a extra caída no último dia da semana ainda é dela', () => {
    const semanas = semanasDe('2027-01')
    const plano = planoDasSemanas(semanas, [extra(semanas[1]!.fim, 1)], semanas[1]!.fim)
    assert.deepEqual(plano.map((s) => s.entradas.length), semanas.map((_, i) => Number(i === 1)))
  })
})
