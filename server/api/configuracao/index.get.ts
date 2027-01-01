import type { Configuracao } from '../../../shared/types/api'

// O dia preferencial de ida ao mercado.
export default defineEventHandler(async (): Promise<Configuracao> => {
  const sql = await useDb()
  return { diaPreferido: await diaPreferido(sql) }
})
