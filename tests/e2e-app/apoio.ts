// Apoio dos cenários do Playwright: endereço do app, banco limpo antes de cada teste e
// atalhos para preparar dados pela API (o que não é o foco do cenário).
import { test as base } from '@playwright/test'
import postgres from 'postgres'
import { hojeSP, somarDias } from '../../shared/utils/datas.ts'
import { TABELAS } from '../apoio/ambiente.ts'
import { conferirInvariantes, conferirTelas } from '../apoio/invariantes.ts'

export const URL_APP = process.env.E2E_APP_URL ?? ''
const sql = postgres(process.env.E2E_BANCO_URL ?? '', { max: 1, onnotice: () => {} })

export async function limparBanco() {
  await sql.unsafe(`truncate ${TABELAS.join(', ')} restart identity cascade`)
  await sql`update configuracao set valor = '4' where chave = 'dia_preferido'`
}

export async function api<T = Record<string, unknown>>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(`${URL_APP}${caminho}`, {
    method: metodo,
    headers: corpo === undefined ? undefined : { 'content-type': 'application/json' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  })
  if (!r.ok) throw new Error(`${metodo} ${caminho}: ${r.status} ${await r.text()}`)
  return (await r.json()) as T
}

/**
 * Item que costuma ser comprado a cada `intervalo` dias, com 3 compras finalizadas, a última há
 * `intervalo` dias (já passou do ritmo, então vira sugestão). A API grava a compra com a data de
 * hoje; aqui ela é recuada por SQL.
 */
export async function itemRecorrente(nome: string, intervalo = 14, ultimaHa = intervalo) {
  const [existente] = await sql`select id from mercado where nome = 'Mercado A'`
  const mercadoId = existente
    ? (existente.id as number)
    : (await api<{ id: number }>('POST', '/api/mercados', { nome: 'Mercado A' })).id
  for (const vezes of [3, 2, 1]) {
    const c = await api<{ id: number }>('POST', '/api/compras', { mercadoId })
    await api('POST', `/api/compras/${c.id}/itens`, {
      nome,
      categoriaId: 6,
      quantidade: 1,
      unidade: 'un',
      precoUnitario: 500,
    })
    await api('POST', `/api/compras/${c.id}/finalizar`, {})
    const dia = somarDias(hojeSP(), -(ultimaHa + (vezes - 1) * intervalo))
    await sql`update compra set data = ${dia}::date, finalizada_em = ${dia}::date + interval '12 hours' where id = ${c.id}`
  }
}

export const CATEGORIA = { hortifruti: 1, padaria: 2, laticinios: 3, mercearia: 6, bebidas: 11, outros: 12 }

/** Cada cenário começa com o banco limpo, e termina com as leis do banco conferidas. */
export const test = base.extend({
  baseURL: async ({}, usar) => usar(URL_APP),
  page: async ({ page }, usar) => {
    await limparBanco()
    await usar(page)
    await conferirInvariantes(sql)
    await conferirTelas(URL_APP, sql)
  },
})

export { expect } from '@playwright/test'
