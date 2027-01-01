// Corrige uma linha do carrinho.
export default defineEventHandler(async (event) => {
  const compraId = idDaRota(event)
  const linhaId = idDaRota(event, 'linha')
  const corpo = await lerCorpo(event)
  await corrigirLinha(await useDb(), compraId, linhaId, corpo)
  return { ok: true }
})
