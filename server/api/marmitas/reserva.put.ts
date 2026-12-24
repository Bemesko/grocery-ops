// Valor reservado por mês. Vale do mês atual em diante: os meses anteriores não mudam. 0 desliga.
export default defineEventHandler(async (event) => {
  const valor = valorMarmita((await readBody(event))?.valor, 0)
  const sql = await useDb()
  await sql`
    insert into reserva_marmitas (mes, valor_centavos) values (${`${hojeSP().slice(0, 7)}-01`}, ${valor})
    on conflict (mes) do update set valor_centavos = excluded.valor_centavos
  `
  return respostaMarmitas(sql)
})
