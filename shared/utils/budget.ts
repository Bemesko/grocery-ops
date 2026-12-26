// Regras de budget de docs/produto-v1.md ("Orçamento"). O servidor monta a base (saldo e
// semana); o front projeta o efeito de uma compra a cada item registrado.
import {
  idaDa,
  ocorrencias,
  orcamentoNoPlano,
  semanaDaEntrada,
  semanasNoHorizonte,
  simularSemanas,
  type Entrada,
  type RecargaMensal,
  type SemanaPlano,
} from './recargas.ts'
import { semanasDoCiclo, somarDias, ultimoDiaDoMes, type SemanaBudget } from './datas.ts'
import { somarMeses } from './periodos.ts'
import { entradasDaReserva, reservaDoMes, type ReservaMensal } from './reserva.ts'

export interface BaseBudget {
  configurado: boolean
  /** Saldo atual do VR: último ajuste + recargas − compras finalizadas e marmitas depois dele. */
  saldo: number
  /** Parte do saldo ainda guardada para as marmitas do mês (ausente = 0). */
  reservado?: number
  /** Compras finalizadas que contam para a semana atual. */
  gastoPeriodo: number
  /**
   * O que há para a semana atual: saldo − reservado + gastoPeriodo, mais a recarga que cai até a ida e
   * menos a que caiu depois dela (conta na semana seguinte).
   */
  saldoInicioPeriodo: number
  /** Segunda-feira da semana atual (seg–dom). */
  semana: string
  /** Datas de compra que contam para a semana atual (AAAA-MM-DD). */
  inicio: string
  fim: string
  /** Dia preferencial de ir ao mercado para a semana atual. */
  diaPreferido: string
  /** Semanas depois da atual, com as recargas de cada uma. Sem recarga mensal, até o fim do mês. */
  proximas: SemanaPlano[]
}

export interface ProjecaoBudget {
  budget: number
  usado: number
  restante: number
  excedeu: boolean
  /** Budget da próxima semana se a atual gastar exatamente o budget. */
  semanalNormal: number | null
  /** Budget da próxima semana gastando `usado` nesta. */
  proximasSemanas: number | null
  /** Quantas semanas seguidas ficam com `proximasSemanas`. */
  semanasDepois: number
  /** O que sobra para o mercado, sem o que está guardado para as marmitas. */
  saldoApos: number
  faltaSaldo: boolean
  /** Quanto da compra sai do dinheiro das marmitas (0 = nada, ou falta até no saldo todo). */
  usaReserva: number
  /** Última semana do mês, sem recarga mensal cadastrada. */
  ultimoPeriodo: boolean
}

/** `compra`: total da compra em andamento (ainda fora de gastoPeriodo). */
export function projetarBudget(b: BaseBudget, compra = 0): ProjecaoBudget {
  const { proximas, reservado = 0 } = b
  const budget = Math.round(orcamentoNoPlano(b.saldoInicioPeriodo, idaDa(b), proximas))
  const usado = b.gastoPeriodo + compra
  const depois = simularSemanas(b.saldoInicioPeriodo - usado, proximas).map(Math.round)
  const normal = simularSemanas(b.saldoInicioPeriodo - budget, proximas).map(Math.round)
  // Semanas seguidas no mesmo valor (a menos do centavo do arredondamento), no horizonte da próxima.
  const iguais = proximas.length ? depois.slice(0, 1 + semanasNoHorizonte(proximas[0]!.ida, proximas.slice(1))) : []
  const outra = iguais.findIndex((v) => Math.abs(v - iguais[0]!) > 1)
  return {
    budget,
    usado,
    restante: budget - usado,
    excedeu: usado > budget,
    semanalNormal: normal[0] ?? null,
    proximasSemanas: depois[0] ?? null,
    semanasDepois: outra < 0 ? iguais.length : outra,
    saldoApos: b.saldo - reservado - compra,
    faltaSaldo: compra > b.saldo,
    usaReserva: compra > b.saldo ? 0 : Math.max(0, Math.min(compra, compra - (b.saldo - reservado))),
    ultimoPeriodo: !proximas.length,
  }
}

export interface SemanaEvolucao {
  segunda: string
  inicio: string
  fim: string
  diaPreferido: string
  /** Semana da ida atrasada do mês anterior (compra entre o dia 1 e a primeira janela). */
  atrasada?: boolean
  /** Budget da semana pelo saldo e pelas recargas; null sem saldo conhecido no mês. */
  budget: number | null
  gasto: number
  situacao: 'passada' | 'atual' | 'futura'
  /** Só em semana futura: quanto ela perdeu porque a semana atual passou do orçamento. */
  repassado?: number
  /** Recargas que entram nesta semana. */
  recargas?: Entrada[]
}

/** O que vem depois do mês e as recargas, para dividir o dinheiro além do fim do mês. */
export interface PlanoRecargas {
  /** Semanas dos meses seguintes. */
  depois: SemanaBudget[]
  mensais: RecargaMensal[]
  /** Recargas (mensais e extras) e reservas das semanas do mês e de `depois`. */
  entradas: Entrada[]
  reservas?: ReservaMensal[]
}

// Meses depois do mostrado que entram no plano: a última semana dele divide o dinheiro até
// quase o fim do mês seguinte, e uma recarga do fim desse mês pode contar no outro.
const MESES_DE_PLANO = 3

/**
 * Recargas e semanas seguintes do mês (AAAA-MM), até `ultimo` mais a folga do plano. `p`: dia
 * preferencial de ir ao mercado.
 */
export function planoDoMes(
  mes: string,
  p: number,
  { mensais, extras, reservas = [] }: { mensais: RecargaMensal[]; extras: Entrada[]; reservas?: ReservaMensal[] },
  ultimo = mes,
): PlanoRecargas {
  // Depois da última ida do mês anterior: a recarga entre ela e o dia 1 conta neste mês.
  const de = somarDias(semanasDoCiclo(somarMeses(mes, -1), p).at(-1)!.diaPreferido, 1)
  const depois: SemanaBudget[] = []
  if (mensais.some((r) => r.ate === null || r.ate >= de)) {
    const fim = somarMeses(ultimo, MESES_DE_PLANO)
    for (let m = somarMeses(mes, 1); m <= fim; m = somarMeses(m, 1)) depois.push(...semanasDoCiclo(m, p))
  }
  const ate = depois.at(-1)?.fim ?? ultimoDiaDoMes(`${mes}-01`)
  // As extras contam na semana em que caem; as do mês anterior já ficaram nele.
  const doMes = extras.filter((e) => e.dia >= `${mes}-01` && e.dia <= ate)
  const entradas = [
    ...mensais.flatMap((r) => ocorrencias(r, de, ate)),
    ...doMes,
    ...entradasDaReserva(reservas, `${mes}-01`, ate),
  ].sort((a, b) => a.dia.localeCompare(b.dia))
  return { depois, mensais, entradas, reservas }
}

/** Plano das semanas, com as entradas na semana em que contam. */
export function planoDasSemanas(semanas: SemanaBudget[], entradas: Entrada[], hoje: string): SemanaPlano[] {
  const plano: SemanaPlano[] = semanas.map((s) => ({ ida: idaDa(s), entradas: [] }))
  for (const e of entradas) plano[semanaDaEntrada(semanas, e, hoje)]?.entradas.push(e)
  return plano
}

/**
 * O que havia para gastar no início da semana `i`. `saldo` é o livre para o mercado (sem o que
 * está reservado) e já tem as recargas caídas até `ate`: saem as que contam em semanas depois de `i` e entram as que ainda vão cair até ela.
 */
export function saldoDaSemana(saldo: number, gastoDali: number, plano: SemanaPlano[], entradas: Entrada[], i: number, ate: string) {
  const ateAqui = new Set(plano.slice(0, i + 1).flatMap((s) => s.entradas))
  let total = saldo + gastoDali
  for (const e of entradas) {
    if (e.dia <= ate && !ateAqui.has(e)) total -= e.valor
    if (e.dia > ate && ateAqui.has(e)) total += e.valor
  }
  return total
}

/**
 * Budget × gasto de cada semana de um mês. O saldo no início de cada semana é reconstruído
 * de trás para frente: `saldoFim` (saldo depois de todas as compras do mês até agora) mais o
 * que foi gasto da semana em diante, menos as recargas que contam depois dela. Assim a semana
 * atual bate com o cabeçalho da lista. Uma semana passada só conhece as recargas mensais
 * cadastradas até ela, e espera para os meses seguintes a reserva que valia no mês dela.
 *
 * `saldosVistos`: por semana passada (segunda-feira), o `saldoFim` contado do ajuste que valia
 * nela. Sem isso, o dinheiro de um ajuste posterior apareceria em semanas que não o tinham.
 */
export function evolucaoSemanas(
  semanas: SemanaBudget[],
  gastoPorSemana: Map<string, number>,
  saldoFim: number | null,
  hoje: string,
  { depois, mensais, entradas, reservas = [] }: PlanoRecargas = { depois: [], mensais: [], entradas: [] },
  saldosVistos: Map<string, number> = new Map(),
): SemanaEvolucao[] {
  const situacao = (s: { inicio: string; fim: string }) =>
    s.fim < hoje ? 'passada' : s.inicio > hoje ? 'futura' : 'atual'
  const todas = [...semanas, ...depois]
  const plano = planoDasSemanas(todas, entradas, hoje)
  const fimMes = semanas.at(-1)!.fim
  const ate = fimMes < hoje ? fimMes : hoje

  /** Semanas depois de `i` como elas eram vistas na semana passada `i`. */
  const vistasDe = (i: number): SemanaPlano[] => {
    const s = semanas[i]!
    const conhecidas = mensais
      .filter((r) => r.desde <= s.fim && (r.ate === null || r.ate >= s.fim))
      .flatMap((r) => ocorrencias(r, somarDias(idaDa(s), 1), todas.at(-1)!.fim, true))
    const mes = s.fim.slice(0, 7)
    const reserva = [{ mes, valor: reservaDoMes(reservas, mes) }]
    const esperadas = entradasDaReserva(reserva, somarDias(idaDa(s), 1), todas.at(-1)!.fim)
    return planoDasSemanas(todas, [...conhecidas, ...esperadas], hoje).slice(i + 1)
  }

  let gastoDali = 0
  const resultado: SemanaEvolucao[] = []
  for (let i = semanas.length - 1; i >= 0; i--) {
    const s = semanas[i]!
    const gasto = gastoPorSemana.get(s.segunda) ?? 0
    gastoDali += gasto
    let budget: number | null = null
    if (saldoFim !== null) {
      const passada = situacao(s) === 'passada'
      const seguintes = passada ? vistasDe(i) : plano.slice(i + 1)
      const visto = passada ? (saldosVistos.get(s.segunda) ?? saldoFim) : saldoFim
      const saldo = saldoDaSemana(visto, gastoDali, plano, entradas, i, ate)
      budget = Math.round(orcamentoNoPlano(saldo, idaDa(s), seguintes))
    }
    const recargas = plano[i]!.entradas.filter((e) => !e.reserva)
    resultado.unshift({ ...s, budget, gasto, situacao: situacao(s), ...(recargas.length ? { recargas } : {}) })
  }
  // A semana atual guarda o orçamento inteiro dela (#64): uma compra pequena antes da ida
  // principal não pode jogar o saldo todo nas semanas futuras. Se ela passa do orçamento, o
  // excedente já sai das futuras, como no transbordo do Mercado (`projetarBudget`). Elas
  // dividem o que sobra depois de reservar o maior entre orçamento e gasto.
  const atual = resultado.findIndex((s) => s.situacao === 'atual')
  if (saldoFim !== null && atual >= 0) {
    const { budget, gasto } = resultado[atual]!
    const saldo = saldoDaSemana(saldoFim, gasto, plano, entradas, atual, ate)
    const seguintes = plano.slice(atual + 1)
    const semEstouro = simularSemanas(saldo - budget!, seguintes)
    const budgets = simularSemanas(saldo - Math.max(budget!, gasto), seguintes)
    resultado.slice(atual + 1).forEach((s, i) => {
      s.budget = Math.round(budgets[i]!)
      const perdeu = Math.round(semEstouro[i]!) - s.budget
      if (gasto > budget! && perdeu > 0) s.repassado = perdeu
    })
  }
  return resultado
}
