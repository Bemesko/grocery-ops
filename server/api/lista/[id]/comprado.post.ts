export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  await marcarCompradoNaLista(await useDb(), id)
  return { ok: true }
})
