export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const corpo = (await readBody(event)) ?? {}
  const sql = await useDb()
  await sql.begin((tx) => finalizarCompra(tx, id, corpo))
  const resumo = await resumoCompra(sql, id)
  anotarFinalizada(resumo)
  return resumo
})
