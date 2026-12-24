// Sem conexão (#22, #123): o app abre, a ida inteira funciona e tudo chega ao servidor uma vez só.
import type { Page, Route } from '@playwright/test'
import { CATEGORIA, api, expect, test } from './apoio.ts'

interface Atual {
  compra: { id: number } | null
  itens: { nome: string; total: number }[]
}
const atual = () => api<Atual>('GET', '/api/compras/atual')
const compras = () => api<{ id: number; total: number; itens: number; mercado: string }[]>('GET', '/api/compras')

/** Uma visita com conexão: o service worker guarda os arquivos, e o app, a foto dos dados. */
async function visitar(page: Page, caminho = '/') {
  await page.goto(caminho)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForFunction(async () => {
    const nomes = await caches.keys()
    const guardados = await Promise.all(nomes.map(async (n) => (await (await caches.open(n)).keys()).length))
    return guardados.some((n) => n > 5)
  })
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
}

async function preparar() {
  const { id: mercadoId } = await api<{ id: number }>('POST', '/api/mercados', { nome: 'Mercado A' })
  await api('POST', '/api/saldo', { saldo: 50_000 })
  await api('POST', '/api/lista', { nome: 'Leite', categoriaId: CATEGORIA.laticinios })
  await api('POST', '/api/lista', { nome: 'Banana', categoriaId: CATEGORIA.hortifruti })
  return mercadoId
}

async function registrar(page: Page, nome: string, preco: string) {
  await page.locator('li.pendente', { hasText: nome }).click()
  await page.locator('#preco').fill(preco)
  await page.getByRole('button', { name: 'Registrar' }).click()
  await expect(page.locator('li.pego', { hasText: nome })).toBeVisible()
}

test('depois da primeira visita, Lista e Mercado abrem sem rede (#123)', async ({ page, context }) => {
  const mercadoId = await preparar()
  await api('POST', '/api/compras', { mercadoId, levarTudo: true })
  await visitar(page)
  await expect(page.getByText('Leite')).toBeVisible()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('Leite')).toBeVisible()
  await expect(page.getByText('Sem conexão com o servidor')).toBeVisible()
  await page.goto('/mercado')
  await expect(page.locator('li.pendente', { hasText: 'Banana' })).toBeVisible()
})

test('a ida inteira sem rede: anotar, começar, registrar, fechar o app no meio e finalizar', async ({ page, context }) => {
  await preparar()
  await visitar(page)
  await expect(page.getByText('Leite')).toBeVisible()
  await context.setOffline(true)

  // Item novo na lista, e começar a compra.
  await page.getByPlaceholder('Adicionar item…').fill('Pilha AA')
  await page.getByRole('button', { name: /Adicionar “Pilha AA”/ }).click()
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click()
  await expect(page.locator('li.arrastavel', { hasText: 'Pilha AA' })).toBeVisible()
  await page.getByRole('button', { name: /Começar compra/ }).click()
  await page.getByRole('button', { name: 'Mercado A' }).click()
  await expect(page).toHaveURL(/\/mercado$/)

  await registrar(page, 'Leite', '4,59')
  await registrar(page, 'Pilha AA', '10,00')
  await page.locator('li.pendente', { hasText: 'Banana' }).click()
  await page.getByRole('button', { name: 'Por kg' }).click()
  await page.locator('#preco').fill('5,99')
  await page.locator('#peso').fill('1,234')
  await page.getByRole('button', { name: 'Registrar' }).click()
  await expect(page.locator('li.pego')).toHaveCount(3)
  // Corrige o leite.
  await page.locator('li.pego', { hasText: 'Leite' }).click()
  await page.locator('#preco').fill('5,00')
  await page.getByRole('button', { name: 'Salvar' }).click()
  // 5,00 + 10,00 + 1,234 × 5,99
  await expect(page.locator('.painel .total')).toHaveText('R$ 22,39')

  // O celular fecha o app no meio da compra.
  await page.reload()
  await expect(page.locator('.painel .total')).toHaveText('R$ 22,39')
  await expect(page.locator('li.pego')).toHaveCount(3)

  await page.getByRole('button', { name: 'Finalizar compra' }).click()
  await page.getByRole('button', { name: 'Finalizar', exact: true }).click()
  await expect(page.locator('.fechada')).toContainText('R$ 22,39')
  expect(await compras()).toHaveLength(0)

  // A rede volta: tudo é enviado sozinho.
  await context.setOffline(false)
  await expect(page.locator('.fechada')).toHaveCount(0, { timeout: 15_000 })
  await expect.poll(async () => (await compras()).map((c) => [c.mercado, c.total, c.itens])).toEqual([['Mercado A', 2239, 3]])
  expect((await api<{ itens: unknown[] }>('GET', '/api/lista')).itens).toHaveLength(0)
  await expect(page.getByText('Sem conexão com o servidor')).toHaveCount(0)
})

const quedas: Record<string, (route: Route) => Promise<void> | void> = {
  'sem banco (503)': (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"x","data":{"semBanco":true}}' }),
  'proxy sem o app (502)': (route) => route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Bad Gateway</h1>' }),
  'resposta que nunca chega': () => {},
}
for (const [nome, queda] of Object.entries(quedas)) {
  test(`servidor cai no meio da compra: ${nome}`, async ({ page }) => {
    const mercadoId = await preparar()
    await api('POST', '/api/compras', { mercadoId, levarTudo: true })
    await page.goto('/mercado')
    await registrar(page, 'Leite', '4,59')
    await expect.poll(async () => (await atual()).itens.length).toBe(1)

    await page.route('**/api/**', queda)
    await registrar(page, 'Banana', '3,00')
    await expect(page.locator('.painel .total')).toHaveText('R$ 7,59')
    await expect(page.getByText('1 mudança guardada neste celular')).toBeVisible({ timeout: 12_000 })

    await page.unroute('**/api/**')
    await expect.poll(async () => (await atual()).itens.map((i) => i.nome), { timeout: 20_000 }).toEqual(['Leite', 'Banana'])
  })
}

test('resposta perdida depois de gravar: o reenvio não duplica', async ({ page }) => {
  const mercadoId = await preparar()
  await api('POST', '/api/compras', { mercadoId, levarTudo: true })
  await page.goto('/mercado')
  await expect(page.locator('li.pendente')).toHaveCount(2)
  await page.route(
    '**/api/sincronizar',
    async (route) => {
      await route.fetch()
      await route.abort()
    },
    { times: 1 },
  )
  await registrar(page, 'Leite', '4,59')
  await expect(page.getByText('1 mudança guardada neste celular')).toBeVisible()
  await expect(page.getByText('mudança guardada')).toHaveCount(0, { timeout: 15_000 })
  await expect(page.locator('li.pego')).toHaveCount(1)
  expect((await atual()).itens).toHaveLength(1)
})

test('login vencido: pede para entrar de novo e mantém a fila', async ({ page }) => {
  const mercadoId = await preparar()
  await api('POST', '/api/compras', { mercadoId, levarTudo: true })
  await page.goto('/mercado')
  await expect(page.locator('li.pendente')).toHaveCount(2)
  await page.route('**/api/**', (route) => route.fulfill({ status: 302, headers: { location: 'https://login.invalid/' } }))
  await registrar(page, 'Leite', '4,59')
  await expect(page.getByRole('link', { name: 'Entrar de novo' })).toHaveAttribute('href', '/oauth2/start?rd=%2Fmercado')
  await expect(page.getByRole('alert')).toContainText('1 mudança guardada')
})

test('outra compra em andamento no outro celular: as duas ficam separadas', async ({ page, context }) => {
  await preparar()
  const { id: b } = await api<{ id: number }>('POST', '/api/mercados', { nome: 'Mercado B' })
  await visitar(page, '/mercado')
  await expect(page.getByRole('button', { name: 'Mercado A' })).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Mercado A' }).click()
  await registrar(page, 'Leite', '4,59')
  const outra = await api<{ id: number }>('POST', '/api/compras', { mercadoId: b })
  await context.setOffline(false)
  await expect(page.getByText('Há outra compra em andamento (Mercado B)')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('li.pego', { hasText: 'Leite' })).toBeVisible()

  await page.getByRole('button', { name: 'Finalizar compra' }).click()
  await page.getByRole('button', { name: 'Finalizar', exact: true }).click()
  await expect(page).toHaveURL(/\/compras\/\d+/)
  expect((await compras()).map((c) => [c.mercado, c.total])).toEqual([['Mercado A', 459]])
  expect((await atual()).compra?.id).toBe(outra.id)
})

test('o que o servidor recusa fica em Ajustes, com o preço digitado', async ({ page, context }) => {
  const mercadoId = await preparar()
  const { id } = await api<{ id: number }>('POST', '/api/compras', { mercadoId, levarTudo: true })
  await visitar(page, '/mercado')
  await expect(page.locator('li.pendente')).toHaveCount(2)
  await context.setOffline(true)
  await registrar(page, 'Leite', '4,59')
  await api('POST', `/api/compras/${id}/cancelar`) // no outro celular
  await context.setOffline(false)
  await page.getByRole('button', { name: 'Ver', exact: true }).click({ timeout: 15_000 })
  const secao = page.locator('#envio')
  await expect(secao).toContainText('Registrar: Leite')
  await expect(secao).toContainText('R$ 4,59')
  page.once('dialog', (d) => d.accept())
  await secao.getByRole('button', { name: 'Descartar Leite' }).click()
  await expect(secao).toHaveCount(0)
})
