import type { RespostaLista } from '../../../shared/types/api'

export default defineEventHandler(async (): Promise<RespostaLista> => montarLista(await useDb()))
