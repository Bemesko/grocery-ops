<template>
  <main class="pagina">
    <header class="cabecalho">
      <NuxtLink to="/compras" class="suave">← Compras</NuxtLink>
      <OlhoValores />
    </header>

    <template v-if="r">
      <h1>{{ r.compra.mercado }} · {{ dataLonga(r.compra.data) }}</h1>
      <p class="suave">
        {{ r.itens.length }} itens
        <template v-if="r.compra.origem === 'importacao'"> · importada</template>
        <template v-else-if="r.compra.origem === 'nfce'"> · pela nota fiscal</template>
      </p>

      <div class="cartao destaque">
        <div class="linha">
          <span class="cresce">Total{{ r.compra.totalNota !== null ? ' da nota' : '' }}</span>
          <strong class="num grande">{{ formatarDinheiro(r.compra.total) }}</strong>
        </div>
        <div v-if="r.divergencia !== null" class="linha suave">
          <span class="cresce">Itens: {{ formatarDinheiro(r.compra.totalItens) }}</span>
          <span :class="Math.abs(r.divergencia) <= 0.05 ? 'ok' : 'ruim'">
            {{ r.divergencia >= 0 ? '+' : '' }}{{ formatarPercentual(r.divergencia, 1) }}
            {{ Math.abs(r.divergencia) <= 0.05 ? '✓' : '— confira' }}
          </span>
        </div>
        <div v-if="projecao" class="linha suave">
          <span class="cresce">Orçamento da semana</span>
          <span :class="projecao.restante < 0 ? 'ruim' : 'ok'" class="num">
            {{ projecao.restante < 0 ? 'passou' : 'sobrou' }} {{ formatarDinheiro(Math.abs(projecao.restante)) }}
          </span>
        </div>
        <p v-if="projecao && projecao.restante < 0 && projecao.proximasSemanas !== null" class="aviso alerta">
          Próximas semanas: {{ formatarDinheiro(projecao.proximasSemanas) }} cada
          (era {{ formatarDinheiro(projecao.semanalNormal) }}).
        </p>
      </div>

      <ConferenciaNota :compra-id="id" :anotados="r.itens" @mudou="carregar" />

      <template v-if="porCategoria.length">
        <h2>Por categoria</h2>
        <ul class="lista categorias">
          <li v-for="c in porCategoria" :key="c.categoria">
            <span class="linha">
              <span class="cresce">{{ c.categoria }}</span>
              <span class="suave num">{{ formatarPercentual(c.total / Math.max(1, r.compra.total)) }}</span>
              <span class="num">{{ formatarDinheiro(c.total) }}</span>
            </span>
            <span class="barra"><span :style="{ width: `${Math.max(0, c.total / maiorCategoria) * 100}%` }" /></span>
          </li>
        </ul>
      </template>

      <template v-if="r.topItens.length">
        <h2>O que mais pesou</h2>
        <ul class="lista">
          <li v-for="i in r.topItens" :key="i.id">
            <span class="cresce">{{ i.nome }}</span>
            <span class="suave num">{{ formatarPercentual(i.total / Math.max(1, r.compra.totalItens)) }}</span>
            <span class="num">{{ formatarDinheiro(i.total) }}</span>
          </li>
        </ul>
      </template>

      <template v-if="r.foraDaLista.quantidade">
        <h2>Fora da lista</h2>
        <p class="aviso alerta">
          {{ r.foraDaLista.quantidade }} {{ r.foraDaLista.quantidade === 1 ? 'item' : 'itens' }} que não estavam na lista:
          <strong class="num">{{ formatarDinheiro(r.foraDaLista.total) }}</strong>
          ({{ formatarPercentual(r.foraDaLista.total / Math.max(1, r.compra.totalItens)) }} da compra)
        </p>
      </template>

      <template v-if="r.altas.length || r.baixas.length">
        <h2>Preços que mudaram</h2>
        <ul class="lista">
          <li v-for="i in [...r.altas, ...r.baixas]" :key="i.id">
            <span class="cresce">
              {{ i.nome }}
              <SeloVariacao :variacao="i.variacao" class="selos-linha" />
            </span>
            <span class="suave num">{{ formatarDinheiro(i.variacao!.anterior) }}{{ i.variacao!.porConteudo }} →</span>
            <span class="num">{{ formatarDinheiro(precoComparado(i)) }}{{ i.variacao!.porConteudo }}</span>
          </li>
        </ul>
      </template>

      <h2>Itens</h2>
      <p class="suave">Toque num item para corrigir preço ou quantidade.</p>
      <ul class="lista">
        <li v-for="i in r.itens" :key="i.id" class="clicavel" @click="editar(i)">
          <span class="cresce">
            {{ i.nome }}
            <span class="suave">
              · <template v-if="i.unidades">{{ i.unidades }} un · </template>{{ formatarQuantidade(i.quantidade, i.unidade) }}<template v-if="i.embalagem"> de {{ formatarEmbalagem(i.embalagem) }}</template> × {{ formatarDinheiro(i.precoUnitario) }}
              <template v-if="i.variante"> · {{ i.variante }}</template>
              <span v-if="i.precoPendente" class="selo sem-preco">sem preço</span>
            </span>
            <span v-if="i.daLista === false" class="selo neutro">fora da lista</span>
          </span>
          <span class="num">{{ formatarDinheiro(i.total) }}</span>
        </li>
      </ul>

      <h2>Total da nota</h2>
      <form class="linha" @submit.prevent="salvarNota">
        <CampoValor v-model="notaTexto" class="cresce" placeholder="0,00" aria-label="Total da nota" />
        <button type="submit">Salvar</button>
      </form>

      <button v-if="r.compra.status !== 'em_andamento'" type="button" class="botao excluir" @click="excluir">
        Excluir compra
      </button>

      <FolhaPreco
        v-if="editando"
        :key="editando.id"
        :titulo="editando.nome"
        :unidade="editando.unidade"
        :inicial="editando"
        :salvando="salvando"
        @fechar="editando = null"
        @salvar="salvarLinha"
        @remover="removerLinha"
      />
    </template>
  </main>
</template>

<script setup lang="ts">
import type { CompraItem, DadosLinha, ResumoCompra } from '../../../shared/types/api'

const rota = useRoute()
const id = Number(rota.params.id)
const r = ref<ResumoCompra | null>(null)
const editando = ref<CompraItem | null>(null)
const notaTexto = ref('')

async function carregar() {
  const resposta = await tentar(() => $fetch<ResumoCompra>(`/api/compras/${id}`))
  if (resposta) {
    r.value = resposta
    notaTexto.value = dinheiroParaCampo(resposta.compra.totalNota)
  }
}
onMounted(carregar)

const projecao = computed(() => (r.value?.budget ? projetarBudget(r.value.budget) : null))

// #54: distribuição da compra por categoria; a diferença da nota (#48) fica numa linha própria.
const { categorias, nome: nomeCategoria, recarregar: recarregarCategorias } = useCategorias()
onMounted(() => {
  if (!categorias.value.length) recarregarCategorias().catch(() => {})
})
const porCategoria = computed(() => {
  if (!r.value) return []
  const somas = new Map<number, number>()
  for (const i of r.value.itens) somas.set(i.categoriaId, (somas.get(i.categoriaId) ?? 0) + i.total)
  const linhas = [...somas.entries()]
    .map(([id, total]) => ({ categoria: nomeCategoria.value.get(id) ?? 'Outros', total }))
    .sort((a, b) => b.total - a.total)
  const diferenca = r.value.compra.total - r.value.compra.totalItens
  if (diferenca) linhas.push({ categoria: 'Diferença da nota', total: diferenca })
  return linhas
})
const maiorCategoria = computed(() => Math.max(1, ...porCategoria.value.map((c) => c.total)))

function dataLonga(dia: string) {
  return new Date(`${dia}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })
}

function editar(i: CompraItem) {
  editando.value = i
}

// #111: um envio por vez; toques repetidos enquanto o primeiro não volta são ignorados.
const salvando = ref(false)

async function salvarLinha(d: DadosLinha) {
  const linha = editando.value
  if (salvando.value || !linha) return
  const { categoriaId: _c, ...corpo } = d
  salvando.value = true
  let ok
  try {
    ok = await tentar(() => $fetch(`/api/compras/${id}/itens/${linha.id}`, { method: 'PATCH', body: corpo }))
  } finally {
    salvando.value = false
  }
  if (!ok) return
  editando.value = null
  await carregar()
}

async function removerLinha() {
  const linha = editando.value
  if (salvando.value || !linha || !confirm(`Tirar ${linha.nome} desta compra?`)) return
  salvando.value = true
  try {
    await tentar(() => $fetch(`/api/compras/${id}/itens/${linha.id}`, { method: 'DELETE' }))
  } finally {
    salvando.value = false
  }
  editando.value = null
  await carregar()
}

async function salvarNota() {
  const totalNota = parseDinheiro(notaTexto.value)
  const resposta = await tentar(() =>
    $fetch<ResumoCompra>(`/api/compras/${id}`, { method: 'PATCH', body: { totalNota } }),
  )
  if (resposta) {
    r.value = resposta
    avisar('Total da nota salvo')
  }
}

async function excluir() {
  const c = r.value?.compra
  if (!c) return
  const quando = new Date(`${c.data}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  if (!confirm(`Excluir a compra de ${c.mercado} em ${quando}? Os itens e a nota dela somem; a lista não muda. Não dá para desfazer.`)) {
    return
  }
  const ok = await tentar(() => $fetch(`/api/compras/${id}`, { method: 'DELETE' }))
  if (!ok) return
  avisar('Compra excluída')
  await navigateTo('/compras', { replace: true })
}

/** Preço atual na mesma base da variação: por kg/L/un quando as embalagens diferem. */
function precoComparado(i: CompraItem) {
  return i.variacao?.porConteudo && i.embalagem ? precoBase(i.precoUnitario, i.embalagem) : i.precoUnitario
}
</script>

<style scoped>
h1 {
  font-size: 1.25rem;
}

.destaque {
  display: grid;
  gap: 0.35rem;
}

.grande {
  font-size: 1.5rem;
}

.cresce {
  flex: 1;
  min-width: 0;
}

.clicavel {
  cursor: pointer;
}

.categorias li {
  display: grid;
  gap: 0.3rem;
}

.sem-preco {
  margin-left: 0.3rem;
  background: transparent;
  color: var(--alerta);
  border: 1px solid var(--alerta);
}
.excluir {
  margin-top: 2rem;
  width: 100%;
  color: var(--perigo);
}

.selos-linha {
  margin-top: 0.2rem;
}
</style>
