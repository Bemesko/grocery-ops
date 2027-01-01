// Tira uma linha do carrinho.
export default defineEventHandler(async (event) => {
  const compraId = idDaRota(event)
  const linhaId = idDaRota(event, 'linha')
  await tirarLinha(await useDb(), compraId, linhaId)
  return { ok: true }
})
