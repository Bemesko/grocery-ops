import type { RespostaCompraAtual } from '../../../shared/types/api'

export default defineEventHandler(async (): Promise<RespostaCompraAtual> => montarCompraAtual(await useDb()))
