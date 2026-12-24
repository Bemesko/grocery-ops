// Propriedades da reserva das marmitas (docs/produto-v1.md, "Orçamento"). Quase todas comparam
// dois cenários: não é preciso saber o orçamento certo para saber que os dois têm de ser iguais.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as fc from 'fast-check'
import { projetarBudget } from '../../shared/utils/budget.ts'
import { somarMeses } from '../../shared/utils/periodos.ts'
import { reservaDoMes, restanteDaReserva } from '../../shared/utils/reserva.ts'
import { cenario, centavos, execucoes, montar, type Cenario } from '../apoio/geradores.ts'

/** Cenário com reserva neste mês. */
const comReserva = fc
  .tuple(cenario, centavos(200_000))
  .map(([c, valor]): Cenario => ({ ...c, reservas: c.reservas.length ? c.reservas : [{ mes: c.mes, valor }] }))
const restante = (c: Cenario) => restanteDaReserva(reservaDoMes(c.reservas, c.mes), c.pago)
const pagar = (c: Cenario, valor: number): Cenario => ({ ...c, saldo: c.saldo - valor, pago: c.pago + valor })
/** Tudo o que as telas mostram do orçamento. */
const orcamentos = (c: Cenario) => {
  const { base, evolucao } = montar(c)
  const { budget, usado, semanalNormal, proximasSemanas, semanasDepois, saldoApos } = projetarBudget(base)
  return { evolucao, budget, usado, semanalNormal, proximasSemanas, semanasDepois, saldoApos }
}

describe('reserva das marmitas', () => {
  it('reserva zero é o mesmo que não ter reserva', async () => {
    await fc.assert(
      fc.property(cenario, (c) => {
        assert.deepEqual(orcamentos({ ...c, reservas: [{ mes: c.mes, valor: 0 }] }), orcamentos({ ...c, reservas: [] }))
      }),
      execucoes(200),
    )
  })

  it('pagar dentro da reserva não muda o orçamento de nenhuma semana', async () => {
    await fc.assert(
      fc.property(comReserva, fc.double({ min: 0, max: 1, noNaN: true }), (c, fracao) => {
        const valor = Math.floor(restante(c) * fracao)
        assert.deepEqual(orcamentos(pagar(c, valor)), orcamentos(c))
      }),
      execucoes(300),
    )
  })

  it('passar x da reserva é o mesmo que ter x a menos de saldo', async () => {
    await fc.assert(
      fc.property(comReserva, centavos(100_000), (c, x) => {
        assert.deepEqual(orcamentos(pagar(c, restante(c) + x)), orcamentos({ ...c, saldo: c.saldo - x }))
      }),
      execucoes(300),
    )
  })

  it('reservar mais nunca aumenta o orçamento da semana atual', async () => {
    // Não vale para as futuras: gastar menos agora pode aumentar uma delas.
    await fc.assert(
      fc.property(comReserva, centavos(100_000), (c, x) => {
        const maior = { ...c, reservas: c.reservas.map((r) => ({ ...r, valor: r.valor + x })) }
        assert.ok(orcamentos(maior).budget <= orcamentos(c).budget)
      }),
      execucoes(300),
    )
  })

  it('a semana atual já conta com a reserva dos meses seguintes', async () => {
    // Desligar a reserva a partir do mês que vem libera dinheiro: nunca reduz o orçamento de
    // agora, e com o horizonte passando do dia 1 (e saldo para dividir) aumenta.
    let aumentou = 0
    await fc.assert(
      fc.property(comReserva, (c) => {
        const semDepois = { ...c, reservas: [...c.reservas, { mes: somarMeses(c.mes, 1), valor: 0 }] }
        const [com, sem] = [orcamentos(c).budget, orcamentos(semDepois).budget]
        assert.ok(com <= sem)
        if (com < sem) aumentou++
      }),
      execucoes(300),
    )
    assert.ok(aumentou > 0, 'nenhum cenário chegou a depender da reserva do mês seguinte')
  })

  it('o que está guardado fica entre zero e a reserva', async () => {
    await fc.assert(
      fc.property(fc.nat(500_000), fc.nat(500_000), (reserva, pago) => {
        const r = restanteDaReserva(reserva, pago)
        assert.ok(r >= 0 && r <= reserva)
      }),
      execucoes(200),
    )
  })
})
