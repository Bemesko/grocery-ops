// Fecha a compra e devolve o resumo.
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const corpo = await lerCorpo(event)
  const sql = await useDb()
  await sql.begin((tx) => finalizarCompra(tx, id, corpo))
  const resumo = await resumoCompra(sql, id)
  anotarFinalizada(resumo)
  return resumo
})
