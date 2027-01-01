// As importações de histórico, com quantas compras e quanto cada uma trouxe.
export default defineEventHandler(async () => {
  const sql = await useDb()
  return sql`
    select i.id, i.arquivo, i.criada_em, count(c.id)::int8 as compras, coalesce(sum(ct.total), 0)::int8 as total
    from importacao i
      left join compra c on c.importacao_id = i.id
      left join compra_total ct on ct.compra_id = c.id
    group by i.id order by i.criada_em desc
  `
})
