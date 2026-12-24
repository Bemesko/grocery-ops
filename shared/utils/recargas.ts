// Recargas do VR (docs/produto-v1.md, "Orçamento"): as mensais (dia e valor fixos) e as
// extras (uma vez só, ex.: um retroativo). Aqui estão os dias em que elas caem, a semana em
// que entram e como o dinheiro se divide pelas semanas. Roda no servidor e no front.
import { hojeSP, somarDias, ultimoDiaDoMes } from './datas.ts'
import { somarMeses } from './periodos.ts'

/** Recarga mensal. Editar encerra a linha (`ate`) e abre outra: o passado não muda. */
export interface RecargaMensal {
  id: number
  nome: string
  valor: number
  /** Dia do mês (1–31); em mês mais curto, vale o último dia. */
  dia: number
  /** Primeiro e último dia em que ela vale (AAAA-MM-DD). */
  desde: string
  ate: string | null
}

export interface RecargaAvulsa {
  id: number
  nome: string
  valor: number
  /** Quando ela entra no saldo. */
  em: Date
}

/** Uma recarga que caiu ou vai cair num dia. */
export interface Entrada {
  /** id da recarga mensal; null = extra ou reserva. */
  recarga: number | null
  /** Dinheiro que sai do mercado para as marmitas (shared/utils/reserva.ts): `valor` negativo. */
  reserva?: true
  nome: string
  valor: number
  dia: string
}

export interface SemanaPlano {
  /** Dia em que se conta ir ao mercado: só o dinheiro que caiu até ele serve à semana. */
  ida: string
  entradas: Entrada[]
}

/** Dia da recarga num mês (AAAA-MM). */
export function diaNoMes(mes: string, dia: number): string {
  const ultimo = ultimoDiaDoMes(`${mes}-01`)
  const d = `${mes}-${String(dia).padStart(2, '0')}`
  return d < ultimo ? d : ultimo
}

/** Vezes em que a recarga cai entre dois dias, inclusive. `semFim` ignora o encerramento. */
export function ocorrencias(r: RecargaMensal, de: string, ate: string, semFim = false): Entrada[] {
  const inicio = r.desde > de ? r.desde : de
  const fim = !semFim && r.ate !== null && r.ate < ate ? r.ate : ate
  const lista: Entrada[] = []
  for (let mes = inicio.slice(0, 7); mes <= fim.slice(0, 7); mes = somarMeses(mes, 1)) {
    const dia = diaNoMes(mes, r.dia)
    if (dia >= inicio && dia <= fim) lista.push({ recarga: r.id, nome: r.nome, valor: r.valor, dia })
  }
  return lista
}

/** Próximo dia em que a recarga cai depois de `hoje`. */
export function proximaRecarga(r: RecargaMensal, hoje: string): string {
  return ocorrencias(r, somarDias(hoje, 1), somarDias(r.desde > hoje ? r.desde : hoje, 62), true)[0]!.dia
}

/** Dia da ida: o preferencial ou, na semana da ida atrasada, o começo da semana. */
export function idaDa(s: { inicio: string; diaPreferido: string }): string {
  return s.diaPreferido > s.inicio ? s.diaPreferido : s.inicio
}

/**
 * Posição da semana em que a entrada conta: a primeira cuja ida é no dia dela ou depois. A
 * extra que já caiu conta na semana em que caiu, mesmo depois da ida (o dinheiro está lá).
 * -1 = depois da última semana.
 */
export function semanaDaEntrada(
  semanas: { inicio: string; fim: string; diaPreferido: string }[],
  e: Entrada,
  hoje: string,
): number {
  if (e.recarga === null && !e.reserva && e.dia <= hoje) return semanas.findIndex((s) => e.dia <= s.fim)
  return semanas.findIndex((s) => e.dia <= idaDa(s))
}

export const somarEntradas = (entradas: Entrada[]) => entradas.reduce((t, e) => t + e.valor, 0)

/**
 * Quantas das semanas seguintes dividem o dinheiro com a semana da `ida`: até a véspera da
 * última entre as próximas vezes de cada recarga mensal (cerca de um mês). A extra não conta,
 * porque não se repete. Sem recarga mensal à frente, até o fim do mês.
 */
export function semanasNoHorizonte(ida: string, seguintes: SemanaPlano[]): number {
  const proxima = new Map<number, number>()
  seguintes.forEach((s, i) => {
    for (const e of s.entradas) if (e.recarga !== null && !proxima.has(e.recarga)) proxima.set(e.recarga, i)
  })
  if (proxima.size) return Math.max(...proxima.values())
  const doMes = seguintes.findIndex((s) => s.ida.slice(0, 7) !== ida.slice(0, 7))
  return doMes < 0 ? seguintes.length : doMes
}

/**
 * Orçamento de uma semana (centavos, sem arredondar): o maior valor que dá para repetir em
 * todas as semanas do horizonte sem gastar dinheiro que ainda não caiu.
 *
 * - `saldo`: o que há para gastar no início desta semana;
 * - `entradas`: o que cai em cada semana seguinte do horizonte, na ordem (0 = nada cai).
 *
 * Exemplo: saldo de 800 e [0, 0, 0, 800] → 200. A divisão por 5 daria 320, mas os outros 800
 * só caem na última semana: até a véspera dela há 800 para 4 semanas.
 *
 * Uma entrada negativa (a reserva das marmitas) não precisa de medida própria: ela só diminui
 * os totais seguintes, medidos na próxima véspera ou no fim.
 */
export function orcamentoDaSemana(saldo: number, entradas: number[]): number {
  let menor = Infinity
  let total = saldo
  for (let i = 0; i <= entradas.length; i++) {
    const vespera = i === entradas.length || entradas[i]! > 0
    if (vespera) menor = Math.min(menor, total / (i + 1))
    total += entradas[i] ?? 0
  }
  return menor
}

/**
 * `orcamentoDaSemana` com o horizonte tirado do plano. Só as recargas mensais e a reserva das
 * marmitas, que se repetem, são esperadas: a extra conta a partir da semana dela, sem afrouxar as anteriores (a data pode atrasar).
 * Nunca é negativo: o que falta sai das semanas seguintes.
 */
export function orcamentoNoPlano(saldo: number, ida: string, seguintes: SemanaPlano[]): number {
  const n = semanasNoHorizonte(ida, seguintes)
  const entradas = seguintes.slice(0, n).map((s) => somarEntradas(s.entradas.filter((e) => e.recarga !== null || e.reserva)))
  return Math.max(0, orcamentoDaSemana(saldo, entradas))
}

/**
 * Orçamento de cada semana se todas gastarem exatamente o seu. `saldo`: o que sobra antes da
 * primeira delas, sem as entradas dela.
 */
export function simularSemanas(saldo: number, semanas: SemanaPlano[]): number[] {
  return semanas.map((s, i) => {
    saldo += somarEntradas(s.entradas)
    const budget = orcamentoNoPlano(saldo, s.ida, semanas.slice(i + 1))
    saldo -= budget
    return budget
  })
}

/** Entrada de uma recarga extra, no dia dela em SP. */
export const entradaDaExtra = (x: RecargaAvulsa): Entrada => ({ recarga: null, nome: x.nome, valor: x.valor, dia: hojeSP(x.em) })
