// Apaga um mercado sem compras registradas.
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const sql = await useDb()
  // As canceladas não aparecem em lugar nenhum: saem junto com o mercado (#131).
  await sql.begin(async (tx) => {
    const [uso] = await tx`select count(*)::int8 as n from compra where mercado_id = ${id} and status <> 'cancelada'`
    if ((uso!.n as number) > 0) erro(409, 'O mercado tem compras registradas e não pode ser apagado')
    await tx`delete from compra where mercado_id = ${id}`
    await tx`delete from mercado where id = ${id}`
  })
  return { ok: true }
})
