import type { CompraItem, PorUnidade, Unidade } from '../../shared/types/api'
import type { Embalagem } from '../../shared/utils/embalagem'
import type { ReferenciaMercado } from '../../shared/utils/estimativas'
import type { Sql } from './db'

export interface Referencia extends ReferenciaMercado {
  itemId: number
  finalizadaEm: Date
}

/**
 * Último preço de cada item em cada mercado e unidade, entre as compras finalizadas antes de
 * `antesDe` (todas, se omitido), por item. Quem usa escolhe a unidade com `naUnidade`: o preço da
 * unidade e o do kg não se comparam (#134).
 */
export async function referencias(sql: Sql, antesDe?: Date): Promise<Map<number, Referencia[]>> {
  const linhas = await sql`
    select distinct on (ci.item_id, c.mercado_id, ci.unidade)
      ci.item_id, c.mercado_id, ci.unidade, ci.preco_unitario_centavos as preco, ci.quantidade, ci.variante,
      ci.embalagem_qtd, ci.embalagem_unidade, c.data, c.finalizada_em
    from compra_item ci join compra c on c.id = ci.compra_id
    where c.status = 'finalizada' and not ci.preco_pendente
      ${antesDe ? sql`and c.finalizada_em < ${antesDe}` : sql``}
    order by ci.item_id, c.mercado_id, ci.unidade, c.finalizada_em desc, ci.id desc
  `
  const mapa = new Map<number, Referencia[]>()
  for (const { embalagemQtd, embalagemUnidade, ...l } of linhas) {
    const ref = { ...l, embalagem: embalagemDe(embalagemQtd, embalagemUnidade) } as Referencia
    const doItem = mapa.get(ref.itemId)
    if (doItem) doItem.push(ref)
    else mapa.set(ref.itemId, [ref])
  }
  return mapa
}

/** Quantidade comprada na última vez em cada unidade, em qualquer mercado. */
export async function ultimasQuantidades(sql: Sql): Promise<Map<number, PorUnidade<number>>> {
  const linhas = await sql`
    select distinct on (ci.item_id, ci.unidade) ci.item_id, ci.unidade, ci.quantidade
    from compra_item ci join compra c on c.id = ci.compra_id
    where c.status = 'finalizada'
    order by ci.item_id, ci.unidade, c.finalizada_em desc, ci.id desc
  `
  const mapa = new Map<number, PorUnidade<number>>()
  for (const l of linhas) {
    const itemId = l.itemId as number
    mapa.set(itemId, { ...mapa.get(itemId), [l.unidade as Unidade]: l.quantidade as number })
  }
  return mapa
}

export async function nomesDosMercados(sql: Sql): Promise<Map<number, string>> {
  const linhas = await sql`select id, nome from mercado`
  return new Map(linhas.map((l) => [l.id as number, l.nome as string]))
}

interface LinhaDaCompra extends Omit<CompraItem, 'embalagem' | 'variacao'> {
  embalagemQtd: number | null
  embalagemUnidade: string | null
}

/** Itens de uma compra, com a variação de preço em relação às compras anteriores a ela. */
export async function itensDaCompra(
  sql: Sql,
  compra: { id: number; mercadoId: number; finalizadaEm: Date | null },
): Promise<CompraItem[]> {
  const linhas = await sql<LinhaDaCompra[]>`
    select ci.id, ci.item_id, i.nome, i.categoria_id, ci.unidade, ci.quantidade,
      ci.preco_unitario_centavos as preco_unitario, ci.preco_cheio_centavos as preco_cheio,
      ci.variante, ci.embalagem_qtd, ci.embalagem_unidade, ci.da_lista, ci.lista_item_id, ci.total_centavos as total,
      ci.preco_pendente, ci.unidades
    from compra_item ci join item i on i.id = ci.item_id
    where ci.compra_id = ${compra.id}
    order by ci.id
  `
  const refs = await referencias(sql, compra.finalizadaEm ?? undefined)
  const nomes = await nomesDosMercados(sql)
  return linhas.map(({ embalagemQtd, embalagemUnidade, ...l }) => {
    const embalagem = embalagemDe(embalagemQtd, embalagemUnidade)
    return {
      ...l,
      embalagem,
      variacao: variacaoDePreco(
        naUnidade(refs.get(l.itemId), l.unidade),
        nomes,
        compra.mercadoId,
        l.precoUnitario,
        embalagem,
        l.variante,
      ),
    }
  })
}

/** Embalagem habitual de cada item (só os que têm). */
export async function embalagensHabituais(sql: Sql): Promise<Map<number, Embalagem>> {
  const linhas = await sql`select id, embalagem_qtd, embalagem_unidade from item where embalagem_qtd is not null`
  return new Map(linhas.map((l) => [l.id as number, embalagemDe(l.embalagemQtd, l.embalagemUnidade)!]))
}
