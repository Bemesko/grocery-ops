export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const corpo = await readBody(event)
  return alterarNaLista(await useDb(), id, corpo)
})
