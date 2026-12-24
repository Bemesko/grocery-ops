import type { ItemResumo } from '../../../shared/types/api'

export default defineEventHandler(async (): Promise<ItemResumo[]> => montarItens(await useDb()))
