// Apaga uma recarga extra.
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const sql = await useDb()
  await sql`delete from recarga_extra where id = ${id}`
  return respostaRecargas(sql)
})
