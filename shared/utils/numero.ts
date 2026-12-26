// Leitura de número escrito por uma pessoa, numa nota ou num CSV. A escrita é a brasileira em todo
// lugar: vírgula decimal e ponto só de milhar (docs/produto-v1.md, "Valores").

const BRASILEIRO = /^-?(?:[1-9]\d{0,2}(?:\.\d{3})+|\d+)?(?:,\d+)?$/

/**
 * "1.234,56" → 1234.56; "1.500" → 1500. Ponto fora do lugar de milhar ("4.59") não é número: null,
 * para não virar 459 calado.
 */
export function parseNumero(texto: string | number | null | undefined): number | null {
  if (texto === null || texto === undefined) return null
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : null
  const s = texto.replace(/R\$/i, '').replace(/\s/g, '')
  if (!/\d/.test(s) || !BRASILEIRO.test(s)) return null
  return Number(s.replaceAll('.', '').replace(',', '.'))
}
