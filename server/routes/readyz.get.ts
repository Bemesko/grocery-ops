// Prontidão: 200 com o banco respondendo, 503 sem ele, sempre sem corpo. O /healthz não depende
// do banco: com ele fora, o pod deve sair do Service, não reiniciar.
export default defineEventHandler(async (event) => {
  return sendNoContent(event, (await bancoPronto()) ? 200 : 503)
})
