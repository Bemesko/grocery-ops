import type { Compra, CompraItem, PendenteMercado, RespostaCompraAtual, ResumoCompra } from '../../shared/types/api'
import type { Sql } from './db'

export interface CompraBanco extends Compra {
  finalizadaEm: Date | null
}

export async function buscarCompra(sql: Sql, id: number): Promise<CompraBanco> {
  const [compra] = await sql`
    select c.id, c.mercado_id, m.nome as mercado, c.status, c.data, c.origem,
      c.total_nota_centavos as total_nota, c.finalizada_em,
      ct.total, ct.itens as total_itens
    from compra c join mercado m on m.id = c.mercado_id join compra_total ct on ct.compra_id = c.id
    where c.id = ${id}
  `
  if (!compra) erro(404, 'Compra não encontrada')
  return compra as unknown as CompraBanco
}

export async function compraEmAndamento(sql: Sql): Promise<CompraBanco | null> {
  const [atual] = await sql`select id from compra where status = 'em_andamento'`
  return atual ? buscarCompra(sql, atual.id as number) : null
}

/** Resumo exibido ao fechar a compra e no histórico. */
export async function resumoCompra(sql: Sql, id: number): Promise<ResumoCompra> {
  const compra = await buscarCompra(sql, id)
  const itens = await itensDaCompra(sql, compra)
  const porValor = [...itens].sort((a, b) => b.total - a.total)
  const comVariacao = itens.filter((i) => i.variacao && Math.abs(i.variacao.percentual) >= 0.01)
  const pct = (i: CompraItem) => i.variacao!.percentual
  const fora = itens.filter((i) => i.daLista === false)
  const { finalizadaEm: _f, ...semData } = compra
  // O budget só faz sentido para compras do período atual (o saldo é o de hoje).
  const budgetHoje = await baseBudget(sql)
  const doPeriodo = budgetHoje.configurado && compra.data >= budgetHoje.inicio && compra.data <= budgetHoje.fim
  return {
    compra: semData,
    itens,
    budget: compra.status === 'finalizada' && doPeriodo ? budgetHoje : null,
    topItens: porValor.slice(0, 5),
    foraDaLista: { quantidade: fora.length, total: fora.reduce((s, i) => s + i.total, 0) },
    altas: comVariacao.filter((i) => pct(i) > 0).sort((a, b) => pct(b) - pct(a)).slice(0, 3),
    baixas: comVariacao.filter((i) => pct(i) < 0).sort((a, b) => pct(a) - pct(b)).slice(0, 3),
    divergencia: compra.totalNota && itens.length ? (compra.totalItens - compra.totalNota) / compra.totalNota : null,
  }
}

/** Tela do mercado: carrinho, itens da lista ainda não pegos e a base do budget. */
export async function montarCompraAtual(sql: Sql): Promise<RespostaCompraAtual> {
  const budget = await baseBudget(sql)
  const compra = await compraEmAndamento(sql)
  if (!compra) return { compra: null, itens: [], pendentes: [], budget }
  const itens = await itensDaCompra(sql, compra)
  const listaNoCarrinho = await sql`
    select lista_item_id from compra_item where compra_id = ${compra.id} and lista_item_id is not null
  `
  const jaPegos = new Set(listaNoCarrinho.map((l) => l.listaItemId as number))
  const lista = await sql`
    select li.id as lista_item_id, li.item_id, i.nome, i.categoria_id, i.unidade, li.quantidade,
      li.prioritario, li.nesta_ida, li.variante
    from lista_item li join item i on i.id = li.item_id
    where li.status = 'aberto'
    order by li.prioritario desc, i.nome
  `
  const refs = referenciasPorItem(await referencias(sql))
  const quantidades = await ultimasQuantidades(sql)
  const habituais = await embalagensHabituais(sql)
  const pendentes = lista
    .filter((l) => !jaPegos.has(l.listaItemId as number))
    .map((l) => {
      const itemId = l.itemId as number
      const qtd = quantidadeEstimada(l.quantidade as string | null, quantidades.get(itemId))
      return {
        ...(l as unknown as PendenteMercado),
        ...estimarNoMercado(refs.get(itemId) ?? [], compra.mercadoId, qtd, habituais.get(itemId) ?? null),
      }
    })
  const { finalizadaEm: _f, ...semData } = compra
  return { compra: semData, itens, pendentes, budget }
}

/** Já existe uma compra em andamento (índice único `compra_uma_em_andamento`). */
export const ehOutraEmAndamento = (e: unknown) =>
  (e as { constraint_name?: string }).constraint_name === 'compra_uma_em_andamento'

/**
 * Começa uma compra. `levarTudo` (ou nada selecionado) marca a lista inteira "nesta ida".
 * `encerrada`: a compra foi feita sem conexão e já terminou, mas há outra em andamento. Entra
 * direto como finalizada, sem tocar na seleção da outra; finalizarCompra completa os dados.
 */
export async function comecarCompra(
  tx: Sql,
  corpo: Record<string, unknown> | undefined,
  { em = new Date(), encerrada = false } = {},
): Promise<number> {
  const mercadoId = inteiro(corpo?.mercadoId, 'mercado', { obrigatorio: true, min: 1 })!
  const levarTudo = booleano(corpo?.levarTudo, 'levarTudo') ?? false
  const [mercado] = await tx`select id from mercado where id = ${mercadoId}`
  if (!mercado) erro(404, 'Mercado não encontrado')
  const [compra] = await tx`
    insert into compra (mercado_id, data, iniciada_em, status, finalizada_em)
    values (${mercadoId}, ${hojeSP(em)}, ${em}, ${encerrada ? 'finalizada' : 'em_andamento'}, ${encerrada ? em : null})
    returning id
  `
  if (!encerrada) {
    const [selecionados] = await tx`select count(*)::int8 as n from lista_item where status = 'aberto' and nesta_ida`
    if (levarTudo || (selecionados!.n as number) === 0) {
      await tx`update lista_item set nesta_ida = true where status = 'aberto'`
    }
  }
  return compra!.id as number
}

/** Fecha a compra: itens pegos saem da lista, a seleção "nesta ida" é limpa. */
export async function finalizarCompra(
  tx: Sql,
  id: number,
  corpo: Record<string, unknown> | undefined,
  { em = new Date(), encerrada = false } = {},
) {
  const totalNota = inteiro(corpo?.totalNota, 'total da nota', { min: 1 })
  await buscarCompra(tx, id)
  // Sem total informado, vale o da nota já lida (#125). O status no where recusa a repetição (#135).
  const [mudou] = await tx`
    update compra set status = 'finalizada', finalizada_em = ${em}, data = ${hojeSP(em)},
      total_nota_centavos = coalesce(${totalNota}, total_nota_centavos)
    where id = ${id} and status = ${encerrada ? 'finalizada' : 'em_andamento'}
    returning id
  `
  if (!mudou) erro(409, 'A compra não está em andamento')
  await tx`
    update lista_item set status = 'comprado', resolvido_em = ${em}, nesta_ida = false
    where status = 'aberto'
      and id in (select lista_item_id from compra_item where compra_id = ${id} and lista_item_id is not null)
  `
  if (!encerrada) await tx`update lista_item set nesta_ida = false where status = 'aberto'`
}

/** Desiste da compra em andamento. A lista não muda. */
export async function cancelarCompra(tx: Sql, id: number, { em = new Date(), encerrada = false } = {}) {
  await buscarCompra(tx, id)
  const [mudou] = await tx`
    update compra set status = 'cancelada', finalizada_em = ${em}
    where id = ${id} and status = ${encerrada ? 'finalizada' : 'em_andamento'}
    returning id
  `
  if (!mudou) erro(409, 'A compra não está em andamento')
}

/** Métricas e log de uma compra que acabou de ser finalizada. */
export function anotarFinalizada(resumo: ResumoCompra) {
  const { compra } = resumo
  const atributos = { 'grocery.market': compra.mercado }
  metricas.comprasFinalizadas.add(1, atributos)
  metricas.valorCompra.record(compra.total / 100, atributos)
  log('info', 'compra finalizada', { compra_id: compra.id, total_centavos: compra.total, itens: resumo.itens.length })
}
