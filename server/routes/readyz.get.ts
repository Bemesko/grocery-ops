// Prontidão: 200 com o banco respondendo e migrado, 503 sem isso, sempre sem corpo. O /healthz não depende
// do banco: com ele fora, o pod deve sair do Service, não reiniciar.
export default defineEventHandler(async (event) => {
  return sendNoContent(event, (await bancoPronto()) ? 200 : 503)
})
