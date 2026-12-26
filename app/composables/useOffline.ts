// Lista e Mercado funcionam a partir do celular (#22): todo toque vira uma operação guardada aqui,
// a tela é `projetar(foto, fila)`, e o envio acontece por fora, quando o servidor responde. Com
// conexão o caminho é o mesmo, só que a fila esvazia na hora.
import type { ItemResumo } from '../../shared/types/api'
import type { Alvo, Foto, Operacao, RespostaSincronizacao, TipoOperacao } from '../../shared/utils/offline'
import { gravar, lerGuardado, type Mudanca, type Recusada } from '../utils/armazem'

/** fora: sem rede, servidor ou banco. login: o proxy do cluster pede para entrar de novo. */
export type Conexao = 'ok' | 'fora' | 'login'

const LIMITE_MS = 8_000
/** O primeiro carregamento traz tudo e não tem nada guardado para mostrar enquanto isso. */
const LIMITE_PRIMEIRO_MS = 20_000
const POR_ENVIO = 100
/** Falhas seguidas (5xx) da mesma operação até ela sair da frente das outras. */
const MAX_TENTATIVAS = 5
const CATALOGO_VELHO_MS = 60_000

const foto = shallowRef<Foto | null>(null)
const fila = shallowRef<Operacao[]>([])
const recusadas = shallowRef<Recusada[]>([])
const ids = shallowRef<Record<string, number>>({})
const conexao = ref<Conexao>('ok')
/** Operações paradas porque há outra compra em andamento. */
const esperando = shallowRef<Set<string>>(new Set())
const aberto = ref(false)

// Só desta sessão: ids provisórios que a tela ainda pode ter na mão (uma folha aberta, por exemplo).
const operacaoDoLocal = new Map<number, string>()
const itensLocais = new Map<number, { nome: string; categoriaId: number }>()
const tentativas = new Map<string, number>()
let ultimoLocal = 0
let catalogoEm = 0
let querCatalogo = true
let semArmazem = false
let rodando: Promise<void> | null = null
let abrindo: Promise<void> | null = null
let canal: BroadcastChannel | null = null

const visao = computed(() => (foto.value ? projetar(foto.value, fila.value, ids.value) : null))

function lembrarLocais(ops: Operacao[]) {
  for (const op of ops) {
    operacaoDoLocal.set(op.local, op.id)
    ultimoLocal = Math.min(ultimoLocal, op.local)
    if (op.corpo?.nome) {
      itensLocais.set(op.local - 1, { nome: op.corpo.nome as string, categoriaId: op.corpo.categoriaId as number })
    }
  }
}

async function guardar(m: Mudanca) {
  try {
    await gravar(m)
    canal?.postMessage('mudou')
  } catch (e) {
    console.error('IndexedDB', e)
    if (!semArmazem) avisar('Este navegador não está guardando os dados: não feche o app antes de enviar', 'erro')
    semArmazem = true
  }
}

async function carregarGuardado() {
  try {
    const g = await lerGuardado()
    lembrarLocais([...g.fila, ...g.recusadas.map((r) => r.op)])
    foto.value = g.foto
    fila.value = g.fila
    recusadas.value = g.recusadas
    ids.value = { ...ids.value, ...g.ids }
    espalharCatalogo()
  } catch (e) {
    console.error('IndexedDB', e)
    semArmazem = true
  }
}

/** As outras telas e componentes usam as mesmas categorias e itens (useApp.ts). */
function espalharCatalogo() {
  if (!foto.value) return
  useCategorias().categorias.value = foto.value.catalogo.categorias
  useItens().itens.value = foto.value.catalogo.itens
}

/** Lê o que está guardado, uma vez por abertura do app. */
function abrir(): Promise<void> {
  abrindo ??= (async () => {
    await carregarGuardado()
    aberto.value = true
    // Pede ao navegador para não apagar os dados sozinho quando faltar espaço.
    navigator.storage?.persist?.().catch(() => {})
    if ('BroadcastChannel' in window) {
      canal = new BroadcastChannel('grocery-ops')
      canal.onmessage = () => carregarGuardado()
    }
  })()
  return abrindo
}

async function pedir(ops: Operacao[], catalogo: boolean): Promise<RespostaSincronizacao | null> {
  try {
    const r = await fetch('/api/sincronizar', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ ops: ops.map(({ linha: _l, nome: _n, ...op }) => op), catalogo }),
      // Sessão vencida: o proxy redireciona para o login em outro endereço. Seguir daria um erro de
      // CORS igual ao de falta de rede, e o app, que abre do cache, nunca pediria para entrar.
      redirect: 'manual',
      signal: AbortSignal.timeout(foto.value ? LIMITE_MS : LIMITE_PRIMEIRO_MS),
    })
    if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) {
      conexao.value = 'login'
      return null
    }
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const corpo = (await r.json()) as RespostaSincronizacao
    conexao.value = 'ok'
    return corpo
  } catch {
    conexao.value = 'fora'
    return null
  }
}

async function receber(enviadas: Operacao[], r: RespostaSincronizacao) {
  const porId = new Map(enviadas.map((o) => [o.id, o]))
  const saem = new Set<string>()
  const novosIds = { ...ids.value }
  const recusar: Recusada[] = []
  const espera = new Set<string>()
  for (const { id, estado, entidade, erro } of r.resultados) {
    const op = porId.get(id)
    if (!op) continue
    if (estado === 'ok') {
      saem.add(id)
      if (entidade) novosIds[id] = entidade
      if (op.tipo === 'compra.finalizar') avisarCompraEnviada(op, entidade ?? null)
    } else if (estado === 'esperar') {
      espera.add(id)
    } else {
      const n = (tentativas.get(id) ?? 0) + 1
      tentativas.set(id, n)
      if (estado === 'erro' && n < MAX_TENTATIVAS) continue
      saem.add(id)
      const mensagem = erro?.mensagem ?? 'O servidor recusou'
      const destino = estado === 'erro' ? 'guardar' : aoRecusar(op, erro ?? { status: 400 })
      if (destino === 'guardar') recusar.push({ id, op, mensagem })
      if (destino === 'avisar') avisar(`${op.nome ? `${op.nome}: ` : ''}${mensagem}`, 'erro')
    }
  }
  if (recusar.length) {
    avisar('O servidor não aceitou uma mudança. Ela está em Ajustes', 'erro', {
      rotulo: 'Ver',
      executar: () => navigateTo('/ajustes#envio'),
    })
  }
  const novaFoto: Foto = {
    em: new Date().toISOString(),
    lista: r.lista,
    atual: r.atual,
    catalogo: r.catalogo ?? foto.value!.catalogo,
  }
  const restam = fila.value.filter((o) => !saem.has(o.id))
  const todasRecusadas = [...recusadas.value, ...recusar]
  // No disco, só os ids que alguma operação guardada ainda usa.
  const usados = new Set(
    [...restam, ...todasRecusadas.map((x) => x.op)].flatMap((o) =>
      [o.alvo, o.compra].flatMap((a) => (typeof a === 'object' ? [a.op] : [])),
    ),
  )
  await guardar({
    tirar: [...saem],
    recusar,
    foto: novaFoto,
    ids: Object.fromEntries(Object.entries(novosIds).filter(([op]) => usados.has(op))),
  })
  // Pode ter entrado operação nova enquanto gravava: tira só as resolvidas.
  fila.value = fila.value.filter((o) => !saem.has(o.id))
  recusadas.value = todasRecusadas
  ids.value = novosIds
  foto.value = novaFoto
  esperando.value = espera
  if (r.catalogo) {
    catalogoEm = Date.now()
    querCatalogo = false
    espalharCatalogo()
  }
}

/** Compra que ficou guardada: quem finalizou com conexão já está vendo o resumo. */
function avisarCompraEnviada(op: Operacao, id: number | null) {
  if (Date.now() - Date.parse(op.em) < 6_000) return
  avisar('Compra enviada', 'info', id ? { rotulo: 'Ver', executar: () => navigateTo(`/compras/${id}?nova=1`) } : undefined)
}

async function ciclo() {
  await abrir()
  try {
    for (;;) {
      const enviar = comEncerradas(fila.value).slice(0, POR_ENVIO)
      const catalogo = querCatalogo || !foto.value || Date.now() - catalogoEm > CATALOGO_VELHO_MS || mudamItens(foto.value, enviar, ids.value)
      const r = await pedir(enviar, catalogo)
      if (!r) return
      await receber(enviar, r)
      if (r.resultados.some((x) => x.estado === 'erro')) return
      if (!fila.value.some((o) => !esperando.value.has(o.id))) return
    }
  } finally {
    // Aqui, e não num .finally(): uma operação que chegue logo depois já começa outra rodada.
    rodando = null
  }
}

/** Envia o que está na fila e atualiza a foto. Uma rodada por vez: quem chama durante uma espera por ela. */
function sincronizar({ catalogo = false } = {}): Promise<void> {
  if (catalogo) querCatalogo = true
  rodando ??= ciclo()
  return rodando
}

/** Id da tela → como o servidor o conhece. */
function alvo(id: number): Alvo {
  const op = id < 0 ? operacaoDoLocal.get(id) : undefined
  return op ? { op } : id
}

/** Id atual de algo que pode ter sido criado sem conexão e já enviado. */
function idAtual(id: number): number {
  const op = id < 0 ? operacaoDoLocal.get(id) : undefined
  return (op && ids.value[op]) || id
}

/** Item da tela → campos do corpo. Um item criado sem conexão vai pelo nome. */
function corpoDoItem(itemId: number): Record<string, unknown> {
  return itemId < 0 ? { ...itensLocais.get(itemId) } : { itemId }
}

type Dados = Omit<Operacao, 'id' | 'tipo' | 'em' | 'local' | 'encerrada'>

/** Guarda a operação, mostra o efeito na hora e tenta enviar. */
async function registrar(tipo: TipoOperacao, dados: Dados = {}): Promise<Operacao> {
  ultimoLocal = Math.min(ultimoLocal - 2, -Date.now() * 2)
  const op: Operacao = JSON.parse(
    JSON.stringify({ ...dados, id: crypto.randomUUID(), tipo, em: new Date().toISOString(), local: ultimoLocal }),
  )
  lembrarLocais([op])
  await guardar({ guardar: [op] })
  fila.value = [...fila.value.filter((o) => o.id !== op.id), op]
  sincronizar()
  return op
}

async function tentarDeNovo() {
  const ops = recusadas.value.map((r) => r.op)
  for (const op of ops) tentativas.delete(op.id)
  await guardar({ guardar: ops, tirarRecusadas: ops.map((o) => o.id) })
  recusadas.value = []
  fila.value = [...fila.value, ...ops].sort((a, b) => b.local - a.local)
  await sincronizar()
}

async function descartarRecusada(id: string) {
  await guardar({ tirarRecusadas: [id] })
  recusadas.value = recusadas.value.filter((r) => r.id !== id)
}

/** Compra deste celular parada porque o outro está com uma em andamento: o mercado da outra. */
const outraCompra = computed(() =>
  fila.value.some((o) => o.tipo === 'compra.comecar' && esperando.value.has(o.id))
    ? (foto.value?.atual.compra?.mercado ?? null)
    : null,
)

export function useOffline() {
  return {
    aberto,
    foto,
    fila,
    recusadas,
    visao,
    conexao,
    outraCompra,
    itens: computed<ItemResumo[]>(() => visao.value?.itens ?? []),
    ids,
    abrir,
    sincronizar,
    registrar,
    alvo,
    idAtual,
    corpoDoItem,
    tentarDeNovo,
    descartarRecusada,
  }
}
