// Recarga mensal nova. Vale de hoje em diante: se cai hoje, já entra no saldo (a não ser que
// ele tenha sido ajustado hoje); se o dia deste mês já passou, entra no mês que vem.
export default defineEventHandler(async (event) => {
  const corpo = await readBody(event)
  const nome = texto(corpo?.nome, 'nome', { obrigatorio: true, max: 40 })!
  const valor = valorRecarga(corpo?.valor, true)!
  const dia = diaRecarga(corpo?.dia, true)!
  const sql = await useDb()
  await sql`insert into recarga (nome, valor_centavos, dia, desde) values (${nome}, ${valor}, ${dia}, ${hojeSP()})`
  return respostaRecargas(sql)
})
