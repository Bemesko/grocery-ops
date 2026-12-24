import type { Recargas } from '../../shared/types/api'
import type { RecargaAvulsa, RecargaMensal } from '../../shared/utils/recargas'
import type { Sql } from './db'

/** Todas as recargas, inclusive as mensais encerradas (o passado conta com elas). */
export async function lerRecargas(sql: Sql) {
  const mensais = await sql<RecargaMensal[]>`
    select id, nome, valor_centavos as valor, dia, desde, ate from recarga order by dia, id
  `
  const extras = await sql<RecargaAvulsa[]>`
    select id, nome, valor_centavos as valor, em from recarga_extra order by em desc, id desc
  `
  return { mensais: [...mensais], extras: [...extras] }
}

/**
 * Soma das recargas que entraram no saldo depois do ajuste, até o dia `ate`. A mensal cai no
 * início do dia: um ajuste feito no próprio dia, ou com a data dele, já conta com ela.
 */
export async function recarregadoDepois(sql: Sql, ajuste: Date, ate: string): Promise<number> {
  const { mensais, extras } = await lerRecargas(sql)
  const caidas = mensais
    .flatMap((r) => ocorrencias(r, hojeSP(ajuste), ate))
    .filter((e) => inicioDoDiaSP(e.dia) > ajuste)
  const avulsas = extras.filter((x) => x.em > ajuste && hojeSP(x.em) <= ate)
  return [...caidas, ...avulsas].reduce((t, e) => t + e.valor, 0)
}

/** O que Ajustes mostra: as mensais em vigor e as extras. */
export async function respostaRecargas(sql: Sql, hoje = hojeSP()): Promise<Recargas> {
  const { mensais, extras } = await lerRecargas(sql)
  const [ajuste] = await sql`select em from saldo_ajuste order by em desc, id desc limit 1`
  const situacao = (x: RecargaAvulsa) => {
    if (hojeSP(x.em) > hoje) return 'futura'
    if (!ajuste) return 'sem_saldo'
    return x.em > (ajuste.em as Date) ? 'somada' : 'incluida'
  }
  return {
    recargas: mensais
      .filter((r) => r.ate === null)
      .map((r) => ({ id: r.id, nome: r.nome, valor: r.valor, dia: r.dia, proxima: proximaRecarga(r, hoje) })),
    extras: extras.map((x) => ({ id: x.id, nome: x.nome, valor: x.valor, dia: hojeSP(x.em), situacao: situacao(x) })),
  }
}

/** Valor de uma recarga em centavos, até R$ 100.000. */
export function valorRecarga(valor: unknown, obrigatorio = false): number | null {
  const v = inteiro(valor, 'valor', { obrigatorio, min: 1 })
  if (v !== null && v > 10_000_000) erro(400, 'valor alto demais')
  return v
}

export function diaRecarga(valor: unknown, obrigatorio = false): number | null {
  const d = inteiro(valor, 'dia', { obrigatorio, min: 1 })
  if (d !== null && d > 31) erro(400, 'dia vai de 1 a 31')
  return d
}
