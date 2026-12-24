// Lê o que está guardado no celular ao abrir o app e insiste no envio enquanto houver pendência ou
// faltar conexão, em qualquer tela. Com tudo em dia, só Lista e Mercado consultam o servidor.
export default defineNuxtPlugin(() => {
  const { abrir, sincronizar, fila, conexao } = useOffline()
  abrir().then(() => {
    if (fila.value.length) sincronizar()
  })
  const insistir = () => {
    if (document.visibilityState === 'visible' && (fila.value.length || conexao.value !== 'ok')) sincronizar()
  }
  setInterval(insistir, 10_000)
  document.addEventListener('visibilitychange', insistir)
  window.addEventListener('online', insistir)
})
