// Cancela a compra em andamento.
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  await cancelarCompra(await useDb(), id)
  return { ok: true }
})
