import type { Categoria, ItemResumo, Unidade } from '../../shared/types/api'
import type { Sql } from './db'

interface ItemBanco {
  id: number
  nome: string
  categoriaId: number
  unidade: Unidade
}

/**
 * Item pelo id ou pelo nome (casado pelo nome normalizado). Cria o item se o nome é novo;
 * nesse caso a categoria é obrigatória e a resposta 422 traz `precisaCategoria`.
 */
export async function resolverItem(
  sql: Sql,
  entrada: { itemId?: number | null; nome?: string | null; categoriaId?: number | null; unidade?: Unidade | null },
): Promise<ItemBanco> {
  if (entrada.itemId) {
    const [item] = await sql<ItemBanco[]>`select id, nome, categoria_id, unidade from item where id = ${entrada.itemId}`
    if (!item) erro(404, 'Item não encontrado')
    return item
  }
  const nome = entrada.nome ? limparNome(entrada.nome) : ''
  if (!nome) erro(400, 'nome é obrigatório')
  const chave = normalizarNome(nome)
  const [existente] = await sql<ItemBanco[]>`
    select i.id, i.nome, i.categoria_id, i.unidade from item i
    where i.nome_normalizado = ${chave}
      or i.id = (select item_id from item_alias where alias_normalizado = ${chave})
    order by (i.nome_normalizado = ${chave}) desc
    limit 1
  `
  if (existente) return existente
  if (!entrada.categoriaId) erro(422, 'Escolha a categoria do item novo', { precisaCategoria: true })
  const [categoria] = await sql`select id from categoria where id = ${entrada.categoriaId}`
  if (!categoria) erro(400, 'Categoria não encontrada')
  const [criado] = await sql<ItemBanco[]>`
    insert into item (nome, nome_normalizado, categoria_id, unidade)
    values (${nome}, ${chave}, ${entrada.categoriaId}, ${entrada.unidade ?? 'un'})
    on conflict (nome_normalizado) do update set nome_normalizado = excluded.nome_normalizado
    returning id, nome, categoria_id, unidade
  `
  return criado!
}

/**
 * Junta `origem` em `destino` dentro de uma transação: compras e lista passam para o
 * destino e a origem some. Se os dois estão abertos na lista, fica só o do destino, com a
 * prioridade e a seleção "nesta ida" somadas.
 */
export async function juntarItem(tx: Sql, origem: number, destino: number) {
  if (destino === origem) erro(400, 'Escolha outro item')
  const encontrados = await tx`select id from item where id in ${tx([origem, destino])}`
  if (encontrados.length !== 2) erro(404, 'Item não encontrado')
  await tx`update compra_item set item_id = ${destino} where item_id = ${origem}`
  await tx`update item_codigo set item_id = ${destino} where item_id = ${origem}`
  // O nome do item que some vira outro nome do destino (e os aliases dele vão junto).
  await tx`update item_alias set item_id = ${destino} where item_id = ${origem}`
  await tx`
    insert into item_alias (alias_normalizado, alias, item_id)
    select nome_normalizado, nome, ${destino} from item where id = ${origem}
    on conflict (alias_normalizado) do update set item_id = excluded.item_id
  `
  const [abertoOrigem] = await tx`select id, prioritario, nesta_ida from lista_item where item_id = ${origem} and status = 'aberto'`
  const [abertoDestino] = await tx`select id from lista_item where item_id = ${destino} and status = 'aberto'`
  if (abertoOrigem && abertoDestino) {
    await tx`
      update lista_item set
        prioritario = prioritario or ${abertoOrigem.prioritario as boolean},
        nesta_ida = nesta_ida or ${abertoOrigem.nestaIda as boolean}
      where id = ${abertoDestino.id as number}
    `
    await tx`update lista_item set status = 'removido', resolvido_em = now() where id = ${abertoOrigem.id as number}`
  }
  await tx`update lista_item set item_id = ${destino} where item_id = ${origem}`
  // A embalagem habitual do destino prevalece; sem ela, herda a da origem.
  await tx`
    update item d set embalagem_qtd = o.embalagem_qtd, embalagem_unidade = o.embalagem_unidade
    from item o where d.id = ${destino} and o.id = ${origem} and d.embalagem_qtd is null
  `
  await tx`delete from item where id = ${origem}`
}

/** Todos os itens, para as sugestões ao digitar e o preço pré-preenchido no mercado. */
export async function montarItens(sql: Sql): Promise<ItemResumo[]> {
  const itens = await sql`
    select i.id, i.nome, i.categoria_id, i.unidade, i.embalagem_qtd, i.embalagem_unidade,
      (select count(*) from compra_item ci where ci.item_id = i.id) as compras,
      (select count(*) from compra_item ci where ci.item_id = i.id)
        + (select count(*) from lista_item li where li.item_id = i.id) as usos,
      coalesce((select array_agg(a.alias order by a.alias) from item_alias a where a.item_id = i.id), '{}') as aliases
    from item i order by i.nome
  `
  const refs = await referencias(sql)
  const quantidades = await ultimasQuantidades(sql)
  const precos = new Map<number, ItemResumo['precos']>()
  for (const [itemId, doItem] of refs) {
    const mapa: ItemResumo['precos'] = {}
    for (const { mercadoId, unidade: un, preco, quantidade, variante, data, embalagem } of doItem) {
      mapa[mercadoId] = { ...mapa[mercadoId], [un]: { preco, quantidade, variante, data, embalagem } }
    }
    precos.set(itemId, mapa)
  }
  return itens.map((i) => ({
    id: i.id as number,
    nome: i.nome as string,
    categoriaId: i.categoriaId as number,
    unidade: i.unidade as ItemResumo['unidade'],
    usos: Number(i.usos),
    compras: Number(i.compras),
    aliases: i.aliases as string[],
    embalagem: embalagemDe(i.embalagemQtd, i.embalagemUnidade),
    ultimaQuantidade: quantidades.get(i.id as number) ?? null,
    precos: precos.get(i.id as number) ?? {},
  }))
}

export async function montarCategorias(sql: Sql): Promise<Categoria[]> {
  return sql<Categoria[]>`
    select c.id, c.nome, c.ordem, count(i.id)::int8 as itens
    from categoria c left join item i on i.categoria_id = c.id
    group by c.id order by c.ordem, c.nome
  `
}
