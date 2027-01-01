// Devolve à lista um item resolvido.
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  await reabrirNaLista(await useDb(), id)
  return { ok: true }
})
