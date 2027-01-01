// A versão do app que está no ar.
export default defineEventHandler(() => ({
  version: useRuntimeConfig().appVersion,
}))
