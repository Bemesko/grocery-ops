import type { ItemResumo } from '../../../shared/types/api'

// O catálogo de itens.
export default defineEventHandler(async (): Promise<ItemResumo[]> => montarItens(await useDb()))
