export default defineEventHandler(async (event) => {
  const { modo } = (await readBody(event)) ?? {}
  await selecionarNaLista(await useDb(), modo)
  return { ok: true }
})
