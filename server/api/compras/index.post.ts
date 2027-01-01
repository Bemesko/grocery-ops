// Começa uma compra. Só pode haver uma em andamento.
export default defineEventHandler(async (event) => {
  const corpo = await lerCorpo(event)
  const sql = await useDb()
  try {
    return { id: await sql.begin((tx) => comecarCompra(tx, corpo)) }
  } catch (e) {
    if (!ehOutraEmAndamento(e)) throw e
    const [atual] = await sql`select id from compra where status = 'em_andamento'`
    erro(409, 'Já existe uma compra em andamento', { compraId: atual?.id })
  }
})
