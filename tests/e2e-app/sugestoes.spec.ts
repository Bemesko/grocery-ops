// Sugestões de recompra (#19): chips no campo "adicionar", que adicionam ou adiam.
import { api, expect, itemRecorrente, test } from './apoio.ts'

test('sem histórico, o campo não mostra sugestões', async ({ page }) => {
  await page.goto('/')
  await page.getByPlaceholder('Adicionar item…').focus()
  await expect(page.getByText('Costumam voltar por esta época')).toHaveCount(0)
})

test('mostra o item que costuma voltar e um toque o adiciona à lista', async ({ page }) => {
  await itemRecorrente('Café')
  await page.goto('/')
  await page.getByPlaceholder('Adicionar item…').focus()
  await expect(page.getByText('Costumam voltar por esta época')).toBeVisible()
  await page.getByRole('button', { name: /^Café/ }).click()
  await expect(page.locator('ul.lista').getByText('Café')).toBeVisible()
  // Já está na lista: não é mais sugestão.
  await page.getByPlaceholder('Adicionar item…').focus()
  await expect(page.getByText('Costumam voltar por esta época')).toHaveCount(0)
})

test('adiar tira a sugestão e não põe nada na lista', async ({ page }) => {
  await itemRecorrente('Café')
  await page.goto('/')
  await page.getByPlaceholder('Adicionar item…').focus()
  await page.getByRole('button', { name: 'Adiar Café' }).click()
  await expect(page.getByText(/Café adiado até/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Adiar Café' })).toHaveCount(0)
  expect((await api<{ itens: unknown[] }>('GET', '/api/lista')).itens).toHaveLength(0)
})
