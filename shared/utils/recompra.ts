// Sugestão de itens pelo padrão de recompra (#19, docs/produto-v1.md, "Lista (anotar)").
// Funções puras: o servidor busca o histórico e passa `hoje` e `proximaIda`; aqui só há conta.
// Nada de Date cru: os dias são AAAA-MM-DD de calendário de São Paulo (shared/utils/datas.ts).
import { diaDaSemana, diasEntre, somarDias } from './datas.ts'
import type { Unidade } from '../types/api.ts'
import { baseDe, conteudoBase, type Embalagem } from './embalagem.ts'

/** Compras (em dias distintos) necessárias para conhecer o ritmo do item. */
export const MIN_COMPRAS = 3
/** Sugere quando o item chega a esta fração da duração prevista. */
export const LIMIAR = 0.8
/** Passadas tantas durações sem comprar, o item provavelmente saiu da rotina. */
export const EXPIRA_EM_DURACOES = 3
/** Adiar esconde a sugestão por pelo menos estes dias. */
export const ADIAR_MIN_DIAS = 7
/** No máximo de chips mostrados. */
export const MAX_SUGESTOES = 8

export interface CompraDoItem {
  /** Dia da compra (`compra.data`). */
  dia: string
  /** Quantidade comprada (em conteúdo, quando conhecido: ver `quantidadesComparaveis`). */
  quantidade: number
}

export interface EntradaRecompra {
  compras: CompraDoItem[]
  /** Dias entre o item entrar na lista e ser comprado, um por vez que veio da lista. */
  antecedencias: number[]
  hoje: string
}

export interface Previsao {
  ultimaCompra: string
  diasDesde: number
  /** Dias que a última compra costuma durar, pelo consumo por dia mediano. */
  duracaoDias: number
  /** Antecedência típica (0 sem amostras suficientes). */
  antecedenciaDias: number
  /** Duração menos a antecedência: quando o item costuma ser anotado depois de comprado. */
  duracaoEfetivaDias: number
  /** Dias de compra considerados. */
  compras: number
}

export function mediana(valores: number[]): number {
  const v = [...valores].sort((a, b) => a - b)
  const meio = v.length >> 1
  return v.length % 2 ? v[meio]! : (v[meio - 1]! + v[meio]!) / 2
}

/**
 * Quantidades na mesma régua. Quando toda linha tem embalagem e todas na mesma base (kg, L ou
 * un), vale o conteúdo (2 × 800 g = 1,6 kg); senão, a quantidade comprada.
 */
export function quantidadesComparaveis(linhas: { quantidade: number; embalagem: Embalagem | null }[]): number[] {
  const base = linhas[0]?.embalagem ? baseDe(linhas[0].embalagem.unidade) : null
  const todas = base !== null && linhas.every((l) => l.embalagem && baseDe(l.embalagem.unidade) === base)
  return linhas.map((l) => (todas ? l.quantidade * conteudoBase(l.embalagem!) : l.quantidade))
}

/** Uma linha de compra do item, como está no banco. */
export interface LinhaDoHistorico {
  dia: string
  unidade: Unidade
  quantidade: number
  embalagem: Embalagem | null
}

/**
 * O histórico pronto para `preverRecompra`, sem comparar unidades com kg (#134). Valem as compras desde a
 * última troca de unidade. Se são poucas para conhecer o ritmo (ou se o item alterna entre as duas), valem
 * todas, mas só pelos intervalos: a quantidade não diz nada.
 */
export function comprasComparaveis(linhas: LinhaDoHistorico[]): CompraDoItem[] {
  const dias = [...new Set(linhas.map((l) => l.dia))].sort()
  const unidadesDo = (dia: string) => new Set(linhas.filter((l) => l.dia === dia).map((l) => l.unidade))
  const recente = unidadesDo(dias.at(-1) ?? '')
  const troca = dias.findLastIndex((d) => new Set([...unidadesDo(d), ...recente]).size > 1)
  const seguidos = dias.slice(troca + 1)
  if (troca >= 0 && seguidos.length < MIN_COMPRAS) return dias.map((dia) => ({ dia, quantidade: 1 }))
  const valem = linhas.filter((l) => l.dia >= seguidos[0]!)
  const quantidades = quantidadesComparaveis(valem)
  return valem.map((l, i) => ({ dia: l.dia, quantidade: quantidades[i]! }))
}

/**
 * Prevê quanto dura a última compra do item. `null` sem histórico suficiente: menos de
 * `MIN_COMPRAS` dias de compra, ou nenhuma quantidade válida.
 *
 * Consumo de cada ciclo = quantidade comprada ÷ dias até a compra seguinte; a mediana dos ciclos
 * dá a duração da última compra (comprar o dobro dura o dobro). A antecedência (mediana dos dias
 * entre anotar e comprar, com 2 amostras ou mais) adianta a sugestão: o item costuma ser anotado
 * antes da compra, então a duração efetiva é menor, nunca menos que metade.
 */
export function preverRecompra({ compras, antecedencias, hoje }: EntradaRecompra): Previsao | null {
  const porDia = new Map<string, number>()
  for (const c of compras) {
    if (c.quantidade > 0) porDia.set(c.dia, (porDia.get(c.dia) ?? 0) + c.quantidade)
  }
  const dias = [...porDia.keys()].sort()
  if (dias.length < MIN_COMPRAS) return null

  const consumos: number[] = []
  for (let i = 0; i < dias.length - 1; i++) {
    consumos.push(porDia.get(dias[i]!)! / diasEntre(dias[i]!, dias[i + 1]!))
  }
  const ultimaCompra = dias[dias.length - 1]!
  const duracaoDias = porDia.get(ultimaCompra)! / mediana(consumos)

  const validas = antecedencias.filter((a) => a >= 0)
  const antecedenciaDias = validas.length >= 2 ? Math.min(mediana(validas), duracaoDias / 2) : 0
  return {
    ultimaCompra,
    diasDesde: diasEntre(ultimaCompra, hoje),
    duracaoDias,
    antecedenciaDias,
    duracaoEfetivaDias: duracaoDias - antecedenciaDias,
    compras: dias.length,
  }
}

/**
 * O item entra nas sugestões? Sim quando chega a `LIMIAR` da duração efetiva até a próxima ida
 * ao mercado, e ainda não passou de `EXPIRA_EM_DURACOES` durações desde a última compra.
 */
export function precisaSugerir(p: Previsao, proximaIda: string): boolean {
  const ate = diasEntre(p.ultimaCompra, proximaIda)
  return ate >= LIMIAR * p.duracaoEfetivaDias && p.diasDesde <= EXPIRA_EM_DURACOES * p.duracaoDias
}

/** Quanto o item está "atrasado" para recompra; maior vem primeiro. */
export function urgencia(p: Previsao): number {
  return p.diasDesde / p.duracaoEfetivaDias
}

/** Dia até o qual adiar a sugestão: cerca de uma duração do item, no mínimo `ADIAR_MIN_DIAS`. */
export function adiarAte(hoje: string, duracaoDias: number): string {
  return somarDias(hoje, Math.max(ADIAR_MIN_DIAS, Math.round(duracaoDias)))
}

/** Próxima ida ao mercado: hoje, se for o dia preferencial (0 = segunda … 6 = domingo), senão o próximo. */
export function proximaIda(hoje: string, diaPreferido: number): string {
  return somarDias(hoje, (diaPreferido - diaDaSemana(hoje) + 7) % 7)
}

/**
 * Horizonte das sugestões: `proxima` olha até a próxima ida (o atalho do campo "adicionar");
 * `seguinte` olha até a ida depois dela (Preparar ida, #99), porque o que acaba antes da ida
 * seguinte precisa ir nesta.
 */
export type Horizonte = 'proxima' | 'seguinte'

/** Dia até o qual a sugestão olha, conforme o horizonte. */
export function idaDoHorizonte(hoje: string, diaPreferido: number, horizonte: Horizonte): string {
  const ida = proximaIda(hoje, diaPreferido)
  return horizonte === 'seguinte' ? somarDias(ida, 7) : ida
}
