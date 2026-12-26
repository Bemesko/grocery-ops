<template>
  <main class="pagina">
    <SemDados v-if="!dados" />
    <template v-else-if="!compra">
      <header class="cabecalho">
        <h1>Mercado</h1>
        <OlhoValores />
      </header>
      <!-- Finalizada sem conexão (#22): o resumo completo abre quando o servidor receber. -->
      <section v-for="f in fechadas" :key="f.id" class="cartao fechada">
        <div class="linha">
          <strong class="cresce">✓ {{ f.mercado }}</strong>
          <strong class="num total">{{ formatarDinheiro(f.total) }}</strong>
        </div>
        <p class="suave">
          {{ f.itens }} {{ f.itens === 1 ? 'item' : 'itens' }}<template v-if="f.foraDaLista">, {{ f.foraDaLista }} fora da lista</template>
          <template v-if="f.budget.configurado">
            · {{ restanteDepois(f.budget) >= 0 ? 'resta na semana' : 'passou da semana em' }}
            {{ formatarDinheiro(Math.abs(restanteDepois(f.budget))) }}
          </template>
        </p>
        <p class="suave">Compra finalizada e guardada neste celular. Ela é enviada quando o servidor voltar.</p>
      </section>
      <p class="vazio">
        Nenhuma compra em andamento.<br />
        <NuxtLink to="/">Prepare a ida na lista</NuxtLink> ou comece agora:
      </p>
      <div class="chips centro">
        <button v-for="m in mercados" :key="m.id" type="button" class="primario" @click="comecar(m.id)">
          {{ m.nome }}
        </button>
      </div>
      <p v-if="!mercados.length" class="vazio"><NuxtLink to="/ajustes#mercados">Cadastre os mercados</NuxtLink></p>
    </template>

    <template v-else>
      <header class="painel cartao">
        <div class="linha">
          <h1 class="cresce">{{ compra.mercado }}</h1>
          <strong class="num total">{{ formatarDinheiro(totalCarrinho) }}</strong>
          <OlhoValores />
        </div>
        <div class="linha suave">
          <span class="cresce">
            {{ dados.itens.length }} no carrinho
            <template v-if="faltam.itens && faltam.total"> · faltam ≈ {{ formatarDinheiro(faltam.total) }} ({{ faltam.itens }})</template>
            <template v-else-if="faltam.itens"> · faltam {{ faltam.itens }} sem preço conhecido</template>
          </span>
          <span v-if="projecao" class="num" :class="corRestante">
            {{ projecao.restante >= 0 ? 'resta' : 'passou' }} {{ formatarDinheiro(Math.abs(projecao.restante)) }}
          </span>
        </div>
        <!-- #46: o que já está no carrinho (da lista e fora dela) e a estimativa do que falta. -->
        <div
          v-if="projecao"
          class="barra barra-compra"
          :class="{ estourou: projecao.restante < 0 }"
          :title="`Orçamento do período: ${formatarDinheiro(projecao.budget)}`"
        >
          <span v-for="s in segmentos" :key="s.tipo" :class="['seg', s.tipo]" :style="{ width: `${s.largura}%` }" />
        </div>
        <p v-if="projecao" class="legenda-barra suave">
          <span class="cor lista" /> da lista <span class="cor fora" /> fora da lista
          <template v-if="faltam.total"><span class="cor falta" /> falta ≈ {{ formatarDinheiro(faltam.total) }}</template>
        </p>
        <p v-if="projecao?.faltaSaldo" class="aviso perigo">
          O carrinho passa do saldo do VR ({{ formatarDinheiro(dados.budget.saldo) }}).
        </p>
        <p v-else-if="projecao?.usaReserva" class="aviso alerta">
          O carrinho usa {{ formatarDinheiro(projecao.usaReserva) }} do dinheiro reservado para as marmitas.
        </p>
        <p v-else-if="projecao?.excedeu && projecao.proximasSemanas !== null" class="aviso alerta">
          Se fechar assim: próximas {{ semanasTexto(projecao.semanasDepois) }} com
          <strong class="num">{{ formatarDinheiro(projecao.proximasSemanas) }}</strong>
          (era {{ formatarDinheiro(projecao.semanalNormal) }})
        </p>
        <p v-else-if="projecao?.excedeu" class="aviso alerta">
          Última semana do mês: sobram {{ formatarDinheiro(projecao.saldoApos) }} de saldo para o próximo.
        </p>
        <p v-else-if="previsao?.excedeu && previsao.proximasSemanas !== null" class="aviso info">
          Pela estimativa, a lista toda passa do orçamento: próximas semanas ficariam com
          {{ formatarDinheiro(previsao.proximasSemanas) }}.
        </p>
        <p v-if="!dados.budget.configurado" class="suave">
          <NuxtLink to="/ajustes#saldo">Informe o saldo do VR</NuxtLink> para acompanhar o orçamento.
        </p>
      </header>

      <section v-for="grupo in grupos" :key="grupo.categoria.id">
        <h3>{{ grupo.categoria.nome }}</h3>
        <ul class="lista">
          <li
            v-for="p in grupo.pendentes"
            :key="`p${p.listaItemId}`"
            class="pendente"
            :class="{ prioritario: p.prioritario }"
            @click="abrirPendente(p)"
          >
            <span class="caixa" aria-hidden="true" />
            <span class="cresce">
              <button
                type="button"
                class="icone prioridade"
                :aria-label="p.prioritario ? 'Tirar a prioridade' : 'Marcar como prioridade'"
                :aria-pressed="p.prioritario"
                @click.stop="alternarPrioridade(p)"
              >
                <MarcaPrioridade :ligada="p.prioritario" pequena />
              </button>
              {{ p.nome }}
              <span v-if="p.quantidade" class="suave">· {{ p.quantidade }}</span>
            </span>
            <span v-if="p.estimativa !== null" class="suave num" :title="p.estimativaOutroMercado ? 'preço de outro mercado' : ''">
              ≈ {{ formatarDinheiro(p.estimativa) }}{{ p.estimativaOutroMercado ? '*' : '' }}
            </span>
            <button type="button" class="icone" :aria-label="`Tirar ${p.nome} da lista`" @click.stop="tirarDaLista(p)">✕</button>
          </li>
          <li v-for="c in grupo.carrinho" :key="`c${c.id}`" class="pego" @click="abrirLinha(c)">
            <span class="caixa marcada" aria-hidden="true">✓</span>
            <span class="cresce">
              {{ c.nome }}
              <span class="suave">
                · <template v-if="c.unidades">{{ c.unidades }} un · </template>{{ formatarQuantidade(c.quantidade, c.unidade) }}<template v-if="c.embalagem"> de {{ formatarEmbalagem(c.embalagem) }}</template>
                <template v-if="c.variante"> · {{ c.variante }}</template>
              </span>
              <span v-if="c.precoPendente" class="selo alerta-selo">sem preço</span>
              <span v-if="c.daLista === false" class="selo alerta">fora da lista</span>
              <SeloVariacao :variacao="c.variacao" class="selos-linha" />
            </span>
            <span class="num">{{ formatarDinheiro(c.total) }}</span>
          </li>
        </ul>
      </section>

      <section v-if="outrosDaLista.length">
        <button type="button" class="texto mostrar" @click="mostrarOutros = !mostrarOutros">
          {{ mostrarOutros ? '▾' : '▸' }} Também na lista ({{ outrosDaLista.length }})
        </button>
        <ul v-if="mostrarOutros" class="lista">
          <li v-for="p in outrosDaLista" :key="p.listaItemId" class="pendente" @click="abrirPendente(p)">
            <span class="caixa" aria-hidden="true" />
            <span class="cresce">{{ p.nome }}</span>
            <span v-if="p.estimativa !== null" class="suave num">≈ {{ formatarDinheiro(p.estimativa) }}</span>
            <button type="button" class="texto" :aria-label="`Levar ${p.nome} nesta ida`" @click.stop="levarNestaIda(p)">+ ida</button>
            <button type="button" class="icone" :aria-label="`Tirar ${p.nome} da lista`" @click.stop="tirarDaLista(p)">✕</button>
          </li>
        </ul>
      </section>

      <section v-if="acabando.length">
        <button type="button" class="texto mostrar" @click="mostrarAcabando = !mostrarAcabando">
          {{ mostrarAcabando ? '▾' : '▸' }} Pode estar acabando ({{ acabando.length }})
        </button>
        <ul v-if="mostrarAcabando" class="lista">
          <li v-for="s in acabando" :key="`a${s.itemId}`" class="pendente">
            <span class="cresce">
              {{ s.nome }}
              <span class="suave">· {{ s.diasDesde === 0 ? 'hoje' : s.diasDesde === 1 ? 'ontem' : `há ${s.diasDesde} d` }}</span>
            </span>
            <button type="button" class="texto" :aria-label="`Levar ${s.nome} nesta ida`" @click="levarSugerido(s)">+ ida</button>
          </li>
        </ul>
      </section>

      <p v-if="!grupos.length && !outrosDaLista.length" class="vazio">Carrinho vazio. Toque em + para registrar.</p>

      <div class="fim">
        <button type="button" class="primario" :disabled="!dados.itens.length" @click="abrirFinalizar">
          Finalizar compra
        </button>
        <button type="button" class="texto perigo-texto" @click="cancelar">Cancelar compra</button>
      </div>

      <button type="button" class="mais primario" aria-label="Item fora da lista" @click="abrirAdicionar">+</button>
    </template>

    <!-- item fora da lista: primeiro o nome -->
    <div v-if="adicionandoNovo" class="fundo" @click.self="adicionandoNovo = false">
      <div class="folha-nome">
        <div class="cabecalho">
          <h2>O que entrou no carrinho?</h2>
          <button type="button" class="icone" aria-label="Fechar" @click="adicionandoNovo = false">✕</button>
        </div>
        <label class="linha so-lista">
          <input v-model="soNaLista" type="checkbox" />
          <span>Ainda não peguei: só pôr na lista desta ida</span>
        </label>
        <BuscaItem :itens="itens" autofocus placeholder="Nome do item" @escolher="escolherExistente" @novo="escolherNovo" />
        <div class="espaco" />
      </div>
    </div>

    <FolhaPreco
      v-if="folha"
      :key="folha.chave"
      :titulo="folha.titulo"
      :unidade="folha.unidade"
      :quantidade="folha.quantidade"
      :referencia="folha.referencia"
      :inicial="folha.inicial"
      :precisa-categoria="folha.precisaCategoria"
      :embalagem-habitual="folha.embalagemHabitual"
      :variante-sugerida="folha.variante"
      :salvando="salvando"
      @fechar="folha = null"
      @salvar="salvarLinha"
      @remover="removerLinha"
    />

    <div v-if="fechando" class="fundo" @click.self="fechando = false">
      <form class="folha-nome" @submit.prevent="finalizar">
        <h2>Finalizar compra</h2>
        <p>
          Total no app: <strong class="num">{{ formatarDinheiro(totalCarrinho) }}</strong>
        </p>
        <p v-if="semPreco" class="aviso alerta">
          {{ semPreco }} {{ semPreco === 1 ? 'item está' : 'itens estão' }} sem preço: {{ semPreco === 1 ? 'entra' : 'entram' }}
          pela estimativa. Dá para informar depois, na compra, ou pela nota fiscal.
        </p>
        <label for="nota">Total da nota (opcional, para conferir)</label>
        <div class="linha">
          <CampoValor id="nota" v-model="totalNotaTexto" class="cresce" placeholder="0,00" />
          <button type="button" :disabled="lendoNota" @click="leitorNota = true">Ler nota</button>
        </div>
        <VerificarNota
          v-if="notaPendente"
          class="verificar-nota"
          :url="notaPendente"
          :ocupado="lendoNota"
          :mensagem="notaLida"
          @link="lerNota"
        />
        <p v-else-if="notaLida" class="suave">{{ notaLida }}</p>
        <p v-if="divergenciaPrevia !== null" class="suave">
          Diferença: {{ formatarPercentual(divergenciaPrevia, 1) }}
          <span :class="Math.abs(divergenciaPrevia) <= 0.05 ? 'ok' : 'ruim'">
            {{ Math.abs(divergenciaPrevia) <= 0.05 ? '(dentro dos 5%)' : '(confira os itens)' }}
          </span>
        </p>
        <div class="linha acoes">
          <button type="button" @click="fechando = false">Voltar</button>
          <button type="submit" class="primario">Finalizar</button>
        </div>
      </form>
    </div>
    <LeitorQr v-if="leitorNota" @lido="lerNota" @fechar="leitorNota = false" />
  </main>
</template>

<script setup lang="ts">
import type {
  CompraItem,
  DadosLinha,
  ItemResumo,
  PendenteMercado,
  PrecoReferencia,
  RespostaLeituraNota,
  Sugestao,
  Unidade,
} from '../../shared/types/api'
import type { BaseBudget } from '../../shared/utils/budget'
import type { Embalagem } from '../../shared/utils/embalagem'

interface Folha {
  chave: string
  titulo: string
  unidade: Unidade
  quantidade: number | null
  referencia: PrecoReferencia | null
  inicial: Omit<DadosLinha, 'categoriaId'> | null
  precisaCategoria: boolean
  embalagemHabitual: Embalagem | null
  /** Variante anotada na lista (sugestão). */
  variante?: string | null
  /** Para onde salvar: item existente, nome novo ou linha já no carrinho. */
  itemId?: number
  nome?: string
  linhaId?: number
}

// Tudo aqui funciona sem conexão (#22): carrinho, lista e orçamento vêm do celular, e cada registro
// entra na fila de envio.
const { visao, itens, conexao, ids, sincronizar, registrar, alvo, idAtual, corpoDoItem } = useOffline()
const dados = computed(() => visao.value?.atual ?? null)
const mercados = computed(() => visao.value?.lista.mercados ?? [])
const fechadas = computed(() => visao.value?.fechadas ?? [])
const restanteDepois = (b: BaseBudget) => projetarBudget(b).restante
const folha = ref<Folha | null>(null)
const adicionandoNovo = ref(false)
const soNaLista = ref(false)
function abrirAdicionar() {
  soNaLista.value = false // o padrão é o que entrou no carrinho
  adicionandoNovo.value = true
}
const mostrarOutros = ref(false)
// "Pode estar acabando" (#99): o que acaba antes da ida seguinte e não está na lista, recolhido.
const acabando = computed(() => visao.value?.seguinte ?? [])
const mostrarAcabando = ref(false)

const levarSugerido = (s: Sugestao) => porNaLista({ itemId: s.itemId }, s.nome)
const fechando = ref(false)
const totalNotaTexto = ref('')
const { categorias, outros } = useCategorias()

onMounted(() => sincronizar({ catalogo: true }))
useAtualizacaoPeriodica(() => {
  if (!folha.value && !fechando.value && !adicionandoNovo.value) sincronizar()
}, 10000)

const compra = computed(() => dados.value?.compra ?? null)
const totalCarrinho = computed(() => dados.value?.itens.reduce((s, i) => s + i.total, 0) ?? 0)
const semPreco = computed(() => dados.value?.itens.filter((i) => i.precoPendente).length ?? 0)
const nestaIda = computed(() => dados.value?.pendentes.filter((p) => p.nestaIda) ?? [])
const outrosDaLista = computed(() => dados.value?.pendentes.filter((p) => !p.nestaIda) ?? [])
const faltam = computed(() => {
  const comEstimativa = nestaIda.value.filter((p) => p.estimativa !== null)
  return { itens: nestaIda.value.length, total: comEstimativa.reduce((s, p) => s + p.estimativa!, 0) }
})

const projecao = computed(() =>
  dados.value?.budget.configurado ? projetarBudget(dados.value.budget, totalCarrinho.value) : null,
)
const previsao = computed(() =>
  dados.value?.budget.configurado && faltam.value.total
    ? projetarBudget(dados.value.budget, totalCarrinho.value + faltam.value.total)
    : null,
)
/** Larguras (% do budget da semana) dos três trechos da barra, cortadas em 100% no total. */
const segmentos = computed(() => {
  const budget = Math.max(1, projecao.value?.budget ?? 1)
  const itens = dados.value?.itens ?? []
  const valores = [
    { tipo: 'lista', valor: itens.filter((i) => i.daLista !== false).reduce((s, i) => s + i.total, 0) },
    { tipo: 'fora', valor: itens.filter((i) => i.daLista === false).reduce((s, i) => s + i.total, 0) },
    { tipo: 'falta', valor: faltam.value.total },
  ]
  let usado = 0
  return valores.map(({ tipo, valor }) => {
    const largura = Math.max(0, Math.min(100 - usado, (valor / budget) * 100))
    usado += largura
    return { tipo, largura }
  })
})

const corRestante = computed(() => {
  if (!projecao.value) return ''
  if (projecao.value.restante < 0) return 'ruim'
  return projecao.value.restante < projecao.value.budget * 0.2 ? 'atencao' : 'ok'
})

const grupos = computed(() =>
  categorias.value
    .map((categoria) => ({
      categoria,
      pendentes: nestaIda.value.filter((p) => p.categoriaId === categoria.id),
      carrinho: (dados.value?.itens ?? []).filter((c) => c.categoriaId === categoria.id),
    }))
    .filter((g) => g.pendentes.length || g.carrinho.length),
)

function semanasTexto(semanas: number) {
  const n = Math.ceil(semanas - 0.01)
  return n <= 1 ? 'semana' : `${n} semanas`
}

function referenciaDe(itemId: number, unidade: Unidade): PrecoReferencia | null {
  if (!compra.value) return null
  return itens.value.find((i) => i.id === itemId)?.precos[compra.value.mercadoId]?.[unidade] ?? null
}

function abrirPendente(p: PendenteMercado) {
  const item = itens.value.find((i) => i.id === p.itemId)
  const ref = referenciaDe(p.itemId, p.unidade)
  folha.value = {
    chave: `p${p.listaItemId}`,
    titulo: p.nome,
    unidade: p.unidade,
    quantidade: quantidadeDoTexto(p.quantidade, p.unidade) ?? ref?.quantidade ?? item?.ultimaQuantidade?.[p.unidade] ?? null,
    referencia: ref,
    inicial: null,
    precisaCategoria: false,
    embalagemHabitual: item?.embalagem ?? null,
    variante: p.variante,
    itemId: p.itemId,
  }
}

function abrirLinha(c: CompraItem) {
  folha.value = {
    chave: `c${c.id}`,
    titulo: c.nome,
    unidade: c.unidade,
    quantidade: c.quantidade,
    // A compra em andamento não está finalizada: o último preço do item aqui é o da compra anterior.
    referencia: referenciaDe(c.itemId, c.unidade),
    inicial: {
      unidade: c.unidade,
      quantidade: c.quantidade,
      precoUnitario: c.precoUnitario,
      precoPendente: c.precoPendente,
      unidades: c.unidades,
      precoCheio: c.precoCheio,
      variante: c.variante,
      embalagem: c.embalagem,
    },
    embalagemHabitual: itens.value.find((i) => i.id === c.itemId)?.embalagem ?? null,
    precisaCategoria: false,
    linhaId: c.id,
  }
}

// #45: mexer na lista sem sair do Mercado. Tudo isto vale para a ida em andamento.
const mudarNaLista = (p: PendenteMercado, corpo: Record<string, unknown>) =>
  registrar('lista.alterar', { alvo: alvo(p.listaItemId), corpo, nome: p.nome })
const alternarPrioridade = (p: PendenteMercado) => mudarNaLista(p, { prioritario: !p.prioritario })
const levarNestaIda = (p: PendenteMercado) => mudarNaLista(p, { nestaIda: true })

async function tirarDaLista(p: PendenteMercado) {
  const linha = visao.value?.lista.itens.find((l) => l.id === p.listaItemId)
  await registrar('lista.remover', { alvo: alvo(p.listaItemId), nome: p.nome })
  avisar(`${p.nome} saiu da lista`, 'info', {
    rotulo: 'Desfazer',
    executar: () => registrar('lista.reabrir', { alvo: alvo(p.listaItemId), nome: p.nome, linha }),
  })
}

async function porNaLista(corpo: Record<string, unknown>, nome: string) {
  adicionandoNovo.value = false
  await registrar('lista.adicionar', { corpo: { ...corpo, nestaIda: true }, nome })
  avisar(`${nome} entrou na lista desta ida`)
}

function escolherExistente(item: ItemResumo) {
  if (soNaLista.value) return porNaLista(corpoDoItem(item.id), item.nome)
  adicionandoNovo.value = false
  const ref = referenciaDe(item.id, item.unidade)
  folha.value = {
    chave: `i${item.id}`,
    titulo: item.nome,
    unidade: item.unidade,
    quantidade: ref?.quantidade ?? item.ultimaQuantidade?.[item.unidade] ?? null,
    referencia: ref,
    inicial: null,
    precisaCategoria: false,
    embalagemHabitual: item.embalagem,
    itemId: item.id,
  }
}

function escolherNovo(nome: string) {
  if (soNaLista.value) return porNaLista({ nome, categoriaId: outros.value }, nome)
  adicionandoNovo.value = false
  folha.value = {
    chave: `n${nome}`,
    titulo: nome,
    unidade: 'un',
    quantidade: 1,
    referencia: null,
    inicial: null,
    precisaCategoria: true,
    embalagemHabitual: null,
    nome,
  }
}

// #111: um registro por toque; os repetidos, enquanto o primeiro é guardado, são ignorados.
const salvando = ref(false)

async function comTrava(acao: () => Promise<unknown>) {
  if (salvando.value) return
  salvando.value = true
  try {
    await acao()
    folha.value = null
  } finally {
    salvando.value = false
  }
}

function salvarLinha(d: DadosLinha) {
  const f = folha.value
  if (!f || !compra.value) return
  const compraId = alvo(compra.value.id)
  const { categoriaId, ...corpo } = d
  return comTrava(() =>
    f.linhaId
      ? registrar('compra.corrigir', { compra: compraId, alvo: alvo(f.linhaId), corpo, nome: f.titulo })
      : registrar('compra.registrar', {
          compra: compraId,
          corpo: { ...corpo, ...(f.itemId ? corpoDoItem(f.itemId) : { nome: f.nome, categoriaId }) },
          nome: f.titulo,
        }),
  )
}

function removerLinha() {
  const f = folha.value
  if (!f?.linhaId || !compra.value) return
  const compraId = alvo(compra.value.id)
  return comTrava(() => registrar('compra.tirar', { compra: compraId, alvo: alvo(f.linhaId!), nome: f.titulo }))
}

const divergenciaPrevia = computed(() => {
  const nota = parseDinheiro(totalNotaTexto.value)
  return nota ? (totalCarrinho.value - nota) / nota : null
})

// Lê a NFC-e antes de finalizar: preenche o total; a conferência dos itens fica no
// detalhe da compra, que abre depois de finalizar.
const leitorNota = ref(false)
const lendoNota = ref(false)
const notaLida = ref<string | null>(null)
/** Link do QR esperando a verificação no navegador. */
const notaPendente = ref<string | null>(null)

async function lerNota(url: string) {
  leitorNota.value = false
  if (!compra.value) return
  lendoNota.value = true
  // A nota é lida pelo servidor, na compra que ele conhece: antes, envia o que estiver guardado.
  await sincronizar()
  const id = compra.value ? idAtual(compra.value.id) : 0
  if (id <= 0 || conexao.value !== 'ok') {
    lendoNota.value = false
    avisar('Sem conexão para ler a nota. Finalize assim e leia depois, na tela da compra.', 'erro')
    return
  }
  const resposta = await tentar(() =>
    $fetch<RespostaLeituraNota>(`/api/compras/${id}/nfce`, { method: 'POST', body: { url } }),
  )
  lendoNota.value = false
  if (!resposta) return
  sincronizar()
  if (resposta.resultado === 'ok') {
    notaPendente.value = null
    notaLida.value = null
    totalNotaTexto.value = dinheiroParaCampo(resposta.conferencia.aPagar)
    const n = resposta.conferencia.linhas.length
    notaLida.value = `Nota lida: ${n} ${n === 1 ? 'linha' : 'linhas'}. Você confere os itens depois de finalizar.`
  } else if (resposta.resultado === 'verificacao' && resposta.conferencia.url && ehLinkDoQr(resposta.conferencia.url)) {
    // O link do QR fica guardado na compra: se a pessoa finalizar antes, a compra mostra o
    // mesmo painel. Um link da página detalhada que o app não abre traz a mensagem dizendo isso.
    notaLida.value = ehLinkDoQr(url) ? null : resposta.mensagem
    notaPendente.value = resposta.conferencia.url
  } else {
    notaLida.value = resposta.mensagem
  }
}

// #125: a nota lida antes de finalizar (inclusive pelo Compartilhar) já traz o total.
function abrirFinalizar() {
  if (!totalNotaTexto.value) totalNotaTexto.value = dinheiroParaCampo(compra.value?.totalNota)
  fechando.value = true
}

/** Quanto espera o servidor antes de mostrar a compra como guardada no celular. */
const ESPERA_RESUMO_MS = 4000

async function finalizar() {
  if (!compra.value) return
  const nome = compra.value.mercado
  const op = await registrar('compra.finalizar', {
    compra: alvo(compra.value.id),
    corpo: { totalNota: parseDinheiro(totalNotaTexto.value) },
    nome,
  })
  fechando.value = false
  totalNotaTexto.value = ''
  notaLida.value = null
  notaPendente.value = null
  await Promise.race([sincronizar(), new Promise((ok) => setTimeout(ok, ESPERA_RESUMO_MS))])
  const id = ids.value[op.id]
  if (id) await navigateTo(`/compras/${id}?nova=1`)
}

async function cancelar() {
  if (!compra.value || !confirm('Cancelar esta compra? Os itens registrados nela serão descartados.')) return
  await registrar('compra.cancelar', { compra: alvo(compra.value.id), nome: compra.value.mercado })
  await navigateTo('/')
}

const comecar = (mercadoId: number) =>
  registrar('compra.comecar', {
    corpo: { mercadoId, levarTudo: false },
    nome: mercados.value.find((m) => m.id === mercadoId)?.nome,
  })
</script>

<style scoped>
button.prioridade {
  min-width: 0;
  padding: 0;
  font-size: inherit;
  vertical-align: middle;
}

.fechada {
  margin-bottom: 0.75rem;
}

.fechada p {
  margin: 0.35rem 0 0;
}

.so-lista {
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}

.painel {
  position: sticky;
  top: 0.5rem;
  z-index: 10;
  display: grid;
  gap: 0.35rem;
}

.painel h1 {
  font-size: 1.15rem;
}

.painel .aviso {
  margin: 0.25rem 0 0;
}

.total {
  font-size: 1.4rem;
}

.barra-compra {
  display: flex;
  height: 0.6rem;
}

.barra-compra > .seg {
  border-radius: 0;
  flex: none;
}

.barra-compra.estourou {
  outline: 2px solid var(--perigo);
  outline-offset: 1px;
}

.seg.lista,
.cor.lista {
  background: var(--primaria);
}

.seg.fora,
.cor.fora {
  background: var(--alerta);
}

.seg.falta,
.cor.falta {
  background: repeating-linear-gradient(135deg, var(--primaria) 0 3px, transparent 3px 6px);
  opacity: 0.6;
}

.legenda-barra {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem;
  margin: 0;
  font-size: 0.8rem;
}

.legenda-barra .cor {
  display: inline-block;
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 2px;
  margin-left: 0.3rem;
}

.alerta-selo {
  margin-left: 0.3rem;
  background: transparent;
  color: var(--alerta);
  border: 1px solid var(--alerta);
}

.barra > span.atencao {
  background: var(--alerta);
}

.barra > span.ruim {
  background: var(--perigo);
}

.cresce {
  flex: 1;
  min-width: 0;
}

.lista li {
  cursor: pointer;
}

.caixa {
  width: 1.4rem;
  height: 1.4rem;
  flex: none;
  border: 2px solid var(--borda);
  border-radius: 0.35rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.85rem;
}

.caixa.marcada {
  background: var(--primaria);
  border-color: var(--primaria);
  color: #fff;
}

.pego .cresce {
  color: var(--texto-suave);
}

.selos-linha {
  margin-top: 0.2rem;
}

.mostrar {
  margin-top: 1rem;
}

.fim {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 1.5rem;
}

.perigo-texto {
  color: var(--perigo);
}

.mais {
  position: fixed;
  right: 1rem;
  bottom: 4.75rem;
  width: 3.5rem;
  height: 3.5rem;
  border-radius: 50%;
  font-size: 1.75rem;
  box-shadow: var(--sombra);
  z-index: 15;
}

.centro {
  justify-content: center;
}

.fundo {
  position: fixed;
  inset: 0;
  background: rgb(0 0 0 / 35%);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  z-index: 40;
}

.folha-nome {
  background: var(--superficie);
  width: 100%;
  max-width: 40rem;
  border-radius: 1rem 1rem 0 0;
  padding: 1rem 1rem calc(1rem + env(safe-area-inset-bottom));
}

.folha-nome h2 {
  margin-top: 0;
}

.espaco {
  height: 16rem;
}

.acoes {
  justify-content: flex-end;
  margin-top: 1rem;
}

.verificar-nota {
  margin-top: 0.75rem;
}
</style>
