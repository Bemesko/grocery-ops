// Corrige uma compra (também as já finalizadas): total da nota, mercado e data. Com um campo inválido,
// nada é gravado. A data leva junto o momento que o saldo do VR usa (#132).
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const corpo = await lerCorpo(event)
  const totalNota = inteiro(corpo.totalNota, 'total da nota', { min: 1 })
  const mercadoId = inteiro(corpo.mercadoId, 'mercado', { obrigatorio: corpo.mercadoId !== undefined, min: 1 })
  const data = corpo.data === undefined ? null : (validarDia(corpo.data) ?? erro(400, 'data inválida'))
  const em = data && fimDaCompraEm(data)
  const sql = await useDb()
  await sql.begin(async (tx) => {
    const compra = await compraEditavel(tx, id)
    if (mercadoId) {
      const [m] = await tx`select id from mercado where id = ${mercadoId}`
      if (!m) erro(404, 'Mercado não encontrado')
      await tx`update compra set mercado_id = ${mercadoId} where id = ${id}`
    }
    if ('totalNota' in corpo) await tx`update compra set total_nota_centavos = ${totalNota} where id = ${id}`
    if (data && data !== compra.data) {
      // A compra em andamento ainda não terminou: a hora dela é a de quando fechar.
      await tx`
        update compra set data = ${data}, finalizada_em = case when status = 'finalizada' then ${em}::timestamptz end
        where id = ${id}
      `
    }
  })
  return resumoCompra(sql, id)
})
