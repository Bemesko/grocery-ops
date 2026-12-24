// Recarga extra: cai uma vez só (ex.: um retroativo). Com a data de hoje vale a partir de
// agora, então soma mesmo que o saldo tenha sido ajustado mais cedo; em outro dia, a partir
// do início dele. Pode ser futura.
export default defineEventHandler(async (event) => {
  const corpo = await readBody(event)
  const nome = texto(corpo?.nome, 'nome', { obrigatorio: true, max: 40 })!
  const valor = valorRecarga(corpo?.valor, true)!
  const dia = validarDia(corpo?.dia) ?? erro(400, 'dia inválido')
  const em = dia === hojeSP() ? new Date() : inicioDoDiaSP(dia)
  const sql = await useDb()
  await sql`insert into recarga_extra (nome, valor_centavos, em) values (${nome}, ${valor}, ${em})`
  return respostaRecargas(sql)
})
