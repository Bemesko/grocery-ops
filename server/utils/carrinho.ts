import type { Unidade } from '../../shared/types/api'
import type { Sql } from './db'

/** Campos de uma linha do carrinho, validados. Preços em centavos. */
export function lerLinhaCarrinho(corpo: Record<string, unknown> | undefined) {
  const un = unidade(corpo?.unidade)
  const quantidade = numero(corpo?.quantidade, 'quantidade', { positivo: true })
  const preco = inteiro(corpo?.precoUnitario, 'preço', { min: 0 })
  const precoCheio = inteiro(corpo?.precoCheio, 'preço cheio', { min: 0 })
  const variante = texto(corpo?.variante, 'variante', { max: 80 })
  if (quantidade !== null && Math.round(quantidade * 1000) / 1000 !== quantidade) {
    erro(400, 'quantidade com mais de 3 casas decimais')
  }
  const embalagem = embalagemEntrada(corpo?.embalagem)
  // Preço depois (#52): a linha entra com a estimativa e fica marcada até alguém informar.
  const precoPendente = booleano(corpo?.precoPendente, 'precoPendente') ?? false
  // Unidades de um item por kg (#51): só informativo, o total sai do peso.
  const unidades = inteiro(corpo?.unidades, 'unidades', { min: 1 })
  return { unidade: un, quantidade, preco, precoCheio, variante, embalagem, precoPendente, unidades }
}

/**
 * Preço estimado de um item sem preço informado: o último neste mercado e nesta unidade, senão o
 * de outro mercado, senão 0. Não vira referência (referencias() ignora linhas com preço pendente).
 */
export async function precoEstimado(sql: Sql, itemId: number, mercadoId: number, un: Unidade): Promise<number> {
  const refs = await referencias(sql)
  return referenciaPara(naUnidade(refs.get(itemId), un), mercadoId)?.preco ?? 0
}

export async function compraEditavel(sql: Sql, id: number) {
  const compra = await buscarCompra(sql, id)
  if (compra.status === 'cancelada') erro(409, 'Compra cancelada')
  return compra
}

function totalDaLinha(quantidade: number, preco: number): number {
  const total = totalItem(quantidade, preco)
  if (total > MAX_INT) erro(400, 'total da linha alto demais')
  return total
}

/**
 * Registra um item no carrinho (por id ou nome; nome novo cria o item). Se o item está
 * aberto na lista, a linha fica ligada a ele (da_lista); senão é "fora da lista".
 */
export async function registrarLinha(sql: Sql, compraId: number, corpo: Record<string, unknown> | undefined) {
  const linha = lerLinhaCarrinho(corpo)
  if (linha.preco === null && !linha.precoPendente) erro(400, 'preço é obrigatório')
  const compra = await compraEditavel(sql, compraId)
  const item = await resolverItem(sql, {
    itemId: inteiro(corpo?.itemId, 'itemId', { min: 1 }),
    nome: texto(corpo?.nome, 'nome', { max: 80 }),
    categoriaId: inteiro(corpo?.categoriaId, 'categoria', { min: 1 }),
    unidade: linha.unidade,
  })
  const un = linha.unidade ?? item.unidade
  const quantidade = linha.quantidade ?? 1
  // O app lembra a unidade usada por último (ex.: um item que passou a ser comprado a granel).
  if (un !== item.unidade) await sql`update item set unidade = ${un} where id = ${item.id}`
  // Embalagem só faz sentido por unidade; a primeira registrada vira a habitual do item.
  const embalagem = un === 'un' ? linha.embalagem : null
  if (embalagem) {
    await sql`
      update item set embalagem_qtd = ${embalagem.qtd}, embalagem_unidade = ${embalagem.unidade}
      where id = ${item.id} and embalagem_qtd is null
    `
  }
  const [naLista] = await sql`
    select li.id from lista_item li
    where li.item_id = ${item.id} and li.status = 'aberto'
      and not exists (select 1 from compra_item ci where ci.compra_id = ${compraId} and ci.lista_item_id = li.id)
  `
  // Sem preço (#52): entra com a estimativa (deste mercado, de outro, ou 0) e fica marcada.
  const preco = linha.precoPendente ? await precoEstimado(sql, item.id, compra.mercadoId, un) : linha.preco!
  const [criado] = await sql`
    insert into compra_item (compra_id, item_id, lista_item_id, variante, unidade, quantidade,
      preco_unitario_centavos, preco_cheio_centavos, da_lista, total_centavos, embalagem_qtd, embalagem_unidade,
      preco_pendente, unidades)
    values (${compraId}, ${item.id}, ${(naLista?.id as number) ?? null}, ${linha.variante}, ${un}, ${quantidade},
      ${preco}, ${linha.precoCheio}, ${Boolean(naLista)}, ${totalDaLinha(quantidade, preco)},
      ${embalagem?.qtd ?? null}, ${embalagem?.unidade ?? null},
      ${linha.precoPendente}, ${un === 'kg' ? linha.unidades : null})
    returning id
  `
  return { id: criado!.id as number, itemId: item.id, daLista: Boolean(naLista) }
}

export async function corrigirLinha(sql: Sql, compraId: number, linhaId: number, corpo: Record<string, unknown>) {
  const linha = lerLinhaCarrinho(corpo)
  const compra = await compraEditavel(sql, compraId)
  const [atual] = await sql`
    select item_id, unidade, quantidade, preco_unitario_centavos, preco_pendente from compra_item
    where id = ${linhaId} and compra_id = ${compraId}
  `
  if (!atual) erro(404, 'Item não está nesta compra')
  const un = linha.unidade ?? (atual.unidade as Unidade)
  const quantidade = linha.quantidade ?? (atual.quantidade as number)
  const mudaEmbalagem = 'embalagem' in corpo || un === 'kg'
  const embalagem = un === 'un' ? linha.embalagem : null
  // Informar um preço tira a marca de "sem preço"; marcar de novo volta para a estimativa.
  const pendente = 'precoPendente' in corpo ? linha.precoPendente : linha.preco !== null ? false : (atual.precoPendente as boolean)
  const preco =
    linha.preco !== null && !pendente
      ? linha.preco
      : pendente && (!(atual.precoPendente as boolean) || un !== atual.unidade)
        ? await precoEstimado(sql, atual.itemId as number, compra.mercadoId, un)
        : (atual.precoUnitarioCentavos as number)
  const unidades = un === 'kg' ? ('unidades' in corpo ? linha.unidades : sql`unidades`) : null
  await sql`
    update compra_item set
      unidade = ${un},
      quantidade = ${quantidade},
      preco_unitario_centavos = ${preco},
      preco_cheio_centavos = ${'precoCheio' in corpo ? linha.precoCheio : sql`preco_cheio_centavos`},
      variante = ${'variante' in corpo ? linha.variante : sql`variante`},
      embalagem_qtd = ${mudaEmbalagem ? (embalagem?.qtd ?? null) : sql`embalagem_qtd`},
      embalagem_unidade = ${mudaEmbalagem ? (embalagem?.unidade ?? null) : sql`embalagem_unidade`},
      total_centavos = ${totalDaLinha(quantidade, preco)},
      preco_pendente = ${pendente},
      unidades = ${unidades}
    where id = ${linhaId}
  `
}

export async function tirarLinha(sql: Sql, compraId: number, linhaId: number) {
  await compraEditavel(sql, compraId)
  await sql`delete from compra_item where id = ${linhaId} and compra_id = ${compraId}`
}
