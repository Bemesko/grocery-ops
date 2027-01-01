// Os pagamentos de marmitas e a reserva do mês.
export default defineEventHandler(async () => respostaMarmitas(await useDb()))
