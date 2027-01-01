// Encerra uma recarga mensal. O que já caiu continua no saldo e nos meses passados; a cadastrada hoje some por inteiro.
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const sql = await useDb()
  const hoje = hojeSP()
  await sql`delete from recarga where id = ${id} and ate is null and desde >= ${hoje}`
  await sql`update recarga set ate = ${hoje} where id = ${id} and ate is null`
  return respostaRecargas(sql)
})
