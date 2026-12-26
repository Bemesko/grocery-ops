// Compra registrada à mão (#65): só mercado, data e total, sem itens. Entra finalizada, com o
// total informado como o total oficial (como o da nota, #48), e conta no orçamento da semana
// pela data e no saldo do VR.
export default defineEventHandler(async (event) => {
  const corpo = await lerCorpo(event)
  const mercadoId = inteiro(corpo.mercadoId, 'mercadoId', { obrigatorio: true, min: 1 })!
  const total = inteiro(corpo.total, 'total', { obrigatorio: true, min: 1 })!
  const data = validarDia(corpo.data) ?? erro(400, 'data inválida')
  const em = fimDaCompraEm(data)
  const sql = await useDb()
  const [mercado] = await sql`select nome from mercado where id = ${mercadoId}`
  if (!mercado) erro(404, 'mercado não encontrado')
  const [compra] = await sql<{ id: number }[]>`
    insert into compra (mercado_id, status, data, iniciada_em, finalizada_em, total_nota_centavos, origem)
    values (${mercadoId}, 'finalizada', ${data}, ${em}, ${em}, ${total}, 'manual')
    returning id
  `
  const atributos = { 'grocery.market': mercado.nome as string }
  metricas.comprasFinalizadas.add(1, atributos)
  metricas.valorCompra.record(total / 100, atributos)
  log('info', 'compra manual registrada', { compra_id: compra!.id, total_centavos: total })
  return { compraId: compra!.id }
})
