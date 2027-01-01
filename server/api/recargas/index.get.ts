// As recargas mensais e as extras.
export default defineEventHandler(async () => respostaRecargas(await useDb()))
