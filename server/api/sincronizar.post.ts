import type { RespostaSincronizacao } from '../../shared/utils/offline'

// Lista e Mercado (#22): recebe as operações guardadas no celular e devolve o estado do servidor já
// com elas. Sem operações, é a atualização periódica da tela. O catálogo só vai quando pedido, ou
// quando as operações o mudam (item novo, compra finalizada).
export default defineEventHandler(async (event): Promise<RespostaSincronizacao> => {
  const corpo = await readBody(event)
  const ops = lerOperacoes(corpo)
  const sql = await useDb()
  try {
    const resultados = await aplicarOperacoes(sql, ops)
    const mudouCatalogo = ops.some((o) => o.tipo === 'compra.finalizar' || o.corpo?.nome)
    return {
      resultados,
      lista: await montarLista(sql),
      atual: await montarCompraAtual(sql),
      catalogo: corpo?.catalogo === true || mudouCatalogo ? await montarCatalogo(sql) : null,
    }
  } catch (e) {
    if (ehFalhaDeConexao(e)) throw erroSemBanco()
    throw e
  }
})
