// O processo responde. Liveness do Deployment, conferida também pelo CI (lib-app-ci do Bemesko/homelab).
export default defineEventHandler((event) => {
  setResponseHeader(event, 'content-type', 'text/plain')
  return 'ok'
})
