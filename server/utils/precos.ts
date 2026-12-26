import type { CompraItem, PrecoReferencia } from '../../shared/types/api'
import type { Embalagem } from '../../shared/utils/embalagem'
import type { Sql } from './db'

export interface Referencia extends PrecoReferencia {
  itemId: number
  mercadoId: number
  finalizadaEm: Date
}

/**
 * Último preço de cada item em cada mercado, entre as compras finalizadas antes de
 * `antesDe` (todas, se omitido). Chave: `${itemId}:${mercadoId}`.
 */
export async function referencias(sql: Sql, antesDe?: Date): Promise<Map<string, Referencia>> {
  const linhas = await sql`
    select distinct on (ci.item_id, c.mercado_id)
      ci.item_id, c.mercado_id, ci.preco_unitario_centavos as preco, ci.quantidade, ci.variante,
      ci.embalagem_qtd, ci.embalagem_unidade, c.data, c.finalizada_em
    from compra_item ci join compra c on c.id = ci.compra_id
    where c.status = 'finalizada' and not ci.preco_pendente
      ${antesDe ? sql`and c.finalizada_em < ${antesDe}` : sql``}
    order by ci.item_id, c.mercado_id, c.finalizada_em desc, ci.id desc
  `
  const mapa = new Map<string, Referencia>()
  for (const { embalagemQtd, embalagemUnidade, ...l } of linhas) {
    mapa.set(`${l.itemId}:${l.mercadoId}`, { ...l, embalagem: embalagemDe(embalagemQtd, embalagemUnidade) } as Referencia)
  }
  return mapa
}

/** Quantidade comprada na última vez, em qualquer mercado. */
export async function ultimasQuantidades(sql: Sql): Promise<Map<number, number>> {
  const linhas = await sql`
    select distinct on (ci.item_id) ci.item_id, ci.quantidade
    from compra_item ci join compra c on c.id = ci.compra_id
    where c.status = 'finalizada'
    order by ci.item_id, c.finalizada_em desc, ci.id desc
  `
  return new Map(linhas.map((l) => [l.itemId as number, l.quantidade as number]))
}

/** Referências por item, para as contas de shared/utils/estimativas.ts. */
export function referenciasPorItem(refs: Map<string, Referencia>): Map<number, Referencia[]> {
  const mapa = new Map<number, Referencia[]>()
  for (const r of refs.values()) {
    const doItem = mapa.get(r.itemId)
    if (doItem) doItem.push(r)
    else mapa.set(r.itemId, [r])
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
      ci.variante, ci.embalagem_qtd, ci.embalagem_unidade, ci.da_lista, ci.total_centavos as total,
      ci.preco_pendente, ci.unidades
    from compra_item ci join item i on i.id = ci.item_id
    where ci.compra_id = ${compra.id}
    order by ci.id
  `
  const refs = referenciasPorItem(await referencias(sql, compra.finalizadaEm ?? undefined))
  const nomes = await nomesDosMercados(sql)
  return linhas.map(({ embalagemQtd, embalagemUnidade, ...l }) => {
    const embalagem = embalagemDe(embalagemQtd, embalagemUnidade)
    return {
      ...l,
      embalagem,
      variacao: variacaoDePreco(
        refs.get(l.itemId) ?? [],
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
