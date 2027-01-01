import type { Categoria, ItemResumo } from '../../shared/types/api'

export interface Aviso {
  texto: string
  tipo: 'info' | 'erro'
  /** Botão no toast (ex.: "Desfazer"). */
  acao?: { rotulo: string; executar: () => unknown }
}

export const useAviso = () => useState<Aviso | null>('aviso', () => null)

export function avisar(texto: string, tipo: Aviso['tipo'] = 'info', acao?: Aviso['acao']) {
  const aviso = useAviso()
  const novo: Aviso = { texto, tipo, acao }
  aviso.value = novo
  setTimeout(
    () => {
      // useState guarda um proxy reativo: compara com o objeto original.
      if (aviso.value && toRaw(aviso.value) === novo) aviso.value = null
    },
    acao ? 5000 : 3500,
  )
}

/** Sem resposta do servidor: falta de rede, queda ou o redirecionamento do login (sem status). */
const semResposta = (e: unknown) => (e as Error)?.name === 'FetchError' && !(e as { status?: number }).status

/** O proxy na frente do app responde, mas o app não (502, 503, 504), ou o app está sem banco. */
const servidorFora = (e: unknown) => ehSemBanco(e) || [502, 503, 504].includes((e as { status?: number })?.status ?? 0)

export function mensagemErro(e: unknown): string {
  if (semResposta(e)) return 'Sem conexão com o servidor'
  const dados = (e as { data?: { message?: string } })?.data
  return dados?.message ?? (e as Error)?.message ?? 'Algo deu errado'
}

/** 503 marcado pela API (`data.semBanco`, veja server/utils/db.ts). */
export function ehSemBanco(e: unknown): boolean {
  const corpo = (e as { data?: { data?: { semBanco?: boolean } } })?.data
  return Boolean(corpo?.data?.semBanco)
}

/** A tela atual pediu algo e o servidor não estava lá: recarrega quando ele volta (FaixaConexao). */
export const useFalhouSemServidor = () => useState<boolean>('falhou-sem-servidor', () => false)

/**
 * Executa uma ação que precisa do servidor. Erro comum vira um aviso; servidor fora liga a faixa
 * fixa. Devolve undefined se falhou. Lista e Mercado não passam por aqui: usam useOffline().
 */
export async function tentar<T>(acao: () => Promise<T>): Promise<T | undefined> {
  const falhou = useFalhouSemServidor()
  try {
    return await acao()
  } catch (e) {
    if (semResposta(e) || servidorFora(e)) {
      falhou.value = true
      const { conexao, sincronizar } = useOffline()
      if (conexao.value === 'ok') conexao.value = 'fora'
      // Confirma o que houve: queda ou login vencido.
      sincronizar()
      avisar('Precisa de conexão com o servidor', 'erro')
    } else avisar(mensagemErro(e), 'erro')
    return undefined
  }
}

/** Link de nota recebido pelo Compartilhar, levado de /compartilhar para Compras (compra nova). */
export const useNotaCompartilhada = () => useState<string | null>('nota-compartilhada', () => null)

/** Itens conhecidos (sugestões ao digitar e preços pré-preenchidos), compartilhados entre as telas. */
export function useItens() {
  const itens = useState<ItemResumo[]>('itens', () => [])
  const recarregar = async () => {
    itens.value = await $fetch<ItemResumo[]>('/api/itens')
  }
  return { itens, recarregar }
}

export function useCategorias() {
  const categorias = useState<Categoria[]>('categorias', () => [])
  const recarregar = async () => {
    categorias.value = await $fetch<Categoria[]>('/api/categorias')
  }
  const ordem = computed(() => new Map(categorias.value.map((c) => [c.id, c.ordem])))
  const nome = computed(() => new Map(categorias.value.map((c) => [c.id, c.nome])))
  /** Categoria padrão de item novo: "Outros" (ou a última, se não houver). */
  const outros = computed(
    () => categorias.value.find((c) => normalizarNome(c.nome) === 'outros')?.id ?? categorias.value.at(-1)?.id ?? null,
  )
  return { categorias, recarregar, ordem, nome, outros }
}

/** Agrupa por categoria, na ordem dos corredores. */
export function agruparPorCategoria<T extends { categoriaId: number }>(
  linhas: T[],
  categorias: Categoria[],
): { categoria: Categoria; linhas: T[] }[] {
  return categorias
    .map((categoria) => ({ categoria, linhas: linhas.filter((l) => l.categoriaId === categoria.id) }))
    .filter((g) => g.linhas.length)
}

const ATUALIZAR_A_CADA_MS = 5000

/** Repete `acao` enquanto a tela está visível; também ao voltar para o app. */
export function useAtualizacaoPeriodica(acao: () => unknown, ms = ATUALIZAR_A_CADA_MS) {
  let timer: ReturnType<typeof setInterval> | undefined
  const aoMudarVisibilidade = () => {
    if (document.visibilityState === 'visible') acao()
  }
  onMounted(() => {
    timer = setInterval(() => {
      if (document.visibilityState === 'visible') acao()
    }, ms)
    document.addEventListener('visibilitychange', aoMudarVisibilidade)
    window.addEventListener('focus', aoMudarVisibilidade)
  })
  onBeforeUnmount(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', aoMudarVisibilidade)
    window.removeEventListener('focus', aoMudarVisibilidade)
  })
}
