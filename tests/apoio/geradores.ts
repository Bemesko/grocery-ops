// Geradores do fast-check para as regras de dinheiro e de calendário (tests/propriedades).
// Um cenário é um mês com saldo, recargas e gastos quaisquer, montado como no servidor.
import * as fc from 'fast-check'
import { evolucaoSemanas, planoDasSemanas, planoDoMes, saldoDaSemana, type BaseBudget } from '../../shared/utils/budget.ts'
import { semanasDoCiclo, somarDias, ultimoDiaDoMes } from '../../shared/utils/datas.ts'
import type { Entrada, RecargaMensal } from '../../shared/utils/recargas.ts'
import { reservaDoMes, restanteDaReserva, type ReservaMensal } from '../../shared/utils/reserva.ts'

/**
 * Execuções por propriedade. Para procurar mais fundo: FC_NUM_RUNS=5000 make unit. `FC_SEED` fixa os
 * sorteios (o teste de mutação usa, para a nota não oscilar).
 */
export const execucoes = (padrao: number) => ({
  numRuns: Number(process.env.FC_NUM_RUNS) || padrao,
  ...(process.env.FC_SEED ? { seed: Number(process.env.FC_SEED) } : {}),
})

export const centavos = (max = 300_000) => fc.integer({ min: 1, max })
export const diaPreferido = fc.integer({ min: 0, max: 6 })
/** AAAA-MM de 2026 a 2028: inclui virada de ano e fevereiro de 28 e de 29 dias. */
export const mes = fc
  .tuple(fc.integer({ min: 2026, max: 2028 }), fc.integer({ min: 1, max: 12 }))
  .map(([a, m]) => `${a}-${String(m).padStart(2, '0')}`)
/** Dia de um mês, com o primeiro e o último mais frequentes. */
export const diaDo = (m: string) => {
  const ultimo = Number(ultimoDiaDoMes(`${m}-01`).slice(8))
  return fc.oneof(fc.integer({ min: 1, max: ultimo }), fc.constantFrom(1, ultimo)).map((d) => `${m}-${String(d).padStart(2, '0')}`)
}

/** Até 3 recargas mensais, cadastradas antes do mês ou nele. */
const recargasDo = (m: string) =>
  fc
    .array(fc.record({ dia: fc.integer({ min: 1, max: 31 }), valor: centavos(), antes: fc.integer({ min: -25, max: 200 }) }), { maxLength: 3 })
    .map((lista) => lista.map(({ dia, valor, antes }, i): RecargaMensal => ({ id: i + 1, nome: `VR ${i + 1}`, valor, dia, desde: somarDias(`${m}-01`, -antes), ate: null })))

const extrasDo = (m: string) =>
  fc.array(fc.record({ dia: diaDo(m), valor: centavos() }), { maxLength: 2 }).map((lista) => lista.map((x): Entrada => ({ recarga: null, nome: 'Extra', ...x })))

/** Mês em andamento: `saldo` é o de hoje, já depois dos gastos e das marmitas pagas. */
export const cenario = fc.tuple(mes, diaPreferido).chain(([m, p]) =>
  fc.record({
    mes: fc.constant(m),
    p: fc.constant(p),
    hoje: diaDo(m),
    idaAtrasada: fc.boolean(),
    saldo: fc.integer({ min: 0, max: 500_000 }),
    mensais: recargasDo(m),
    extras: extrasDo(m),
    /** Reserva das marmitas: nenhuma, ou uma em vigor desde antes ou a partir deste mês. */
    reservas: fc.oneof(
      fc.constant<ReservaMensal[]>([]),
      fc.record({ mes: fc.constantFrom('2025-12', m), valor: centavos(200_000) }).map((r) => [r]),
    ),
    /** Já pago em marmitas neste mês. */
    pago: fc.oneof(fc.constant(0), centavos(250_000)),
    /** Gasto da 1ª, 2ª… semana do mês; só contam as que já começaram. */
    gastos: fc.array(fc.integer({ min: 0, max: 100_000 }), { maxLength: 6 }),
  }),
)
export type Cenario = typeof cenario extends fc.Arbitrary<infer T> ? T : never

/** O que a API monta para o cenário: a base do cabeçalho da Lista e as semanas de Gastos. */
export function montar(c: Cenario, saldosVistos?: Map<string, number>) {
  const semanas = semanasDoCiclo(c.mes, c.p, c.idaAtrasada)
  const plano = planoDoMes(c.mes, c.p, c)
  const gastos = new Map(semanas.flatMap((s, i) => (s.inicio <= c.hoje ? [[s.segunda, c.gastos[i] ?? 0] as const] : [])))
  const i = semanas.findIndex((s) => s.inicio <= c.hoje && c.hoje <= s.fim)
  const s = semanas[i]!
  const semanasPlano = planoDasSemanas([...semanas, ...plano.depois], plano.entradas, c.hoje)
  const gastoPeriodo = gastos.get(s.segunda)!
  const reservado = restanteDaReserva(reservaDoMes(c.reservas, c.mes), c.pago)
  const livre = c.saldo - reservado
  const base: BaseBudget = {
    configurado: true,
    saldo: c.saldo,
    reservado,
    gastoPeriodo,
    saldoInicioPeriodo: saldoDaSemana(livre, gastoPeriodo, semanasPlano, plano.entradas, i, c.hoje),
    semana: s.segunda,
    inicio: s.inicio,
    fim: s.fim,
    diaPreferido: s.diaPreferido,
    proximas: semanasPlano.slice(i + 1),
  }
  return { base, evolucao: evolucaoSemanas(semanas, gastos, livre, c.hoje, plano, saldosVistos), plano: semanasPlano }
}
