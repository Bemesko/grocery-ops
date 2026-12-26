// Propriedades do orçamento (docs/produto-v1.md, "Orçamento"): valem para qualquer saldo,
// calendário e conjunto de recargas. Falhou? O fast-check mostra o menor caso e a semente;
// o caso vira também um teste de exemplo em tests/*.test.ts.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as fc from 'fast-check'
import { projetarBudget } from '../../shared/utils/budget.ts'
import { semanasDoCiclo, somarDias, ultimoDiaDoMes } from '../../shared/utils/datas.ts'
import { orcamentoDaSemana, simularSemanas, somarEntradas } from '../../shared/utils/recargas.ts'
import { reservaDoMes, restanteDaReserva } from '../../shared/utils/reserva.ts'
import { cenario, diaPreferido, execucoes, mes, montar } from '../apoio/geradores.ts'

const perto = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a), Math.abs(b))

describe('orcamentoDaSemana', () => {
  it('é o maior valor que cabe, em toda semana, no dinheiro que já caiu até ela', async () => {
    await fc.assert(
      fc.property(
        fc.nat(500_000),
        fc.array(fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 300_000 })), { maxLength: 8 }),
        (saldo, entradas) => {
          // O cálculo ingênuo mede todas as semanas, não só as vésperas de entrada.
          const totais = [0, ...entradas].map((_, i) => saldo + entradas.slice(0, i).reduce((t, v) => t + v, 0))
          const ingenuo = Math.min(...totais.map((t, i) => t / (i + 1)))
          assert.ok(perto(orcamentoDaSemana(saldo, entradas), ingenuo))
        },
      ),
      execucoes(500),
    )
  })
})

describe('semanasDoCiclo', () => {
  it('cobre cada dia do mês exatamente uma vez', async () => {
    await fc.assert(
      fc.property(mes, diaPreferido, fc.boolean(), (m, p, atrasada) => {
        const semanas = semanasDoCiclo(m, p, atrasada)
        assert.equal(semanas[0]!.inicio, `${m}-01`)
        assert.equal(semanas.at(-1)!.fim, ultimoDiaDoMes(`${m}-01`))
        semanas.slice(1).forEach((s, i) => assert.equal(s.inicio, somarDias(semanas[i]!.fim, 1)))
      }),
      execucoes(200),
    )
  })
})

describe('plano do mês', () => {
  it('nunca gasta dinheiro que ainda não caiu, e nenhum orçamento é negativo', async () => {
    await fc.assert(
      fc.property(cenario, (c) => {
        const { plano } = montar(c)
        let saldo = c.saldo
        simularSemanas(saldo, plano).forEach((budget, i) => {
          assert.ok(budget >= 0)
          saldo += somarEntradas(plano[i]!.entradas)
          // A reserva das marmitas pode deixar o saldo do mercado negativo; aí o orçamento é 0.
          assert.ok(budget <= Math.max(0, saldo) + 1e-3, `semana ${i}: ${budget} de ${saldo}`)
          saldo -= budget
        })
      }),
      execucoes(200),
    )
  })

  it('a semana atual é a mesma na Lista e em Gastos, em centavos inteiros', async () => {
    await fc.assert(
      fc.property(cenario, (c) => {
        const { base, evolucao } = montar(c)
        const { budget } = projetarBudget(base)
        assert.equal(evolucao.find((s) => s.situacao === 'atual')!.budget, budget)
        assert.ok(evolucao.every((s) => Number.isInteger(s.budget) && s.budget! >= 0))
      }),
      execucoes(200),
    )
  })

  // "Semana a semana (Gastos)": ajustar o saldo depois não muda as semanas que já terminaram.
  it('um ajuste de hoje muda só a semana atual e as futuras', async () => {
    let comPassada = 0
    await fc.assert(
      fc.property(cenario, fc.integer({ min: 0, max: 500_000 }), (c, ajustado) => {
        const antes = montar(c).evolucao
        const passadas = antes.filter((s) => s.situacao === 'passada')
        if (passadas.length) comPassada++
        const visto = c.saldo - restanteDaReserva(reservaDoMes(c.reservas, c.mes), c.pago)
        const vistos = new Map(passadas.map((s) => [s.segunda, visto]))
        const depois = montar({ ...c, saldo: ajustado }, vistos).evolucao
        assert.deepEqual(depois.filter((s) => s.situacao === 'passada'), passadas)
        const semVistos = montar({ ...c, saldo: ajustado }).evolucao
        assert.deepEqual(depois.slice(passadas.length), semVistos.slice(passadas.length))
      }),
      execucoes(200),
    )
    assert.ok(comPassada > 0)
  })
})
