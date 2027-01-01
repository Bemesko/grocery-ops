// Altera um item aberto na lista.
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const corpo = await lerCorpo(event)
  return alterarNaLista(await useDb(), id, corpo)
})
