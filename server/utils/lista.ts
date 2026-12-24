import type { ListaItem, Mercado, RespostaLista } from '../../shared/types/api'
import type { Sql } from './db'

/** A lista aberta, com a estimativa de cada linha por mercado. */
export async function montarLista(sql: Sql): Promise<RespostaLista> {
  const itens = await sql`
    select li.id, li.item_id, i.nome, i.categoria_id, i.unidade, li.quantidade, li.prioritario,
      li.nesta_ida, li.criado_em, li.origem, li.variante
    from lista_item li join item i on i.id = li.item_id
    where li.status = 'aberto'
    order by li.prioritario desc, i.nome
  `
  const mercados = (await sql`select id, nome from mercado order by nome`) as unknown as Mercado[]
  const refs = referenciasPorItem(await referencias(sql))
  const quantidades = await ultimasQuantidades(sql)
  const habituais = await embalagensHabituais(sql)
  const [atual] = await sql`
    select c.id, c.mercado_id, m.nome as mercado
    from compra c join mercado m on m.id = c.mercado_id where c.status = 'em_andamento'
  `
  return {
    itens: itens.map((li) => {
      const itemId = li.itemId as number
      const qtd = quantidadeEstimada(li.quantidade as string | null, quantidades.get(itemId))
      return {
        ...(li as unknown as ListaItem),
        ...estimarPorMercado(refs.get(itemId) ?? [], qtd, habituais.get(itemId) ?? null),
      }
    }),
    mercados,
    budget: await baseBudget(sql),
    compraAtual: (atual as unknown as RespostaLista['compraAtual']) ?? null,
  }
}

/**
 * Põe um item na lista. Item já aberto não duplica (a quantidade nova, se vier, substitui).
 * Durante uma compra em andamento, o que entra já vai para "nesta ida"; `nestaIda` faz o mesmo
 * ao preparar a ida (#72), inclusive para um item que já estava na lista.
 */
export async function adicionarNaLista(
  sql: Sql,
  itemId: number,
  {
    quantidade = null,
    prioritario = false,
    origem = 'app',
    nestaIda = false,
    em = new Date(),
  }: {
    quantidade?: string | null
    prioritario?: boolean
    origem?: 'app' | 'alexa'
    nestaIda?: boolean
    em?: Date
  } = {},
): Promise<{ id: number; jaExistia: boolean }> {
  const [emAndamento] = await sql`select id from compra where status = 'em_andamento'`
  const [criado] = await sql`
    insert into lista_item (item_id, quantidade, prioritario, nesta_ida, origem, criado_em)
    values (${itemId}, ${quantidade}, ${prioritario}, ${Boolean(emAndamento) || nestaIda}, ${origem}, ${em})
    on conflict (item_id) where status = 'aberto' do nothing
    returning id
  `
  if (criado) return { id: criado.id as number, jaExistia: false }
  const [existente] = await sql`
    update lista_item set quantidade = coalesce(${quantidade}, quantidade), nesta_ida = nesta_ida or ${nestaIda}
    where item_id = ${itemId} and status = 'aberto' returning id
  `
  return { id: existente!.id as number, jaExistia: true }
}

/** Item (existente ou novo) na lista, a partir do corpo da requisição ou da operação. */
export async function adicionarDoCorpo(sql: Sql, corpo: Record<string, unknown> | undefined, em = new Date()) {
  const item = await resolverItem(sql, {
    itemId: inteiro(corpo?.itemId, 'itemId', { min: 1 }),
    nome: texto(corpo?.nome, 'nome', { max: 80 }),
    categoriaId: inteiro(corpo?.categoriaId, 'categoria', { min: 1 }),
    unidade: unidade(corpo?.unidade),
  })
  const linha = await adicionarNaLista(sql, item.id, {
    quantidade: texto(corpo?.quantidade, 'quantidade', { max: 40 }),
    prioritario: booleano(corpo?.prioritario, 'prioritario') ?? false,
    nestaIda: booleano(corpo?.nestaIda, 'nestaIda') ?? false,
    em,
  })
  return { id: linha.id, itemId: item.id, nome: item.nome, jaExistia: linha.jaExistia }
}

export async function alterarNaLista(sql: Sql, id: number, corpo: Record<string, unknown> | undefined) {
  const prioritario = booleano(corpo?.prioritario, 'prioritario')
  const nestaIda = booleano(corpo?.nestaIda, 'nestaIda')
  const mudaQuantidade = corpo && 'quantidade' in corpo
  const quantidade = texto(corpo?.quantidade, 'quantidade', { max: 40 })
  const mudaVariante = corpo && 'variante' in corpo
  const variante = texto(corpo?.variante, 'variante', { max: 80 })
  const [atualizado] = await sql`
    update lista_item set
      prioritario = coalesce(${prioritario}, prioritario),
      nesta_ida = coalesce(${nestaIda}, nesta_ida),
      quantidade = ${mudaQuantidade ? sql`${quantidade}` : sql`quantidade`},
      variante = ${mudaVariante ? sql`${variante}` : sql`variante`}
    where id = ${id} and status = 'aberto'
    returning id, prioritario, nesta_ida, quantidade, variante
  `
  if (!atualizado) erro(404, 'Item não está na lista')
  return atualizado
}

/** Tira da lista sem apagar: o histórico fica guardado. */
export async function removerDaLista(sql: Sql, id: number, em = new Date()) {
  await sql`update lista_item set status = 'removido', resolvido_em = ${em} where id = ${id} and status = 'aberto'`
}

/** "Comprado" sem registrar preço (ex.: comprado na padaria): sai da lista como comprado. */
export async function marcarCompradoNaLista(sql: Sql, id: number, em = new Date()) {
  await sql`
    update lista_item set status = 'comprado', nesta_ida = false, resolvido_em = ${em}
    where id = ${id} and status = 'aberto'
  `
}

/** Desfaz "tirar da lista" ou "comprado" (o toast de desfazer da lista). */
export async function reabrirNaLista(sql: Sql, id: number) {
  try {
    await sql`
      update lista_item set status = 'aberto', resolvido_em = null
      where id = ${id} and status in ('removido', 'comprado')
    `
  } catch (e) {
    if ((e as { code?: string }).code === '23505') erro(409, 'O item já foi anotado de novo')
    throw e
  }
}

/** Seleção "nesta ida" em lote: prioritarios | todos | nenhum. */
export async function selecionarNaLista(sql: Sql, modo: unknown) {
  if (modo === 'prioritarios') {
    await sql`update lista_item set nesta_ida = prioritario where status = 'aberto'`
  } else if (modo === 'todos' || modo === 'nenhum') {
    await sql`update lista_item set nesta_ida = ${modo === 'todos'} where status = 'aberto'`
  } else {
    erro(400, 'modo deve ser prioritarios, todos ou nenhum')
  }
}
