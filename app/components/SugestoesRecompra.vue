<!--
  Itens que costumam voltar à lista e estão perto de acabar (#19), como chips no campo "adicionar"
  e no "Pode estar acabando" do Preparar ida (#99, com outro rótulo).
  Tocar no nome adiciona; o ✕ adia a sugestão (some por cerca de uma duração do item).
  Emite `adicionar` e `adiar` com o id do item; quem usa cuida das chamadas à API.
-->
<template>
  <section v-if="sugestoes.length" class="sugestoes-recompra" aria-label="Itens que costumam voltar à lista">
    <p class="suave rotulo">{{ rotulo }}</p>
    <ul class="chips">
      <li v-for="s in sugestoes" :key="s.itemId" class="sug-chip">
        <button
          type="button"
          class="sug-nome"
          :title="`Compra a cada ${s.duracaoDias} dias; a última foi ${depois(s.diasDesde)}`"
          @click="emit('adicionar', s.itemId)"
        >
          {{ s.nome }}
          <small>{{ depois(s.diasDesde) }}</small>
          <span class="sug-mais" aria-hidden="true">+</span>
        </button>
        <button type="button" class="sug-adiar" :aria-label="`Adiar ${s.nome}`" @click="emit('adiar', s.itemId)">✕</button>
      </li>
    </ul>
  </section>
</template>

<script setup lang="ts">
import type { Sugestao } from '../../shared/types/api'

withDefaults(defineProps<{ sugestoes: Sugestao[]; rotulo?: string }>(), { rotulo: 'Costumam voltar por esta época' })
const emit = defineEmits<{ adicionar: [itemId: number]; adiar: [itemId: number] }>()

const depois = (dias: number) => (dias === 0 ? 'hoje' : dias === 1 ? 'ontem' : `há ${dias} d`)
</script>

<style scoped>
.sugestoes-recompra {
  margin: 0.5rem 0 0.75rem;
}

.rotulo {
  margin: 0 0.25rem 0.35rem;
  font-size: 0.8rem;
}

.chips {
  list-style: none;
  margin: 0;
  padding: 0;
}

.sug-chip {
  display: flex;
  align-items: center;
  border: 1px solid var(--primaria);
  background: var(--primaria-clara);
  border-radius: 999px;
  overflow: hidden;
}

.sug-chip button {
  border: 0;
  background: none;
  color: var(--primaria-forte);
  min-height: 44px;
  border-radius: 0;
}

.sug-nome {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0 0.4rem 0 0.9rem;
  font-weight: 600;
}

.sug-nome small {
  font-weight: 400;
  opacity: 0.85;
}

.sug-mais {
  width: 1.8rem;
  height: 1.8rem;
  border-radius: 50%;
  background: var(--primaria);
  color: #fff;
  display: grid;
  place-items: center;
  font-size: 1.1rem;
  line-height: 1;
}

.sug-adiar {
  width: 44px;
  padding: 0;
  opacity: 0.7;
}
</style>
