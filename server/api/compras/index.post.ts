import type { Sql } from '../../utils/db'

export default defineEventHandler(async (event) => {
  const corpo = await readBody(event)
  const sql = await useDb()
  try {
    return { id: await sql.begin((tx) => comecarCompra(tx as unknown as Sql, corpo)) }
  } catch (e) {
    if (!ehOutraEmAndamento(e)) throw e
    const [atual] = await sql`select id from compra where status = 'em_andamento'`
    erro(409, 'Já existe uma compra em andamento', { compraId: atual?.id })
  }
})
