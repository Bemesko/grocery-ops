// Usado no front e na API (Nuxt importa shared/utils nos dois lados).
import { diasEntre, hojeSP } from './datas.ts'
import { lerUnidade, numeroDaMedida } from './embalagem.ts'

/** Chave de comparação de nomes: minúsculo, sem acento, espaços colapsados. */
export function normalizarNome(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Nome para exibir: espaços colapsados e primeira letra maiúscula. */
export function limparNome(nome: string): string {
  const s = nome.replace(/\s+/g, ' ').trim()
  return s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1)
}

/** "1.234,56", "4,59", "4.59", "R$ 10" → número. Vírgula presente = decimal brasileiro. */
export function parseNumero(texto: string | number | null | undefined): number | null {
  if (texto === null || texto === undefined) return null
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : null
  let s = texto.replace(/R\$/i, '').replace(/\s/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** Texto em reais → centavos. */
export function parseDinheiro(texto: string | number | null | undefined): number | null {
  const n = parseNumero(texto)
  return n === null ? null : Math.round(n * 100)
}

/**
 * Quantidade de um texto livre ("2", "1,5 kg", "3 pacotes"), na unidade do item (#127). Em item por
 * kg, "300 g" é 0,3. Quando a unidade do texto não combina com a do item ("2 kg" num item por
 * unidade, "2 pacotes" num item por kg), null.
 */
export function quantidadeDoTexto(texto: string | null | undefined, unidadeDoItem: 'un' | 'kg'): number | null {
  const m = /(\d+(?:[.,]\d+)?)\s*(\p{L}*)/u.exec(texto ?? '')
  if (!m) return null
  const unidade = m[2] ? lerUnidade(m[2]) : unidadeDoItem
  // Palavra que não é medida ("pacotes") conta unidades.
  const n = numeroDaMedida(m[1]!, unidade ?? 'un')
  if (!(n > 0)) return null
  if (unidadeDoItem === 'un') return unidade === null || unidade === 'un' ? n : null
  return unidade === 'kg' ? n : unidade === 'g' ? n / 1000 : null
}

const reais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** Texto no lugar de um valor quando o modo "ocultar valores" está ligado (largura fixa). */
export const DINHEIRO_OCULTO = 'R$ •••••'

// Modo "ocultar valores" (o olho no cabeçalho): o front registra um getter que lê um ref,
// então os templates que chamam formatarDinheiro reagem ao alternar. No servidor, nunca.
let dinheiroOculto: () => boolean = () => false

export function definirOcultarDinheiro(getter: () => boolean) {
  dinheiroOculto = getter
}

export function formatarDinheiro(centavos: number | null | undefined): string {
  if (centavos === null || centavos === undefined) return '—'
  if (dinheiroOculto()) return DINHEIRO_OCULTO
  return reais.format(centavos / 100)
}

/** Centavos → texto para um campo editável ("4,59"). */
export function dinheiroParaCampo(centavos: number | null | undefined): string {
  if (centavos === null || centavos === undefined) return ''
  return (centavos / 100).toFixed(2).replace('.', ',')
}

export function formatarQuantidade(quantidade: number, unidade: 'un' | 'kg'): string {
  if (unidade === 'kg') return `${quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} kg`
  return `${quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} un`
}

/** Há quanto tempo algo está na lista (#68): "hoje", "ontem", "há 3 dias" e, de 30 dias em diante, "desde 12/10". */
export function formatarDesde(criadoEm: string, hoje = hojeSP()): string {
  const dia = hojeSP(new Date(criadoEm))
  const dias = diasEntre(dia, hoje)
  if (dias <= 0) return 'hoje'
  if (dias === 1) return 'ontem'
  if (dias < 30) return `há ${dias} dias`
  return `desde ${dia.slice(8, 10)}/${dia.slice(5, 7)}`
}

/** Conteúdo total de um item ("2,4 kg", "6 L"). */
export function formatarConteudo(c: { qtd: number; base: 'kg' | 'l' }): string {
  return `${c.qtd.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} ${c.base === 'kg' ? 'kg' : 'L'}`
}

export function formatarPercentual(fracao: number, casas = 0): string {
  return `${(fracao * 100).toLocaleString('pt-BR', { maximumFractionDigits: casas, minimumFractionDigits: casas })}%`
}

/** Total de uma linha do carrinho, arredondado ao centavo como no caixa. */
export function totalItem(quantidade: number, precoUnitarioCentavos: number): number {
  // Em milésimos inteiros (a quantidade tem 3 casas): 0,009 × 1500 dá 13,5 exato, não 13,4999….
  return Math.round((Math.round(quantidade * 1000) * precoUnitarioCentavos) / 1000)
}

/**
 * Entrada de número da direita para a esquerda (#53): só os dígitos contam e as últimas
 * `casas` são decimais. "1" → "0,01", "149" → "1,49"; com 3 casas, "900" → "0,900".
 * Sem dígitos → "" (campo vazio).
 */
export function formatarDigitos(texto: string, casas: number): string {
  const digitos = texto.replace(/\D/g, '').replace(/^0+/, '')
  if (!digitos) return ''
  const inteiro = digitos.slice(0, -casas) || '0'
  const decimais = digitos.slice(-casas).padStart(casas, '0')
  return `${inteiro},${decimais}`
}
