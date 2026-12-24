import type { Marmitas } from '../../shared/types/api'
import type { ReservaMensal } from '../../shared/utils/reserva'
import type { Sql } from './db'

export async function lerReservas(sql: Sql): Promise<ReservaMensal[]> {
  const linhas = await sql<ReservaMensal[]>`
    select to_char(mes, 'YYYY-MM') as mes, valor_centavos as valor from reserva_marmitas order by mes
  `
  return [...linhas]
}

/** Total pago em marmitas num mês (AAAA-MM), antes ou depois do ajuste de saldo. */
export async function marmitasDoMes(sql: Sql, mes: string): Promise<number> {
  const [r] = await sql`
    select coalesce(sum(valor_centavos), 0)::int8 as total from marmita
    where data between ${`${mes}-01`} and ${ultimoDiaDoMes(`${mes}-01`)}
  `
  return r!.total as number
}

/** Marmitas que saem do saldo: pagas depois do ajuste, até o dia `ate`. */
export async function marmitasDepois(sql: Sql, ajuste: Date, ate: string): Promise<number> {
  const [r] = await sql`
    select coalesce(sum(valor_centavos), 0)::int8 as total from marmita where em > ${ajuste} and data <= ${ate}
  `
  return r!.total as number
}

/** A reserva e o que foi pago num mês; null se o mês não tem nem uma nem outro. */
export async function resumoMarmitas(sql: Sql, mes: string) {
  const reserva = reservaDoMes(await lerReservas(sql), mes)
  const total = await marmitasDoMes(sql, mes)
  return reserva || total ? { total, reserva, restante: restanteDaReserva(reserva, total) } : null
}

/** O que Ajustes mostra. */
export async function respostaMarmitas(sql: Sql, hoje = hojeSP()): Promise<Marmitas> {
  const mes = hoje.slice(0, 7)
  const { total, reserva, restante } = (await resumoMarmitas(sql, mes)) ?? { total: 0, reserva: 0, restante: 0 }
  const porMes = await sql<{ mes: string; total: number }[]>`
    select to_char(data, 'YYYY-MM') as mes, sum(valor_centavos)::int8 as total from marmita group by 1
  `
  const pagamentos = await sql<Marmitas['pagamentos']>`
    select id, data, valor_centavos as valor from marmita order by data desc, id desc limit 30
  `
  return { reserva, total, restante, recente: resumoRecente([...porMes], mes), pagamentos: [...pagamentos] }
}

/** Valor em centavos, até R$ 100.000. */
export function valorMarmita(valor: unknown, min: number): number {
  const v = inteiro(valor, 'valor', { obrigatorio: true, min })!
  if (v > 10_000_000) erro(400, 'valor alto demais')
  return v
}
