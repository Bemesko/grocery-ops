// Põe um item no carrinho.
export default defineEventHandler(async (event) => {
  const compraId = idDaRota(event)
  const corpo = await lerCorpo(event)
  const { id, itemId, daLista } = await registrarLinha(await useDb(), compraId, corpo)
  metricas.itensCarrinho.add(1, { 'grocery.from_list': daLista })
  return { id, itemId }
})
