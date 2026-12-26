// Estimativas de preço e variação (docs/produto-v1.md, "Estimativas"). Usadas pelo servidor e pelo
// celular sem conexão (shared/utils/offline.ts): os dois precisam chegar ao mesmo número.
import type { PrecoReferencia, Variacao } from '../types/api.ts'
import {
  baseDe,
  detectarReduflacao,
  mesmaBase,
  mesmoConteudo,
  precoBase,
  precoNaEmbalagem,
  rotuloBase,
  type Embalagem,
} from './embalagem.ts'
import { normalizarNome, quantidadeDoTexto, totalItem } from './texto.ts'

/** Último preço de um item num mercado. O celular só conhece o dia; o servidor, o instante. */
export interface ReferenciaMercado extends PrecoReferencia {
  mercadoId: number
  finalizadaEm?: Date
}

const instante = (r: ReferenciaMercado) => r.finalizadaEm?.getTime() ?? Date.parse(`${r.data}T12:00:00Z`)

function maisRecente(refs: ReferenciaMercado[]): ReferenciaMercado | null {
  let melhor: ReferenciaMercado | null = null
  for (const r of refs) if (!melhor || instante(r) > instante(melhor)) melhor = r
  return melhor
}

/** Referências de um item a partir do `precos` de ItemResumo (chave = id do mercado). */
export function referenciasDoItem(precos: Record<string, PrecoReferencia> | undefined): ReferenciaMercado[] {
  return Object.entries(precos ?? {}).map(([mercadoId, p]) => ({ ...p, mercadoId: Number(mercadoId) }))
}

/** Quantidade usada nas estimativas: a da lista, na unidade do item; senão a última comprada; senão 1. */
export function quantidadeEstimada(textoLista: string | null, ultima: number | null | undefined, unidade: 'un' | 'kg'): number {
  return quantidadeDoTexto(textoLista, unidade) ?? ultima ?? 1
}

/** A referência deste mercado, senão a mais recente de outro. */
export function referenciaPara(refs: ReferenciaMercado[], mercadoId: number): ReferenciaMercado | null {
  return refs.find((r) => r.mercadoId === mercadoId) ?? maisRecente(refs)
}

/**
 * Estimativa de uma linha da lista em cada mercado (#12): pacotes de tamanhos diferentes são
 * levados para a mesma embalagem, a habitual do item ou, sem ela, a da compra mais recente.
 */
export function estimarPorMercado(
  refs: ReferenciaMercado[],
  quantidade: number,
  habitual: Embalagem | null,
): { estimativas: Record<string, number>; porConteudo: number[] } {
  const base = habitual ?? maisRecente(refs.filter((r) => r.embalagem))?.embalagem ?? null
  const estimativas: Record<string, number> = {}
  const porConteudo: number[] = []
  for (const r of refs) {
    estimativas[r.mercadoId] = totalItem(quantidade, precoNaEmbalagem(r.preco, r.embalagem, base))
    if (r.embalagem && base && mesmaBase(r.embalagem, base) && !mesmoConteudo(r.embalagem, base)) {
      porConteudo.push(r.mercadoId)
    }
  }
  return { estimativas, porConteudo }
}

/** Estimativa de um pendente na tela do mercado. */
export function estimarNoMercado(
  refs: ReferenciaMercado[],
  mercadoId: number,
  quantidade: number,
  habitual: Embalagem | null,
): { estimativa: number | null; estimativaOutroMercado: boolean } {
  const ref = referenciaPara(refs, mercadoId)
  return {
    estimativa: ref ? totalItem(quantidade, precoNaEmbalagem(ref.preco, ref.embalagem, habitual)) : null,
    estimativaOutroMercado: Boolean(ref) && ref!.mercadoId !== mercadoId,
  }
}

/**
 * ↑↓ do preço em relação à compra anterior do item (no mesmo mercado; sem histórico nele,
 * no outro). Com embalagens de tamanhos diferentes, compara o preço por kg/L/un e aponta
 * reduflação.
 */
export function variacaoDePreco(
  refs: ReferenciaMercado[],
  nomesMercados: Map<number, string>,
  mercadoId: number,
  preco: number,
  embalagem: Embalagem | null = null,
  variante: string | null = null,
): Variacao | null {
  const ref = referenciaPara(refs, mercadoId)
  if (!ref || ref.preco === 0) return null
  let anterior = ref.preco
  let atual = preco
  let porConteudo: string | null = null
  if (embalagem && ref.embalagem && mesmaBase(embalagem, ref.embalagem) && !mesmoConteudo(embalagem, ref.embalagem)) {
    anterior = precoBase(ref.preco, ref.embalagem)
    atual = precoBase(preco, embalagem)
    porConteudo = rotuloBase(baseDe(embalagem.unidade))
  }
  // Marcas diferentes não são o mesmo produto: aí não dá para falar em reduflação.
  const mesmaVariante = !variante || !ref.variante || normalizarNome(variante) === normalizarNome(ref.variante)
  return {
    anterior,
    percentual: (atual - anterior) / anterior,
    outroMercado: ref.mercadoId === mercadoId ? null : (nomesMercados.get(ref.mercadoId) ?? null),
    porConteudo,
    reduflacao: mesmaVariante ? detectarReduflacao(ref, { preco, embalagem }) : null,
  }
}
