export default defineEventHandler(async (event) => {
  const compraId = idDaRota(event)
  const linhaId = idDaRota(event, 'linha')
  const corpo = (await readBody(event)) ?? {}
  await corrigirLinha(await useDb(), compraId, linhaId, corpo)
  return { ok: true }
})
