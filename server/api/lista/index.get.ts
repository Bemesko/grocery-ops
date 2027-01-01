import type { RespostaLista } from '../../../shared/types/api'

// A lista de compras.
export default defineEventHandler(async (): Promise<RespostaLista> => montarLista(await useDb()))
