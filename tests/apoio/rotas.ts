// As rotas da API, lidas da pasta server/api: rota nova entra sozinha no fuzz (tests/integracao/fuzz.test.ts).
import { readdirSync } from 'node:fs'
import { z } from 'zod'
import * as contrato from '../../shared/contratos/api.ts'

const PASTA = new URL('../../server/api/', import.meta.url)

export interface Rota {
  metodo: string
  /** Com os parâmetros como no Nuxt: /api/itens/[id]. */
  caminho: string
  /** Da raiz do repositório. */
  arquivo: string
}

export const rotas: Rota[] = readdirSync(PASTA, { recursive: true, encoding: 'utf8' })
  .filter((a) => a.endsWith('.ts'))
  .map((a) => {
    const [, caminho, metodo] = /^(.*)\.(get|post|put|patch|delete)\.ts$/.exec(a) ?? []
    if (!caminho || !metodo) throw new Error(`server/api/${a}: o nome do arquivo tem de dizer o método (ex.: index.get.ts)`)
    return { metodo: metodo.toUpperCase(), caminho: `/api/${caminho}`.replace(/\/index$/, ''), arquivo: `server/api/${a}` }
  })
  .sort((a, b) => `${a.caminho} ${a.metodo}`.localeCompare(`${b.caminho} ${b.metodo}`))

/** O contrato de cada GET. Todo GET tem um (regra `leituras-com-contrato`). */
export const LEITURAS: Record<string, z.ZodType> = {
  '/api/alexa': contrato.estadoAlexa,
  '/api/categorias': z.array(contrato.categoria),
  '/api/compras': z.array(contrato.compraNoHistorico),
  '/api/compras/[id]': contrato.resumoCompra,
  '/api/compras/[id]/nfce': contrato.conferenciaNota,
  '/api/compras/atual': contrato.respostaCompraAtual,
  '/api/configuracao': contrato.configuracao,
  '/api/gastos': contrato.gastos,
  '/api/importacao': z.array(contrato.importacao),
  '/api/itens': z.array(contrato.itemResumo),
  '/api/itens/[id]': contrato.itemDetalhe,
  '/api/lista': contrato.respostaLista,
  '/api/lista/sugestoes': contrato.respostaSugestoes,
  '/api/marmitas': contrato.marmitas,
  '/api/mercados': z.array(contrato.mercado),
  '/api/recargas': contrato.recargas,
  '/api/saldo': contrato.saldo,
  '/api/version': contrato.versao,
}
