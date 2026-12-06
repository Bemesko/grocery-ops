// "Adiar" uma sugestão de recompra (#19): some por cerca de uma duração do item, ou até ele ser
// comprado de novo (compra depois de hoje).
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const sql = await useDb()
  const hoje = hojeSP()
  const [item] = await sql`select id from item where id = ${id}`
  if (!item) erro(404, 'Item não encontrado')
  const previsao = (await previsoes(sql, hoje, id)).get(id)
  const ate = adiarAte(hoje, previsao?.duracaoDias ?? 0)
  await sql`update item set sugestao_adiada_em = ${hoje}, sugestao_adiada_ate = ${ate} where id = ${id}`
  return { ok: true, ate }
})
