import type { RespostaCompraAtual } from '../../../shared/types/api'

// A compra em andamento, se houver.
export default defineEventHandler(async (): Promise<RespostaCompraAtual> => montarCompraAtual(await useDb()))
