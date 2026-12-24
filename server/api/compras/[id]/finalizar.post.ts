import type { Sql } from '../../../utils/db'

export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const corpo = (await readBody(event)) ?? {}
  const sql = await useDb()
  await sql.begin((tx) => finalizarCompra(tx as unknown as Sql, id, corpo))
  const resumo = await resumoCompra(sql, id)
  anotarFinalizada(resumo)
  return resumo
})
