import type { RespostaSugestoes } from '../../../shared/types/api'

// Itens que costumam ser comprados de tempos em tempos e estão perto de acabar (#19).
// `?horizonte=seguinte` olha até a ida depois da próxima: é o "Pode estar acabando" do Preparar ida (#99).
export default defineEventHandler(async (event): Promise<RespostaSugestoes> => {
  const h = getQuery(event).horizonte
  if (h !== undefined && h !== 'proxima' && h !== 'seguinte') erro(400, 'horizonte é proxima ou seguinte')
  const horizonte = h === 'seguinte' ? 'seguinte' : 'proxima'
  const sql = await useDb()
  return { sugestoes: await sugestoesDeRecompra(sql, hojeSP(), await diaPreferido(sql), horizonte) }
})
