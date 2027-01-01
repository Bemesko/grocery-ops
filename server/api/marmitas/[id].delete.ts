// Apaga um pagamento de marmitas.
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const sql = await useDb()
  await sql`delete from marmita where id = ${id}`
  return respostaMarmitas(sql)
})
