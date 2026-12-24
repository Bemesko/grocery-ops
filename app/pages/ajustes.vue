<template>
  <main class="pagina">
    <header class="cabecalho">
      <h1>Ajustes</h1>
      <OlhoValores />
    </header>

    <EnvioPendente />

    <!-- Saldo do VR -->
    <section id="saldo">
      <h2>Saldo do VR</h2>
      <div class="cartao">
        <template v-if="saldo?.budget.configurado && projecao">
          <div class="linha">
            <span class="cresce">Saldo agora</span>
            <strong class="num">{{ formatarDinheiro(saldo.budget.saldo) }}</strong>
          </div>
          <template v-if="saldo.budget.reservado">
            <div class="linha suave">
              <span class="cresce">Reservado para marmitas</span>
              <span class="num">−{{ formatarDinheiro(saldo.budget.reservado) }}</span>
            </div>
            <div class="linha suave">
              <span class="cresce">Livre para o mercado</span>
              <span class="num">{{ formatarDinheiro(saldo.budget.saldo - saldo.budget.reservado) }}</span>
            </div>
          </template>
          <div class="linha suave">
            <span class="cresce">
              Semana de {{ diaCurto(saldo.budget.semana) }} · compras de {{ diaCurto(saldo.budget.inicio) }} a
              {{ diaCurto(saldo.budget.fim) }}
            </span>
            <span class="num">{{ formatarDinheiro(projecao.budget) }}</span>
          </div>
          <div class="linha suave">
            <span class="cresce">Gasto na semana</span>
            <span class="num">{{ formatarDinheiro(saldo.budget.gastoPeriodo) }}</span>
          </div>
          <div v-if="projecao.proximasSemanas !== null" class="linha suave">
            <span class="cresce">
              {{ projecao.semanasDepois === 1 ? 'Semana seguinte' : `Próximas ${projecao.semanasDepois} semanas` }}
            </span>
            <span class="num">{{ formatarDinheiro(projecao.proximasSemanas) }}{{ projecao.semanasDepois > 1 ? ' cada' : '' }}</span>
          </div>
          <p v-else class="suave">Última semana do mês: o que sobrar passa para o próximo.</p>
        </template>
        <p v-else class="suave">
          Informe o saldo somado dos VRs. O orçamento da semana divide esse saldo e as próximas recargas em semanas
          o mais iguais possível, sem contar com dinheiro que ainda não caiu.
        </p>
        <form class="ajuste" @submit.prevent="ajustarSaldo">
          <div class="linha">
            <CampoValor v-model="saldoTexto" class="cresce" :placeholder="saldoDia === hoje ? 'Saldo de hoje (R$)' : 'Saldo do dia (R$)'" />
            <button type="submit" class="primario" :disabled="parseDinheiro(saldoTexto) === null || !saldoDia">Ajustar</button>
          </div>
          <label class="linha dia-ajuste">
            <span class="suave">Saldo do dia</span>
            <input v-model="saldoDia" type="date" class="cresce" :max="hoje" aria-label="Dia do saldo" />
          </label>
        </form>
        <p class="suave dica">
          As recargas cadastradas abaixo entram sozinhas no saldo. Ajuste para corrigir (ao conferir o app do VR):
          os orçamentos são recalculados na hora, e o que a semana já gastou continua contando nela. O saldo
          informado já inclui a recarga que cai no mesmo dia. Para um mês passado, informe o saldo do primeiro
          dia dele: as compras daquele dia em diante saem dele.
        </p>
        <label for="dia-preferido">Dia de ir ao mercado</label>
        <select id="dia-preferido" :value="diaPreferidoAtual" @change="mudarDiaPreferido(($event.target as HTMLSelectElement).value)">
          <option v-for="(nome, i) in NOMES_DIAS" :key="nome" :value="i">{{ nome }}</option>
        </select>
        <p class="suave dica">
          Compras de segunda e terça contam para a semana corrente; de quarta a domingo, para a seguinte. Uma
          recarga conta para a primeira ida ao mercado no dia dela ou depois.
        </p>
        <h3>Recargas mensais</h3>
        <ul v-if="recargas.recargas.length" class="simples recargas" aria-label="Recargas mensais">
          <li v-for="r in recargas.recargas" :key="r.id" class="linha">
            <span class="cresce">
              {{ r.nome }}
              <span class="suave detalhe">todo dia {{ r.dia }} · próxima em {{ diaCurto(r.proxima) }}</span>
            </span>
            <span class="num">{{ formatarDinheiro(r.valor) }}</span>
            <button type="button" class="icone" :aria-label="`Editar recarga ${r.nome}`" @click="editarRecarga(r)">✎</button>
            <button type="button" class="icone" :aria-label="`Apagar recarga ${r.nome}`" @click="apagarRecarga(r)">🗑</button>
          </li>
        </ul>
        <form class="recarga" aria-label="Recarga mensal" @submit.prevent="salvarRecarga">
          <input v-model="recarga.nome" maxlength="40" placeholder="De quem é o VR" aria-label="Nome da recarga" />
          <div class="linha">
            <CampoValor v-model="recarga.valor" class="cresce" placeholder="Valor (R$)" aria-label="Valor da recarga" />
            <label class="linha">
              <span class="suave">Dia</span>
              <input v-model.number="recarga.dia" type="number" min="1" max="31" inputmode="numeric" class="dia" aria-label="Dia da recarga" />
            </label>
          </div>
          <div class="linha acoes">
            <button v-if="recarga.id" type="button" class="texto" @click="limparRecarga">Cancelar</button>
            <button type="submit" class="primario" :disabled="!recargaValida">
              {{ recarga.id ? 'Salvar recarga' : 'Adicionar recarga' }}
            </button>
          </div>
        </form>
        <p class="suave dica">
          O valor entra no saldo no dia dela, todo mês. Se você mudar uma recarga que já caiu neste mês, a mudança
          vale a partir do mês que vem.
        </p>
        <h3>Recarga extra</h3>
        <form class="recarga" aria-label="Recarga extra" @submit.prevent="salvarExtra">
          <input v-model="extra.nome" maxlength="40" placeholder="Ex.: retroativo" aria-label="Nome da recarga extra" />
          <div class="linha">
            <CampoValor v-model="extra.valor" class="cresce" placeholder="Valor (R$)" aria-label="Valor da recarga extra" />
            <input v-model="extra.dia" type="date" aria-label="Dia da recarga extra" />
          </div>
          <div class="linha acoes">
            <button type="submit" class="primario" :disabled="!extraValida">Adicionar extra</button>
          </div>
        </form>
        <p class="suave dica">
          Cai uma vez só e aumenta o orçamento das semanas até perto de um mês depois. Se a data ainda é incerta,
          registre quando cair.
        </p>
        <ul v-if="recargas.extras.length" class="simples recargas" aria-label="Recargas extras">
          <li v-for="x in recargas.extras" :key="x.id" class="linha">
            <span class="cresce">
              {{ x.nome }}
              <span class="suave detalhe">{{ diaCurto(x.dia) }} · {{ SITUACAO_EXTRA[x.situacao] }}</span>
            </span>
            <span class="num">{{ formatarDinheiro(x.valor) }}</span>
            <button type="button" class="icone" :aria-label="`Apagar recarga extra ${x.nome}`" @click="apagarExtra(x)">🗑</button>
          </li>
        </ul>
        <details v-if="saldo?.ajustes.length">
          <summary class="suave">Ajustes anteriores</summary>
          <ul class="simples">
            <li v-for="a in saldo.ajustes" :key="a.id" class="linha">
              <span class="cresce suave">{{ new Date(a.em).toLocaleString('pt-BR') }}</span>
              <span class="num">{{ formatarDinheiro(a.saldo) }}</span>
            </li>
          </ul>
        </details>
      </div>
    </section>

    <!-- Marmitas -->
    <section id="marmitas">
      <h2>Marmitas</h2>
      <div class="cartao">
        <template v-if="marmitas.reserva || marmitas.total">
          <div class="linha">
            <span class="cresce">Pago neste mês</span>
            <span class="num">
              <strong>{{ formatarDinheiro(marmitas.total) }}</strong>
              <span v-if="marmitas.reserva" class="suave"> de {{ formatarDinheiro(marmitas.reserva) }}</span>
            </span>
          </div>
          <p v-if="marmitas.reserva && marmitas.total > marmitas.reserva" class="aviso alerta">
            Passou {{ formatarDinheiro(marmitas.total - marmitas.reserva) }} da reserva: a diferença saiu do orçamento do
            mercado.
          </p>
          <p v-else-if="marmitas.reserva" class="suave dica">
            {{ formatarDinheiro(marmitas.restante) }} ainda reservados. O que sobrar volta para o mercado no dia 1.
          </p>
        </template>
        <p v-else class="suave">
          Reserve a parte do VR que paga as marmitas: ela sai do orçamento do mercado antes de ser gasta.
        </p>
        <form class="linha ajuste" aria-label="Reserva das marmitas" @submit.prevent="salvarReserva">
          <CampoValor v-model="reservaTexto" class="cresce" placeholder="Reserva por mês (R$)" aria-label="Reserva por mês" />
          <button type="submit" class="primario" :disabled="parseDinheiro(reservaTexto) === null || salvandoMarmita">Reservar</button>
        </form>
        <p v-if="marmitas.recente" class="suave dica">
          {{ marmitas.recente.meses === 1 ? 'No último mês com pagamento' : `Nos últimos ${marmitas.recente.meses} meses com pagamento` }}:
          média de {{ formatarDinheiro(marmitas.recente.media) }}, maior mês {{ formatarDinheiro(marmitas.recente.maior) }}.
        </p>
        <p class="suave dica">Vale deste mês em diante. Para desligar, reserve 0,00.</p>
        <h3>Registrar pagamento</h3>
        <form class="recarga" aria-label="Pagamento de marmitas" @submit.prevent="salvarMarmita">
          <div class="linha">
            <CampoValor v-model="marmita.valor" class="cresce" placeholder="Valor (R$)" aria-label="Valor das marmitas" />
            <input v-model="marmita.data" type="date" :max="hoje" aria-label="Dia do pagamento" />
          </div>
          <p v-if="excedente" class="aviso alerta">
            Passa {{ formatarDinheiro(excedente) }} do que está reservado: a diferença sai do orçamento do mercado.
          </p>
          <div class="linha acoes">
            <button type="submit" class="primario" :disabled="!marmitaValida || salvandoMarmita">Registrar pagamento</button>
          </div>
        </form>
        <p class="suave dica">
          O pagamento sai do saldo do VR, a não ser que o saldo tenha sido ajustado depois do dia dele.
        </p>
        <details v-if="marmitas.pagamentos.length">
          <summary class="suave">Últimos pagamentos</summary>
          <ul class="simples" aria-label="Pagamentos de marmitas">
            <li v-for="m in marmitas.pagamentos" :key="m.id" class="linha">
              <span class="cresce suave">{{ diaCompleto(m.data) }}</span>
              <span class="num">{{ formatarDinheiro(m.valor) }}</span>
              <button type="button" class="icone" :aria-label="`Apagar pagamento de ${diaCompleto(m.data)}`" @click="apagarMarmita(m)">🗑</button>
            </li>
          </ul>
        </details>
      </div>
    </section>

    <!-- Mercados -->
    <section id="mercados">
      <h2>Mercados</h2>
      <ul class="lista">
        <li v-for="m in mercados" :key="m.id">
          <input class="cresce" :value="m.nome" @change="renomearMercado(m, ($event.target as HTMLInputElement).value)" />
          <button type="button" class="icone" aria-label="Apagar mercado" @click="apagarMercado(m)">🗑</button>
        </li>
      </ul>
      <form class="linha novo" @submit.prevent="criarMercado">
        <input v-model="novoMercado" class="cresce" placeholder="Novo mercado" />
        <button type="submit" :disabled="!novoMercado.trim()">Adicionar</button>
      </form>
    </section>

    <!-- Categorias -->
    <section id="categorias">
      <h2>Categorias</h2>
      <p class="suave">Na ordem dos corredores. Ela organiza a lista e as compras.</p>
      <ul class="lista">
        <li v-for="(c, i) in categorias" :key="c.id">
          <div class="setas">
            <button type="button" class="icone" :disabled="i === 0" aria-label="Subir" @click="mover(i, -1)">↑</button>
            <button type="button" class="icone" :disabled="i === categorias.length - 1" aria-label="Descer" @click="mover(i, 1)">↓</button>
          </div>
          <input class="cresce" :value="c.nome" @change="renomearCategoria(c, ($event.target as HTMLInputElement).value)" />
          <span class="suave num">{{ c.itens }}</span>
          <button type="button" class="icone" aria-label="Apagar categoria" :disabled="Boolean(c.itens)" @click="apagarCategoria(c)">🗑</button>
        </li>
      </ul>
      <form class="linha novo" @submit.prevent="criarCategoria">
        <input v-model="novaCategoria" class="cresce" placeholder="Nova categoria" />
        <button type="submit" :disabled="!novaCategoria.trim()">Adicionar</button>
      </form>
    </section>

    <!-- Itens -->
    <section id="itens">
      <h2>Itens</h2>
      <p class="suave">Mudar categorias em lote, juntar duplicados e ajustar embalagens.</p>
      <NuxtLink to="/itens" class="botao">Gerenciar itens ({{ itens.length }})</NuxtLink>
    </section>

    <!-- Alexa -->
    <section id="alexa">
      <h2>Lista da Alexa</h2>
      <p v-if="!alexa?.ligada" class="suave">
        Desligada. Para ligar, o servidor precisa de HA_URL, HA_TOKEN e HA_TODO_ENTITY (Secret grocery-ops-alexa).
      </p>
      <template v-else>
        <p class="suave">
          O que é pedido para a Alexa entra na lista (itens novos em "Outros") e sai como concluído na lista da Alexa.
          O app confere a cada minuto e ao abrir.
        </p>
        <p v-if="alexa.erro" class="aviso alerta">Última tentativa falhou: {{ alexa.erro }}</p>
        <p v-else-if="alexa.ultimaEm" class="suave">Última sincronização: {{ horaCurta(alexa.ultimaEm) }}</p>
        <button type="button" class="botao" :disabled="sincronizando" @click="sincronizarAlexa">Sincronizar agora</button>
      </template>
    </section>

    <!-- Importação -->
    <section id="importar">
      <h2>Importar histórico (CSV)</h2>
      <p class="suave">
        Colunas: data, mercado, item, categoria, unidade, quantidade, preco_unitario e, opcionais, variante,
        preco_cheio, da_lista, total_nota, compra, embalagem (ex.: 800 g). Separador vírgula ou ponto e vírgula.
      </p>
      <input type="file" accept=".csv,text/csv" @change="lerArquivo" />
      <div v-if="previa" class="cartao previa">
        <p>
          <strong>{{ arquivo }}</strong>: {{ previa.totalLinhas }} linhas válidas em {{ previa.compras.length }} compras
        </p>
        <p v-if="previa.mercadosNovos.length" class="suave">Mercados novos: {{ previa.mercadosNovos.join(', ') }}</p>
        <p v-if="previa.itensNovos.length" class="suave">
          {{ previa.itensNovos.length }} itens novos: {{ previa.itensNovos.slice(0, 15).join(', ') }}{{ previa.itensNovos.length > 15 ? '…' : '' }}
        </p>
        <ul class="simples">
          <li v-for="c in previa.compras" :key="c.chave" class="linha">
            <span class="cresce">{{ c.data }} · {{ c.mercado }} · {{ c.itens }} itens</span>
            <span class="num">{{ formatarDinheiro(c.total) }}</span>
            <span v-if="c.totalNota" class="suave num">(nota {{ formatarDinheiro(c.totalNota) }})</span>
          </li>
        </ul>
        <div v-if="previa.erros.length" class="aviso perigo">
          <p><strong>{{ previa.erros.length }} linhas com erro.</strong> Corrija o arquivo e envie de novo:</p>
          <ul>
            <li v-for="e in previa.erros.slice(0, 20)" :key="e.linha">Linha {{ e.linha }}: {{ e.mensagem }}</li>
          </ul>
        </div>
        <div class="linha acoes">
          <button type="button" @click="previa = null">Cancelar</button>
          <button type="button" class="primario" :disabled="Boolean(previa.erros.length) || !previa.totalLinhas" @click="confirmarImportacao">
            Importar
          </button>
        </div>
      </div>
      <template v-if="importacoes.length">
        <h3>Importações</h3>
        <ul class="lista">
          <li v-for="imp in importacoes" :key="imp.id">
            <span class="cresce">
              {{ imp.arquivo }}
              <span class="suave">· {{ new Date(imp.criadaEm).toLocaleDateString('pt-BR') }} · {{ imp.compras }} compras</span>
            </span>
            <span class="num">{{ formatarDinheiro(imp.total) }}</span>
            <button type="button" class="texto" @click="desfazer(imp)">Desfazer</button>
          </li>
        </ul>
      </template>
    </section>

    <p class="suave versao">versão {{ versao }}</p>
  </main>
</template>

<script setup lang="ts">
import type { Categoria, Configuracao, EstadoAlexa, Marmitas, Mercado, Recargas } from '../../shared/types/api'
import type { BaseBudget } from '../../shared/utils/budget'

interface Saldo {
  budget: BaseBudget
  ajustes: { id: number; em: string; saldo: number }[]
}
interface Previa {
  totalLinhas: number
  erros: { linha: number; mensagem: string }[]
  compras: { chave: string; data: string; mercado: string; itens: number; total: number; totalNota: number | null }[]
  itensNovos: string[]
  mercadosNovos: string[]
}
interface Importacao {
  id: number
  arquivo: string
  criadaEm: string
  compras: number
  total: number
}

const saldo = ref<Saldo | null>(null)
const saldoTexto = ref('')
const hoje = hojeSP()
const saldoDia = ref(hoje)
const mercados = ref<Mercado[]>([])
const novoMercado = ref('')
const novaCategoria = ref('')
const arquivo = ref('')
const conteudo = ref('')
const previa = ref<Previa | null>(null)
const importacoes = ref<Importacao[]>([])
const versao = ref('…')
const { categorias, recarregar: recarregarCategorias } = useCategorias()
const { itens, recarregar: recarregarItens } = useItens()

const projecao = computed(() => (saldo.value?.budget.configurado ? projetarBudget(saldo.value.budget) : null))
const diaPreferidoAtual = ref(DIA_PREFERIDO_PADRAO)
const SITUACAO_EXTRA: Record<Recargas['extras'][number]['situacao'], string> = {
  futura: 'ainda não caiu',
  somada: 'somada ao saldo',
  incluida: 'já estava no último saldo ajustado',
  sem_saldo: 'informe o saldo para ela contar',
}
const recargas = ref<Recargas>({ recargas: [], extras: [] })
const recarga = ref<{ id: number | null; nome: string; valor: string; dia: number | '' }>({ id: null, nome: '', valor: '', dia: '' })
const extra = ref({ nome: '', valor: '', dia: hoje })
const salvandoRecarga = ref(false)
const recargaValida = computed(() => {
  const { nome, valor, dia } = recarga.value
  return Boolean(nome.trim() && parseDinheiro(valor)) && Number.isInteger(dia) && Number(dia) >= 1 && Number(dia) <= 31
})
const extraValida = computed(() => Boolean(extra.value.nome.trim() && parseDinheiro(extra.value.valor) && extra.value.dia))

const marmitas = ref<Marmitas>({ reserva: 0, total: 0, restante: 0, recente: null, pagamentos: [] })
const reservaTexto = ref('')
const marmita = ref({ valor: '', data: hoje })
const salvandoMarmita = ref(false)
const marmitaValida = computed(() => Boolean(parseDinheiro(marmita.value.valor) && marmita.value.data))
/** Quanto o pagamento digitado passa da reserva deste mês (0 = cabe, ou é de outro mês). */
const excedente = computed(() => {
  const { valor, data } = marmita.value
  if (!marmitas.value.reserva || data.slice(0, 7) !== hoje.slice(0, 7)) return 0
  return Math.max(0, (parseDinheiro(valor) ?? 0) - marmitas.value.restante)
})

async function carregarSaldo() {
  saldo.value = (await tentar(() => $fetch<Saldo>('/api/saldo'))) ?? null
}
async function carregarMercados() {
  mercados.value = (await tentar(() => $fetch<Mercado[]>('/api/mercados'))) ?? []
}
const alexa = ref<EstadoAlexa | null>(null)
const sincronizando = ref(false)

async function sincronizarAlexa() {
  sincronizando.value = true
  const r = await tentar(() => $fetch<EstadoAlexa>('/api/alexa/sincronizar', { method: 'POST' }))
  sincronizando.value = false
  if (!r) return
  alexa.value = r
  if (!r.erro) avisar(r.importados ? `${r.importados} ${r.importados === 1 ? 'item entrou' : 'itens entraram'} na lista` : 'Nada novo na Alexa')
}

function horaCurta(iso: string) {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

async function carregarImportacoes() {
  importacoes.value = (await tentar(() => $fetch<Importacao[]>('/api/importacao'))) ?? []
}

onMounted(() => {
  carregarSaldo()
  tentar(() => $fetch<Configuracao>('/api/configuracao')).then((c) => {
    if (!c) return
    diaPreferidoAtual.value = c.diaPreferido
  })
  tentar(() => $fetch<Recargas>('/api/recargas')).then((r) => {
    if (r) recargas.value = r
  })
  tentar(() => $fetch<Marmitas>('/api/marmitas')).then((r) => {
    if (r) marmitas.value = r
  })
  carregarMercados()
  carregarImportacoes()
  tentar(() => $fetch<EstadoAlexa>('/api/alexa')).then((r) => {
    alexa.value = r ?? null
  })
  recarregarCategorias().catch(() => {})
  recarregarItens().catch(() => {})
  $fetch<{ version: string }>('/api/version').then((v) => (versao.value = v.version)).catch(() => {})
})

function diaCurto(dia: string) {
  const [, m, d] = dia.split('-')
  return `${d}/${m}`
}

async function ajustarSaldo() {
  const valor = parseDinheiro(saldoTexto.value)
  if (valor === null) return
  const dia = saldoDia.value
  const ok = await tentar(() => $fetch('/api/saldo', { method: 'POST', body: { saldo: valor, dia } }))
  if (!ok) return
  saldoTexto.value = ''
  saldoDia.value = hoje
  avisar(dia === hoje ? 'Saldo ajustado' : `Saldo de ${diaCurto(dia)} registrado`)
  await carregarSaldo()
  // O ajuste pode passar a incluir uma recarga extra.
  recargas.value = (await tentar(() => $fetch<Recargas>('/api/recargas'))) ?? recargas.value
}

async function mudarDiaPreferido(valor: string) {
  const ok = await tentar(() => $fetch('/api/configuracao', { method: 'PUT', body: { diaPreferido: Number(valor) } }))
  if (!ok) return
  diaPreferidoAtual.value = Number(valor)
  avisar('Dia de ir ao mercado salvo')
  await carregarSaldo()
}

async function mudarRecargas(acao: () => Promise<Recargas>, aviso: string) {
  const r = await tentar(acao)
  if (!r) return false
  recargas.value = r
  avisar(aviso)
  await carregarSaldo()
  return true
}
function limparRecarga() {
  recarga.value = { id: null, nome: '', valor: '', dia: '' }
}
function editarRecarga(r: Recargas['recargas'][number]) {
  recarga.value = { id: r.id, nome: r.nome, valor: dinheiroParaCampo(r.valor), dia: r.dia }
}
async function salvarRecarga() {
  if (!recargaValida.value || salvandoRecarga.value) return
  salvandoRecarga.value = true
  const { id, nome, valor, dia } = recarga.value
  const body = { nome, valor: parseDinheiro(valor), dia }
  const ok = await mudarRecargas(
    () => (id ? $fetch<Recargas>(`/api/recargas/${id}`, { method: 'PATCH', body }) : $fetch<Recargas>('/api/recargas', { method: 'POST', body })),
    'Recarga salva',
  )
  salvandoRecarga.value = false
  if (ok) limparRecarga()
}
async function apagarRecarga(r: Recargas['recargas'][number]) {
  if (!confirm(`Apagar a recarga ${r.nome}? O que já caiu continua no saldo.`)) return
  const ok = await mudarRecargas(() => $fetch<Recargas>(`/api/recargas/${r.id}`, { method: 'DELETE' }), 'Recarga apagada')
  if (ok && recarga.value.id === r.id) limparRecarga()
}
async function salvarExtra() {
  if (!extraValida.value || salvandoRecarga.value) return
  salvandoRecarga.value = true
  const body = { nome: extra.value.nome, valor: parseDinheiro(extra.value.valor), dia: extra.value.dia }
  const ok = await mudarRecargas(() => $fetch<Recargas>('/api/recargas/extras', { method: 'POST', body }), 'Recarga extra salva')
  salvandoRecarga.value = false
  if (ok) extra.value = { nome: '', valor: '', dia: hoje }
}
async function apagarExtra(x: Recargas['extras'][number]) {
  if (!confirm(`Apagar a recarga extra ${x.nome}? ${x.situacao === 'somada' ? 'O valor sai do saldo.' : ''}`)) return
  await mudarRecargas(() => $fetch<Recargas>(`/api/recargas/extras/${x.id}`, { method: 'DELETE' }), 'Recarga extra apagada')
}

function diaCompleto(dia: string) {
  return `${diaCurto(dia)}/${dia.slice(0, 4)}`
}
async function mudarMarmitas(acao: () => Promise<Marmitas>, aviso: string) {
  if (salvandoMarmita.value) return false
  salvandoMarmita.value = true
  const r = await tentar(acao)
  salvandoMarmita.value = false
  if (!r) return false
  marmitas.value = r
  avisar(aviso)
  await carregarSaldo()
  return true
}
async function salvarReserva() {
  const valor = parseDinheiro(reservaTexto.value)
  if (valor === null) return
  const ok = await mudarMarmitas(
    () => $fetch<Marmitas>('/api/marmitas/reserva', { method: 'PUT', body: { valor } }),
    valor ? 'Reserva salva' : 'Reserva desligada',
  )
  if (ok) reservaTexto.value = ''
}
async function salvarMarmita() {
  if (!marmitaValida.value) return
  const body = { valor: parseDinheiro(marmita.value.valor), data: marmita.value.data }
  const ok = await mudarMarmitas(() => $fetch<Marmitas>('/api/marmitas', { method: 'POST', body }), 'Pagamento registrado')
  if (ok) marmita.value = { valor: '', data: hoje }
}
async function apagarMarmita(m: Marmitas['pagamentos'][number]) {
  if (!confirm(`Apagar o pagamento de ${diaCompleto(m.data)}?`)) return
  await mudarMarmitas(() => $fetch<Marmitas>(`/api/marmitas/${m.id}`, { method: 'DELETE' }), 'Pagamento apagado')
}

async function criarMercado() {
  const ok = await tentar(() => $fetch('/api/mercados', { method: 'POST', body: { nome: novoMercado.value } }))
  if (!ok) return
  novoMercado.value = ''
  await carregarMercados()
}
async function renomearMercado(m: Mercado, nome: string) {
  if (!nome.trim() || nome === m.nome) return
  await tentar(() => $fetch(`/api/mercados/${m.id}`, { method: 'PATCH', body: { nome } }))
  await carregarMercados()
}
async function apagarMercado(m: Mercado) {
  if (!confirm(`Apagar ${m.nome}?`)) return
  await tentar(() => $fetch(`/api/mercados/${m.id}`, { method: 'DELETE' }))
  await carregarMercados()
}

async function criarCategoria() {
  const ok = await tentar(() => $fetch('/api/categorias', { method: 'POST', body: { nome: novaCategoria.value } }))
  if (!ok) return
  novaCategoria.value = ''
  await recarregarCategorias()
}
async function renomearCategoria(c: Categoria, nome: string) {
  if (!nome.trim() || nome === c.nome) return
  await tentar(() => $fetch(`/api/categorias/${c.id}`, { method: 'PATCH', body: { nome } }))
  await recarregarCategorias()
}
async function apagarCategoria(c: Categoria) {
  if (!confirm(`Apagar a categoria ${c.nome}?`)) return
  await tentar(() => $fetch(`/api/categorias/${c.id}`, { method: 'DELETE' }))
  await recarregarCategorias()
}
async function mover(i: number, passo: number) {
  const ids = categorias.value.map((c) => c.id)
  const [id] = ids.splice(i, 1)
  ids.splice(i + passo, 0, id!)
  await tentar(() => $fetch('/api/categorias/ordem', { method: 'PUT', body: ids }))
  await recarregarCategorias()
}

async function lerArquivo(evento: Event) {
  const entrada = evento.target as HTMLInputElement
  const f = entrada.files?.[0]
  if (!f) return
  arquivo.value = f.name
  conteudo.value = await f.text()
  entrada.value = ''
  previa.value =
    (await tentar(() =>
      $fetch<Previa>('/api/importacao', { method: 'POST', body: { arquivo: f.name, conteudo: conteudo.value } }),
    )) ?? null
}

async function confirmarImportacao() {
  const r = await tentar(() =>
    $fetch<{ compras: number; itens: number }>('/api/importacao', {
      method: 'POST',
      body: { arquivo: arquivo.value, conteudo: conteudo.value, confirmar: true },
    }),
  )
  if (!r) return
  previa.value = null
  avisar(`${r.compras} compras importadas (${r.itens} itens)`)
  await Promise.all([carregarImportacoes(), recarregarItens(), carregarMercados(), recarregarCategorias()])
}

async function desfazer(imp: Importacao) {
  if (!confirm(`Desfazer a importação de ${imp.arquivo}? As ${imp.compras} compras dela serão apagadas.`)) return
  await tentar(() => $fetch(`/api/importacao/${imp.id}`, { method: 'DELETE' }))
  await carregarImportacoes()
}
</script>

<style scoped>
section {
  scroll-margin-top: 1rem;
}

.cresce {
  flex: 1;
  min-width: 0;
}

.ajuste {
  margin-top: 0.75rem;
}

.dia-ajuste {
  margin-top: 0.5rem;
  font-weight: normal;
}

.dica {
  margin: 0.4rem 0 0;
}

.simples {
  list-style: none;
  padding: 0;
  margin: 0.5rem 0 0;
  display: grid;
  gap: 0.3rem;
}

.lista input,
.lista select {
  min-height: 2.25rem;
  padding: 0.35rem 0.5rem;
}

.setas {
  display: flex;
}

.setas .icone {
  min-width: 2rem;
  font-size: 1rem;
}

.novo {
  margin-top: 0.5rem;
}

.resultado {
  margin-top: 0.5rem;
}

.link {
  color: inherit;
  text-decoration: none;
}

.previa {
  margin-top: 0.75rem;
}

.previa p {
  margin: 0 0 0.5rem;
}

.acoes {
  justify-content: flex-end;
  margin-top: 0.75rem;
}

.recarga {
  display: grid;
  gap: 0.5rem;
}

.recarga .dia {
  width: 4.5rem;
}

.recarga label {
  margin: 0;
}

.recarga input[type='date'] {
  flex: none;
  width: 10rem;
}

.recarga .acoes {
  margin-top: 0;
}

.recargas {
  margin-bottom: 0.75rem;
}

.recargas .detalhe {
  display: block;
  font-size: 0.8rem;
}

.versao {
  text-align: center;
  margin-top: 2rem;
}
</style>
