// Sugestões de recompra (#19): chips no campo "adicionar", que adicionam ou adiam.
import { diaDaSemana, hojeSP } from '../../shared/utils/datas.ts'
import { api, CATEGORIA, expect, itemRecorrente, test } from './apoio.ts'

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

test('Preparar ida mostra o que pode estar acabando e um toque leva o item nesta ida (#99)', async ({ page }) => {
  // Ida hoje; Café a cada 14 dias, última há 5: só entra no horizonte da ida seguinte.
  await api('PUT', '/api/configuracao', { diaPreferido: diaDaSemana(hojeSP()) })
  await itemRecorrente('Café', 14, 5)
  await api('POST', '/api/lista', { nome: 'Leite', categoriaId: CATEGORIA.laticinios })
  await page.goto('/')
  await page.getByPlaceholder('Adicionar item…').focus()
  await expect(page.getByText('Costumam voltar por esta época')).toHaveCount(0)
  await page.getByRole('button', { name: /Preparar ida/ }).click()
  await expect(page.getByText('Pode estar acabando, e não está na lista')).toBeVisible()
  await page.getByRole('button', { name: /^Café/ }).click()
  await expect(page.locator('li.arrastavel', { hasText: 'Café' }).getByRole('checkbox')).toBeChecked()
  await expect(page.getByText('Pode estar acabando, e não está na lista')).toHaveCount(0)
})
