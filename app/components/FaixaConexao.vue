<!--
  Faixa fixa quando o servidor não responde, o banco está fora ou o login venceu. Em Lista e Mercado
  dá para continuar (#22): ela só diz que as mudanças estão guardadas. Nas outras telas, que
  dependem do servidor, recarrega o app quando ele volta, para buscarem os dados.
-->
<template>
  <div v-if="conexao === 'login'" class="faixa" :class="{ solta: funciona }" role="alert">
    <strong>Seu login venceu.</strong> {{ guardadas || 'Entre para atualizar os dados.' }}
    <a :href="entrar" class="acao">Entrar de novo</a>
  </div>
  <div v-else-if="conexao === 'fora'" class="faixa" :class="{ solta: funciona }" role="status">
    <strong>Sem conexão com o servidor.</strong>
    <template v-if="funciona"> Pode continuar. {{ guardadas }}</template>
    <template v-else> Esta tela precisa dele; Lista e Mercado continuam funcionando.</template>
  </div>
  <div v-else-if="outraCompra" class="faixa" :class="{ solta: funciona }" role="status">
    Há outra compra em andamento ({{ outraCompra }}). A sua fica neste celular e vai quando você finalizar ou a outra
    terminar.
  </div>
</template>

<script setup lang="ts">
const { conexao, fila, outraCompra } = useOffline()
const rota = useRoute()
const funciona = computed(() => rota.path === '/' || rota.path === '/mercado')
const entrar = computed(() => `/oauth2/start?rd=${encodeURIComponent(rota.fullPath)}`)
const guardadas = computed(() => {
  const n = fila.value.length
  if (!n) return ''
  return n === 1 ? '1 mudança guardada neste celular.' : `${n} mudanças guardadas neste celular.`
})

const falhouAqui = useFalhouSemServidor()
watch(() => rota.path, () => (falhouAqui.value = false))
watch(conexao, (agora) => {
  if (agora === 'ok' && falhouAqui.value && !funciona.value) reloadNuxtApp({ persistState: false })
})
</script>

<style scoped>
.faixa {
  position: sticky;
  top: 0;
  z-index: 30;
  background: var(--alerta-clara);
  color: var(--texto);
  border-bottom: 1px solid var(--alerta);
  padding: 0.5rem 1rem;
  font-size: 0.85rem;
  text-align: center;
}

/* No Mercado, o topo fixo é do painel com o total. */
.faixa.solta {
  position: static;
}

.acao {
  color: inherit;
  font-weight: 700;
  margin-left: 0.4rem;
}
</style>
