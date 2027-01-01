// Muda a ordem das categorias. Corpo: lista de ids na ordem dos corredores.
export default defineEventHandler(async (event) => {
  const ids = await lerListaDeIds(event)
  const sql = await useDb()
  await sql.begin(async (tx) => {
    for (const [i, id] of ids.entries()) {
      await tx`update categoria set ordem = ${i + 1} where id = ${id}`
    }
  })
  return { ok: true }
})
