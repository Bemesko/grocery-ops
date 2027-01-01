import type { RecargaMensal } from '../../../shared/utils/recargas'

// Altera uma recarga mensal. Mudar o valor ou o dia encerra a linha e abre outra, para o que já caiu não mudar.
export default defineEventHandler(async (event) => {
  const id = idDaRota(event)
  const corpo = await lerCorpo(event)
  const novoNome = texto(corpo.nome, 'nome', { max: 40 })
  const novoValor = valorRecarga(corpo.valor)
  const novoDia = diaRecarga(corpo.dia)
  const sql = await useDb()
  const hoje = hojeSP()
  await sql.begin(async (tx) => {
    const [r] = await tx<RecargaMensal[]>`
      select id, nome, valor_centavos as valor, dia, desde, ate from recarga where id = ${id} and ate is null for update
    `
    if (!r) erro(404, 'Recarga não encontrada')
    const nome = novoNome ?? r.nome
    const valor = novoValor ?? r.valor
    const dia = novoDia ?? r.dia
    // Só o nome mudou, ou a linha ainda não valeu nenhum dia inteiro: nada caiu por ela.
    if ((valor === r.valor && dia === r.dia) || r.desde >= hoje) {
      await tx`update recarga set nome = ${nome}, valor_centavos = ${valor}, dia = ${dia} where id = ${id}`
      return
    }
    // Se a deste mês já caiu, a nova começa no mês que vem: não cai duas vezes.
    const jaCaiu = ocorrencias(r, `${hoje.slice(0, 7)}-01`, hoje).length > 0
    const desde = jaCaiu ? somarDias(ultimoDiaDoMes(hoje), 1) : hoje
    await tx`update recarga set ate = ${jaCaiu ? ultimoDiaDoMes(hoje) : somarDias(hoje, -1)} where id = ${id}`
    await tx`insert into recarga (nome, valor_centavos, dia, desde) values (${nome}, ${valor}, ${dia}, ${desde})`
  })
  return respostaRecargas(sql)
})
