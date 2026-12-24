// Pagamento de marmitas com o VR. Sai do saldo e abate a reserva do mês da data. Como na compra
// manual, um dia passado fica com a hora do meio-dia: um ajuste de saldo mais novo já o descontou.
export default defineEventHandler(async (event) => {
  const corpo = await readBody(event)
  const valor = valorMarmita(corpo?.valor, 1)
  const data = validarDia(corpo?.data) ?? erro(400, 'data inválida')
  const hoje = hojeSP()
  if (data > hoje) erro(400, 'a data do pagamento não pode ser no futuro')
  const sql = await useDb()
  const em = data === hoje ? new Date() : meioDiaSP(data)
  await sql`insert into marmita (data, em, valor_centavos) values (${data}, ${em}, ${valor})`
  return respostaMarmitas(sql)
})
