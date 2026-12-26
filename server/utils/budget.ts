import {
  evolucaoSemanas,
  planoDasSemanas,
  planoDoMes,
  saldoDaSemana,
  type BaseBudget,
  type PlanoRecargas,
  type SemanaEvolucao,
} from '../../shared/utils/budget'
import type { Sql } from './db'

/**
 * Semanas do ciclo, com a semana da ida atrasada quando houve compra (finalizada ou em
 * andamento) entre o dia 1 e o início da primeira janela do mês.
 */
export async function semanasComAtraso(sql: Sql, mes: string) {
  const p = await diaPreferido(sql)
  const cabeca = diasDaIdaAtrasada(mes, p)
  if (!cabeca) return semanasDoCiclo(mes, p)
  const [compra] = await sql`
    select 1 from compra
    where status in ('finalizada', 'em_andamento') and data between ${cabeca.inicio} and ${cabeca.fim}
    limit 1
  `
  return semanasDoCiclo(mes, p, Boolean(compra))
}

async function lerPlano(sql: Sql, mes: string, ultimo = mes): Promise<PlanoRecargas> {
  const { mensais, extras } = await lerRecargas(sql)
  const reservas = await lerReservas(sql)
  return planoDoMes(mes, await diaPreferido(sql), { mensais, extras: extras.map(entradaDaExtra), reservas }, ultimo)
}

/**
 * Saldo e semana de budget de hoje (docs/produto-v1.md, "Orçamento").
 *
 * O ajuste de saldo pode ser feito em qualquer dia: ele só corrige o saldo. O gasto da
 * semana conta todas as compras dela, inclusive as feitas antes do ajuste (que já estão
 * descontadas no saldo informado). Assim o saldo do início da semana é
 * `saldo atual + gasto da semana`, e o ajuste não devolve à semana o que ela já gastou.
 * O que ainda está reservado para as marmitas do mês fica fora do orçamento, mas não do saldo.
 */
export async function baseBudget(sql: Sql, hoje = hojeSP()): Promise<BaseBudget> {
  const mes = hoje.slice(0, 7)
  const semanas = await semanasComAtraso(sql, mes)
  const i = semanas.findIndex((s) => s.inicio <= hoje && hoje <= s.fim)
  const s = semanas[i]!
  const { depois, entradas, reservas } = await lerPlano(sql, mes)
  const plano = planoDasSemanas([...semanas, ...depois], entradas, hoje)
  const semana = {
    semana: s.segunda,
    inicio: s.inicio,
    fim: s.fim,
    diaPreferido: s.diaPreferido,
    proximas: plano.slice(i + 1),
  }
  const [ajuste] = await sql`
    select em, saldo_centavos from saldo_ajuste order by em desc, id desc limit 1
  `
  if (!ajuste) {
    return { configurado: false, saldo: 0, gastoPeriodo: 0, saldoInicioPeriodo: 0, ...semana }
  }
  const [r] = await sql`
    select
      coalesce(sum(t.total) filter (where t.finalizada_em > ${ajuste.em as Date}), 0)::int8 as gasto_desde_ajuste,
      coalesce(sum(t.total) filter (where t.data between ${s.inicio} and ${s.fim}), 0)::int8
        as gasto_periodo
    from (
      select c.data, c.finalizada_em, ct.total
      from compra c join compra_total ct on ct.compra_id = c.id
      where c.status = 'finalizada'
        and (c.finalizada_em > ${ajuste.em as Date} or c.data between ${s.inicio} and ${s.fim})
    ) t
  `
  const recarregado = await recarregadoDepois(sql, ajuste.em as Date, hoje)
  const marmitas = await marmitasDepois(sql, ajuste.em as Date, hoje)
  const saldo = (ajuste.saldoCentavos as number) + recarregado - (r!.gastoDesdeAjuste as number) - marmitas
  const reservado = restanteDaReserva(reservaDoMes(reservas!, mes), await marmitasDoMes(sql, mes))
  const gastoPeriodo = r!.gastoPeriodo as number
  return {
    configurado: true,
    saldo,
    reservado,
    gastoPeriodo,
    saldoInicioPeriodo: saldoDaSemana(saldo - reservado, gastoPeriodo, plano, entradas, i, hoje),
    ...semana,
  }
}

interface Ajuste {
  em: Date
  saldoCentavos: number
}

/** Saldo no fim do que já foi gasto até o dia `fim`, contado de um ajuste. `ate`: último dia das recargas e marmitas. */
async function saldoDesde(sql: Sql, ajuste: Ajuste, fim: string, ate: string): Promise<number> {
  const [r] = await sql<{ total: number }[]>`
    select coalesce(sum(ct.total), 0)::int8 as total
    from compra c join compra_total ct on ct.compra_id = c.id
    where c.status = 'finalizada' and c.finalizada_em > ${ajuste.em} and c.data <= ${fim}
  `
  const recarregado = await recarregadoDepois(sql, ajuste.em, ate)
  return ajuste.saldoCentavos + recarregado - r!.total - (await marmitasDepois(sql, ajuste.em, ate))
}

/**
 * Budget × gasto de cada semana do ciclo `mes` (AAAA-MM). O saldo vem do último ajuste até o
 * fim do mês (nas semanas passadas, até o fim de cada uma), mais as recargas depois dele. Um mês
 * sem ajuste nem recarga mostra só o gasto. `saldo` é o saldo do VR no fim do que já foi
 * gasto no mês (null sem saldo conhecido). A sobra da reserva de um mês encerrado continua
 * guardada nele: ela só vale para o mês seguinte.
 */
export async function semanasDoMes(sql: Sql, mes: string, hoje = hojeSP()) {
  const semanas = await semanasComAtraso(sql, mes)
  const inicio = `${mes}-01`
  const fim = ultimoDiaDoMes(inicio)
  const porDia = await sql`
    select c.data, sum(ct.total)::int8 as total
    from compra c join compra_total ct on ct.compra_id = c.id
    where c.status = 'finalizada' and c.data between ${inicio} and ${fim}
    group by c.data
  `
  const gastoPorSemana = new Map<string, number>()
  for (const d of porDia) {
    const s = semanas.find((x) => x.inicio <= (d.data as string) && (d.data as string) <= x.fim)!
    gastoPorSemana.set(s.segunda, (gastoPorSemana.get(s.segunda) ?? 0) + (d.total as number))
  }
  const plano = await lerPlano(sql, mes)
  const comRecarga =
    plano.mensais.some((r) => r.desde <= fim && (r.ate === null || r.ate >= inicio)) ||
    plano.entradas.some((e) => e.recarga === null && !e.reserva && e.dia <= fim)
  const ajustes = await sql<Ajuste[]>`
    select em, saldo_centavos from saldo_ajuste
    where em < ${inicioDoDiaSP(somarDias(fim, 1))}
    order by em desc, id desc
  `
  // Um ajuste de antes do mês só serve se alguma recarga explica o saldo dele até aqui.
  const validos = comRecarga ? [...ajustes] : ajustes.filter((a) => a.em >= inicioDoDiaSP(inicio))
  const ate = fim < hoje ? fim : hoje
  const saldoFim = validos[0] ? await saldoDesde(sql, validos[0], fim, ate) : null
  const reservado = restanteDaReserva(reservaDoMes(plano.reservas!, mes), await marmitasDoMes(sql, mes))
  const livre = saldoFim === null ? null : saldoFim - reservado
  // Cada semana passada parte do último ajuste feito até o fim dela; as de antes do primeiro
  // ajuste, dele. O dinheiro informado depois não entra em semana que não o tinha.
  const saldosVistos = new Map<string, number>()
  for (const s of semanas) {
    if (s.fim >= hoje) continue
    const visto = validos.find((a) => a.em < inicioDoDiaSP(somarDias(s.fim, 1))) ?? validos.at(-1)
    if (visto) saldosVistos.set(s.segunda, (await saldoDesde(sql, visto, fim, ate)) - reservado)
  }
  return { semanas: evolucaoSemanas(semanas, gastoPorSemana, livre, hoje, plano, saldosVistos), saldo: saldoFim }
}

/**
 * Semanas de um mês futuro (#67), simuladas do saldo de hoje até ele: cada semana gasta o
 * orçamento dela e as recargas caem nos seus dias. `saldo` é a soma das recargas do mês. Sem
 * recarga mensal, só as semanas, sem orçamento.
 */
export async function semanasProjetadas(sql: Sql, mes: string, hoje = hojeSP()) {
  const semanas = semanasDoCiclo(mes, await diaPreferido(sql))
  const mesAtual = hoje.slice(0, 7)
  const { depois, mensais, entradas } = await lerPlano(sql, mesAtual, mes)
  const futura = (s: (typeof semanas)[number], budget: number | null): SemanaEvolucao => ({
    ...s,
    budget,
    gasto: 0,
    situacao: 'futura',
  })
  if (!mensais.some((r) => r.ate === null)) return { semanas: semanas.map((s) => futura(s, null)), saldo: null }

  const base = await baseBudget(sql, hoje)
  const gasto = Math.max(projetarBudget(base).budget, base.gastoPeriodo)
  const todas = [...(await semanasComAtraso(sql, mesAtual)), ...depois]
  const n = todas.findIndex((s) => s.segunda === base.semana) + 1
  const seguintes = todas.slice(n)
  const plano = planoDasSemanas(todas, entradas, hoje).slice(n)
  const budgets = simularSemanas(base.saldoInicioPeriodo - gasto, plano)
  const projetadas = seguintes.flatMap((s, i) => {
    if (s.diaPreferido.slice(0, 7) !== mes) return []
    const recargas = plano[i]!.entradas.filter((e) => !e.reserva)
    return [{ ...futura(s, Math.round(budgets[i]!)), ...(recargas.length ? { recargas } : {}) }]
  })
  const saldo = entradas.filter((e) => !e.reserva && e.dia.slice(0, 7) === mes).reduce((t, e) => t + e.valor, 0)
  return { semanas: projetadas, saldo }
}
