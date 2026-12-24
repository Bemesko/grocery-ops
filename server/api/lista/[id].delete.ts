export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  await removerDaLista(await useDb(), id)
  return { ok: true }
})
