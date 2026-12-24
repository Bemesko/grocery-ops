// Ajustes e Gastos: saldo do VR, orçamento da semana, gastos por categoria e o modo
// "ocultar valores".
import { CATEGORIA, api, expect, test } from './apoio.ts'

async function compraFinalizada(nome: string, preco: number, categoriaId: number) {
  const { id: mercadoId } = await api<{ id: number }>('POST', '/api/mercados', { nome: `Mercado ${nome}` })
  const { id } = await api<{ id: number }>('POST', '/api/compras', { mercadoId })
  await api('POST', `/api/compras/${id}/itens`, { nome, categoriaId, precoUnitario: preco, quantidade: 1, unidade: 'un' })
  await api('POST', `/api/compras/${id}/finalizar`, {})
}

test('informar o saldo mostra o orçamento da semana', async ({ page }) => {
  await page.goto('/ajustes')
  await page.waitForLoadState('networkidle')
  const campo = page.getByPlaceholder('Saldo de hoje (R$)')
  await campo.fill('1000,00')
  await expect(campo).toHaveValue('1000,00')
  await page.getByRole('button', { name: 'Ajustar' }).click()
  const saldo = page.locator('#saldo')
  await expect(saldo).toContainText('Saldo agora')
  await expect(saldo).toContainText('R$ 1.000,00')
  await page.goto('/')
  await expect(page.locator('.cabecalho')).toContainText('Semana: R$')
})

test('saldo com data passada (#13): registra no dia escolhido', async ({ page }) => {
  await page.goto('/ajustes')
  await page.waitForLoadState('networkidle')
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' })
  const primeiro = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`)
  primeiro.setUTCMonth(primeiro.getUTCMonth() - 1)
  const dia = primeiro.toISOString().slice(0, 10)
  await page.getByLabel('Dia do saldo').fill(dia)
  const campo = page.getByPlaceholder('Saldo do dia (R$)')
  await campo.fill('800,00')
  await expect(campo).toHaveValue('800,00')
  await page.getByRole('button', { name: 'Ajustar' }).click()
  await expect(page.getByText(`Saldo de ${dia.slice(8)}/${dia.slice(5, 7)} registrado`)).toBeVisible()
  const { ajustes } = await api<{ ajustes: { em: string; saldo: number }[] }>('GET', '/api/saldo')
  expect(ajustes.map((a) => [new Date(a.em).toISOString(), a.saldo])).toEqual([[new Date(`${dia}T03:00:00Z`).toISOString(), 80_000]])
  // O campo volta para hoje.
  await expect(page.getByLabel('Dia do saldo')).toHaveValue(hoje)
})

test('duas recargas mensais e uma extra: saldo, próxima data e projeção', async ({ page }) => {
  await api('POST', '/api/saldo', { saldo: 50_000 })
  await page.goto('/ajustes')
  await page.waitForLoadState('networkidle')
  const saldo = page.locator('#saldo')
  for (const [nome, valor, dia] of [
    ['VR A', '800,00', '1'],
    ['VR B', '700,00', '23'],
  ] as const) {
    await page.getByLabel('Nome da recarga', { exact: true }).fill(nome)
    await page.getByLabel('Valor da recarga', { exact: true }).fill(valor)
    await page.getByLabel('Dia da recarga', { exact: true }).fill(dia)
    await page.getByRole('button', { name: 'Adicionar recarga' }).click()
    await expect(page.getByRole('list', { name: 'Recargas mensais' })).toContainText(nome)
  }
  await expect(page.getByRole('list', { name: 'Recargas mensais' })).toContainText(/todo dia 23 · próxima em 23\/\d\d/)

  await page.getByRole('button', { name: 'Editar recarga VR B' }).click()
  await page.getByLabel('Valor da recarga', { exact: true }).fill('900,00')
  await page.getByRole('button', { name: 'Salvar recarga' }).click()
  await expect(page.getByRole('list', { name: 'Recargas mensais' })).toContainText('R$ 900,00')

  // A extra de hoje soma, mesmo com o saldo ajustado há pouco.
  await page.getByLabel('Nome da recarga extra').fill('Retroativo')
  await page.getByLabel('Valor da recarga extra').fill('400,00')
  await page.getByRole('button', { name: 'Adicionar extra' }).click()
  await expect(page.getByRole('list', { name: 'Recargas extras' })).toContainText('somada ao saldo')
  await expect(saldo.locator('.linha').first()).toContainText('R$ 900,00')

  await page.goto('/gastos')
  await expect(page.locator('main')).toContainText('(Retroativo)')
  await page.getByRole('button', { name: 'Próximo período' }).click()
  await expect(page.locator('main')).toContainText('R$ 1.700,00 de recargas')
  await expect(page.locator('main')).toContainText('(VR B)')
})

test('reserva das marmitas: sai do orçamento, avisa quando passa e aparece em Gastos', async ({ page }) => {
  await api('POST', '/api/saldo', { saldo: 100_000 })
  await page.goto('/ajustes')
  await page.waitForLoadState('networkidle')
  const marmitas = page.locator('#marmitas')
  await marmitas.getByLabel('Reserva por mês').fill('500,00')
  await marmitas.getByRole('button', { name: 'Reservar' }).click()
  await expect(marmitas).toContainText('R$ 500,00 ainda reservados')
  await expect(page.locator('#saldo')).toContainText('Livre para o mercado')

  const valor = marmitas.getByLabel('Valor das marmitas')
  await valor.fill('540,00')
  await expect(marmitas).toContainText('Passa R$ 40,00 do que está reservado')
  await marmitas.getByRole('button', { name: 'Registrar pagamento' }).click()
  await expect(marmitas).toContainText('Passou R$ 40,00 da reserva')
  await expect(page.locator('#saldo .linha').first()).toContainText('R$ 460,00')

  await page.goto('/gastos')
  await expect(page.locator('.marmitas')).toContainText('R$ 540,00 pagos de R$ 500,00 reservados')

  await page.goto('/ajustes')
  await page.waitForLoadState('networkidle')
  await marmitas.getByText('Últimos pagamentos').click()
  page.once('dialog', (d) => d.accept())
  await marmitas.getByRole('button', { name: /Apagar pagamento de/ }).click()
  await expect(marmitas).toContainText('R$ 500,00 ainda reservados')
  await expect(page.locator('#saldo .linha').first()).toContainText('R$ 1.000,00')
})

test('gastos do mês por categoria', async ({ page }) => {
  await compraFinalizada('Detergente', 2_500, 7)
  await compraFinalizada('Arroz', 1_000, CATEGORIA.mercearia)
  await page.goto('/gastos')
  await expect(page.locator('main')).toContainText('R$ 35,00')
  await expect(page.locator('main')).toContainText('Limpeza')
  await expect(page.locator('main')).toContainText('Mercearia')
})

test('ocultar valores esconde os R$ e fica lembrado ao recarregar', async ({ page }) => {
  await compraFinalizada('Arroz', 1_000, CATEGORIA.mercearia)
  await page.goto('/gastos')
  await expect(page.locator('main')).toContainText('R$ 10,00')
  await page.getByRole('button', { name: 'Ocultar valores' }).click()
  await expect(page.locator('main')).not.toContainText('R$ 10,00')
  await expect(page.locator('main')).toContainText('R$ •••••')
  await page.reload()
  await expect(page.locator('main')).toContainText('R$ •••••')
  await page.getByRole('button', { name: 'Mostrar valores' }).click()
  await expect(page.locator('main')).toContainText('R$ 10,00')
})
