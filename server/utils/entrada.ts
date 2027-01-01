// Validação mínima dos corpos de requisição, sem biblioteca.
import type { Unidade } from '../../shared/types/api'
import type { Embalagem } from '../../shared/utils/embalagem'
import type { H3Event } from 'h3'

/** Maior `int` do Postgres: acima dele o banco recusa com erro 500 (#135). */
export const MAX_INT = 2_147_483_647

export function erro(statusCode: number, message: string, data?: Record<string, unknown>): never {
  throw createError({ statusCode, message, data })
}

/** O corpo JSON da requisição; sem corpo, um objeto vazio. */
export async function lerCorpo(event: H3Event): Promise<Record<string, unknown>> {
  const corpo: unknown = (await readBody(event)) ?? {}
  if (typeof corpo !== 'object' || Array.isArray(corpo)) erro(400, 'O corpo deve ser um objeto')
  return corpo as Record<string, unknown>
}

/** O corpo JSON que é uma lista de ids. */
export async function lerListaDeIds(event: H3Event): Promise<number[]> {
  const corpo: unknown = await readBody(event)
  if (!Array.isArray(corpo) || corpo.some((id) => !Number.isInteger(id) || id <= 0 || id > MAX_INT)) erro(400, 'Envie a lista de ids')
  return corpo as number[]
}

export function idDaRota(event: Parameters<typeof getRouterParam>[0], nome = 'id'): number {
  const id = Number(getRouterParam(event, nome))
  if (!Number.isInteger(id) || id <= 0 || id > MAX_INT) erro(400, 'id inválido')
  return id
}

export function texto(valor: unknown, campo: string, { obrigatorio = false, max = 200 } = {}): string | null {
  if (valor === undefined || valor === null || (typeof valor === 'string' && !valor.trim())) {
    if (obrigatorio) erro(400, `${campo} é obrigatório`)
    return null
  }
  if (typeof valor !== 'string') erro(400, `${campo} deve ser texto`)
  // Caracteres de controle viram espaço: o Postgres recusa o NUL com erro 500.
  const s = valor.replace(/[\s\p{Cc}]+/gu, ' ').trim()
  if (!s && obrigatorio) erro(400, `${campo} é obrigatório`)
  if (!s) return null
  if (s.length > max) erro(400, `${campo} passa de ${max} caracteres`)
  return s
}

export function inteiro(valor: unknown, campo: string, { obrigatorio = false, min = 0 } = {}): number | null {
  if (valor === undefined || valor === null || valor === '') {
    if (obrigatorio) erro(400, `${campo} é obrigatório`)
    return null
  }
  const n = Number(valor)
  if (!Number.isInteger(n) || n < min || n > MAX_INT) erro(400, `${campo} inválido`)
  return n
}

export function numero(valor: unknown, campo: string, { obrigatorio = false, positivo = false } = {}): number | null {
  if (valor === undefined || valor === null || valor === '') {
    if (obrigatorio) erro(400, `${campo} é obrigatório`)
    return null
  }
  const n = Number(valor)
  if (!Number.isFinite(n) || (positivo && n <= 0) || n >= 10_000_000) erro(400, `${campo} inválido`)
  return n
}

export function unidade(valor: unknown): Unidade | null {
  if (valor === undefined || valor === null) return null
  if (valor !== 'un' && valor !== 'kg') erro(400, 'unidade deve ser un ou kg')
  return valor
}

export function booleano(valor: unknown, campo: string): boolean | null {
  if (valor === undefined || valor === null) return null
  if (typeof valor !== 'boolean') erro(400, `${campo} deve ser verdadeiro ou falso`)
  return valor
}

export function listaDeIds(valor: unknown, campo: string): number[] {
  if (!Array.isArray(valor) || !valor.length) erro(400, `${campo} deve ser uma lista de ids`)
  const ids = valor.map((v) => Number(v))
  if (ids.some((n) => !Number.isInteger(n) || n <= 0 || n > MAX_INT)) erro(400, `${campo} inválido`)
  if (ids.length > 500) erro(400, `${campo}: no máximo 500`)
  return [...new Set(ids)]
}

/** Embalagem `{ qtd, unidade }` (ou texto "800 g"); null/ausente = sem embalagem. */
export function embalagemEntrada(valor: unknown): Embalagem | null {
  if (valor === undefined || valor === null || valor === '') return null
  if (typeof valor === 'string') return lerEmbalagem(valor) ?? erro(400, 'embalagem inválida (ex.: 800 g, 1 L, 12 un)')
  const v = valor as { qtd?: unknown; unidade?: unknown }
  const qtd = Number(v.qtd)
  if (!Number.isFinite(qtd) || qtd <= 0 || Math.round(qtd * 1000) / 1000 !== qtd || qtd >= 10_000_000) {
    erro(400, 'embalagem: quantidade inválida')
  }
  if (!['g', 'kg', 'ml', 'l', 'un'].includes(v.unidade as string)) erro(400, 'embalagem: unidade deve ser g, kg, ml, l ou un')
  return { qtd, unidade: v.unidade as Embalagem['unidade'] }
}
