<!-- Lista e Mercado antes da primeira foto do servidor: carregando, ou nada guardado neste celular. -->
<template>
  <div v-if="aberto && conexao !== 'ok'" class="vazio">
    <p>
      Este celular ainda não tem a lista guardada.<br />
      Abra o app uma vez com conexão; depois ele funciona sem ela.
    </p>
    <button type="button" @click="sincronizar({ catalogo: true })">Tentar de novo</button>
  </div>
</template>

<script setup lang="ts">
const { aberto, conexao, sincronizar } = useOffline()
</script>
