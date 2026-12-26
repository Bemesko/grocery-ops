<!-- Ajustes → Envio pendente (#22): o que ainda está só neste celular e o que o servidor não aceitou. -->
<template>
  <section v-if="fila.length || recusadas.length" id="envio">
    <h2>Envio pendente</h2>
    <div class="cartao">
      <p v-if="fila.length" class="suave">
        {{ fila.length }} {{ fila.length === 1 ? 'mudança' : 'mudanças' }} neste celular, à espera do servidor.
      </p>
      <template v-if="recusadas.length">
        <p>O servidor não aceitou:</p>
        <ul class="lista">
          <li v-for="r in recusadas" :key="r.id">
            <span class="cresce">
              {{ ROTULOS[r.op.tipo] }} {{ r.op.nome }}
              <span class="suave detalhe">{{ detalhe(r.op) }}{{ r.mensagem }}</span>
            </span>
            <button type="button" class="texto" :aria-label="`Descartar ${r.op.nome ?? ''}`" @click="descartar(r)">
              Descartar
            </button>
          </li>
        </ul>
        <button type="button" @click="tentarDeNovo">Tentar de novo</button>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import type { DadosLinha } from '../../shared/types/api'
import type { Operacao, TipoOperacao } from '../../shared/utils/offline'
import type { Recusada } from '../utils/armazem'

const { fila, recusadas, tentarDeNovo, descartarRecusada } = useOffline()

const ROTULOS: Record<TipoOperacao, string> = {
  'lista.adicionar': 'Pôr na lista:',
  'lista.alterar': 'Mudar na lista:',
  'lista.remover': 'Tirar da lista:',
  'lista.comprado': 'Marcar como comprado:',
  'lista.reabrir': 'Voltar para a lista:',
  'lista.selecionar': 'Seleção desta ida',
  'compra.comecar': 'Começar compra:',
  'compra.registrar': 'Registrar:',
  'compra.corrigir': 'Corrigir:',
  'compra.tirar': 'Tirar do carrinho:',
  'compra.finalizar': 'Finalizar compra:',
  'compra.cancelar': 'Cancelar compra:',
}

/** Quantidade e preço digitados, para poder registrar de outro jeito. */
function detalhe(op: Operacao) {
  if (op.tipo !== 'compra.registrar' && op.tipo !== 'compra.corrigir') return ''
  const d = op.corpo as DadosLinha | undefined
  if (!d) return ''
  const preco = d.precoUnitario === null ? 'sem preço' : formatarDinheiro(d.precoUnitario)
  return `${formatarQuantidade(d.quantidade, d.unidade)} × ${preco} · `
}

function descartar(r: Recusada) {
  if (confirm('Descartar esta mudança? Ela só existe neste celular.')) descartarRecusada(r.id)
}
</script>

<style scoped>
.lista {
  margin-bottom: 0.75rem;
}

.detalhe {
  display: block;
  font-size: 0.85rem;
}
</style>
