// Reserva mensal do VR para as marmitas (docs/produto-v1.md, "Orçamento"): a parte do saldo que
// não é do mercado. Roda no servidor e nos testes.
import { somarMeses } from './periodos.ts'
import type { Entrada } from './recargas.ts'

/** Valor reservado por mês a partir de `mes` (AAAA-MM), até a próxima mudança. 0 = sem reserva. */
export interface ReservaMensal {
  mes: string
  valor: number
}

/** Reserva em vigor num mês: a última definida até ele. */
export function reservaDoMes(reservas: ReservaMensal[], mes: string): number {
  let atual: ReservaMensal | null = null
  for (const r of reservas) if (r.mes <= mes && (!atual || r.mes > atual.mes)) atual = r
  return atual?.valor ?? 0
}

/**
 * O que ainda está guardado no mês. Conta tudo o que foi pago nele, mesmo antes do último ajuste
 * de saldo: esse dinheiro já saiu do saldo informado, e guardá-lo de novo descontaria duas vezes.
 */
export const restanteDaReserva = (reserva: number, pago: number) => Math.max(0, reserva - pago)

/** A reserva sai no dia 1 de cada mês entre dois dias, inclusive, como uma entrada negativa. */
export function entradasDaReserva(reservas: ReservaMensal[], de: string, ate: string): Entrada[] {
  const lista: Entrada[] = []
  for (let mes = de.slice(0, 7); mes <= ate.slice(0, 7); mes = somarMeses(mes, 1)) {
    const dia = `${mes}-01`
    const valor = reservaDoMes(reservas, mes)
    if (valor && dia >= de && dia <= ate) lista.push({ recarga: null, reserva: true, nome: 'Marmitas', valor: -valor, dia })
  }
  return lista
}

const MESES_RECENTES = 6

/** Média e maior mês, entre os últimos meses completos com pagamento: ajuda a escolher a reserva. */
export function resumoRecente(porMes: { mes: string; total: number }[], mesAtual: string) {
  const de = somarMeses(mesAtual, -MESES_RECENTES)
  const totais = porMes.filter((m) => m.mes >= de && m.mes < mesAtual && m.total > 0).map((m) => m.total)
  if (!totais.length) return null
  return {
    meses: totais.length,
    media: Math.round(totais.reduce((t, v) => t + v, 0) / totais.length),
    maior: Math.max(...totais),
  }
}
