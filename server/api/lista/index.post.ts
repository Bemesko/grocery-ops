// Adiciona à lista por id ou nome (cria o item se o nome é novo). Item já aberto na lista
// não duplica: a resposta traz `jaExistia`.
export default defineEventHandler(async (event) => {
  const corpo = await readBody(event)
  return adicionarDoCorpo(await useDb(), corpo)
})
