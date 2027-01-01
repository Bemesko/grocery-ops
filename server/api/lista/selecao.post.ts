// Escolhe de uma vez os itens que vão nesta ida.
export default defineEventHandler(async (event) => {
  const { modo } = await lerCorpo(event)
  await selecionarNaLista(await useDb(), modo)
  return { ok: true }
})
