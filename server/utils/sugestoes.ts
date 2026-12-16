// Sugestões de recompra (#19): lê o histórico e aplica as contas de shared/utils/recompra.ts.
import type { Sugestao } from '../../shared/types/api'
import type { Embalagem } from '../../shared/utils/embalagem'
import type { Horizonte, Previsao } from '../../shared/utils/recompra'
import type { Sql } from './db'

/**
 * Previsão de recompra de cada item com histórico suficiente (`itemId` limita a um só).
 * A fonte são as compras finalizadas (inclusive as importadas por CSV ou NFC-e); a entrada do
 * item na lista só ajusta a antecedência, quando a compra veio da lista.
 */
export async function previsoes(sql: Sql, hoje: string, itemId?: number): Promise<Map<number, Previsao>> {
  const filtro = itemId ? sql`and ci.item_id = ${itemId}` : sql``
  const compras = await sql`
    select ci.item_id, c.data, ci.quantidade, ci.embalagem_qtd, ci.embalagem_unidade
    from compra_item ci join compra c on c.id = ci.compra_id
    where c.status = 'finalizada' ${filtro}
    order by ci.item_id, c.data
  `
  // Uma entrada na lista pode virar várias linhas da compra: conta uma vez.
  const entradas = await sql`
    select distinct on (li.id) ci.item_id, c.data, li.criado_em
    from lista_item li
    join compra_item ci on ci.lista_item_id = li.id
    join compra c on c.id = ci.compra_id
    where c.status = 'finalizada' and li.status = 'comprado' ${filtro}
    order by li.id, c.data
  `

  const linhasPorItem = new Map<number, { dia: string; quantidade: number; embalagem: Embalagem | null }[]>()
  for (const l of compras) {
    const lista = linhasPorItem.get(l.itemId as number) ?? []
    const unidade = l.embalagemUnidade as Embalagem['unidade'] | null
    lista.push({
      dia: l.data as string,
      quantidade: l.quantidade as number,
      embalagem: l.embalagemQtd && unidade ? { qtd: Number(l.embalagemQtd), unidade } : null,
    })
    linhasPorItem.set(l.itemId as number, lista)
  }
  const antecedenciasPorItem = new Map<number, number[]>()
  for (const e of entradas) {
    const lista = antecedenciasPorItem.get(e.itemId as number) ?? []
    lista.push(diasEntre(hojeSP(e.criadoEm as Date), e.data as string))
    antecedenciasPorItem.set(e.itemId as number, lista)
  }

  const mapa = new Map<number, Previsao>()
  for (const [id, linhas] of linhasPorItem) {
    const quantidades = quantidadesComparaveis(linhas)
    const previsao = preverRecompra({
      compras: linhas.map((l, i) => ({ dia: l.dia, quantidade: quantidades[i]! })),
      antecedencias: antecedenciasPorItem.get(id) ?? [],
      hoje,
    })
    if (previsao) mapa.set(id, previsao)
  }
  return mapa
}

/** Itens para sugerir agora: perto de acabar até a próxima ida, fora da lista e não adiados. */
export async function sugestoesDeRecompra(
  sql: Sql,
  hoje: string,
  diaPreferido: number,
  horizonte: Horizonte = 'proxima',
): Promise<Sugestao[]> {
  const ida = idaDoHorizonte(hoje, diaPreferido, horizonte)
  const prev = await previsoes(sql, hoje)
  if (!prev.size) return []
  const itens = await sql`
    select i.id, i.nome, i.categoria_id, i.sugestao_adiada_em, i.sugestao_adiada_ate
    from item i
    where i.id = any(${[...prev.keys()]})
      and not exists (select 1 from lista_item li where li.item_id = i.id and li.status = 'aberto')
  `
  return itens
    .flatMap((i) => {
      const p = prev.get(i.id as number)!
      const adiada = i.sugestaoAdiadaAte && (i.sugestaoAdiadaAte as string) > hoje && p.ultimaCompra <= (i.sugestaoAdiadaEm as string)
      if (adiada || !precisaSugerir(p, ida)) return []
      return [{ p, sugestao: {
        itemId: i.id as number,
        nome: i.nome as string,
        categoriaId: i.categoriaId as number,
        ultimaCompra: p.ultimaCompra,
        diasDesde: p.diasDesde,
        duracaoDias: Math.max(1, Math.round(p.duracaoDias)),
        compras: p.compras,
      } }]
    })
    .sort((a, b) => urgencia(b.p) - urgencia(a.p) || a.sugestao.nome.localeCompare(b.sugestao.nome, 'pt-BR'))
    .slice(0, MAX_SUGESTOES)
    .map((x) => x.sugestao)
}
