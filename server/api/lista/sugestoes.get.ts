import type { RespostaSugestoes } from '../../../shared/types/api'

// Itens que costumam ser comprados de tempos em tempos e estão perto de acabar (#19).
export default defineEventHandler(async (): Promise<RespostaSugestoes> => {
  const sql = await useDb()
  return { sugestoes: await sugestoesDeRecompra(sql, hojeSP(), await diaPreferido(sql)) }
})
