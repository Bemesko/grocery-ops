// Marca um item da lista como comprado sem registrar o preço.
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  await marcarCompradoNaLista(await useDb(), id)
  return { ok: true }
})
