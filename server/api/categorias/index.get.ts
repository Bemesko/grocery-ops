// As categorias, na ordem dos corredores.
export default defineEventHandler(async () => montarCategorias(await useDb()))
