// Formatos das respostas da API (server/api), usados pelas páginas em app/.
import type { BaseBudget, SemanaEvolucao } from '../utils/budget'
import type { Embalagem, Reduflacao } from '../utils/embalagem'

export type Unidade = 'un' | 'kg'

/** Um valor para cada unidade: por unidade e por kg nunca se somam nem se comparam (#134). */
export type PorUnidade<T> = Partial<Record<Unidade, T>>

export interface Categoria {
  id: number
  nome: string
  ordem: number
  /** Quantos itens estão nela. */
  itens: number
}

export interface Mercado {
  id: number
  nome: string
}

export interface PrecoReferencia {
  preco: number
  quantidade: number
  variante: string | null
  data: string
  embalagem: Embalagem | null
}

export interface ItemResumo {
  id: number
  nome: string
  categoriaId: number
  unidade: Unidade
  usos: number
  /** Linhas de compra com o item: com alguma, o item não pode ser apagado. */
  compras: number
  /** Outros nomes do item (busca e lista da Alexa). */
  aliases: string[]
  /** Embalagem habitual (opcional): base das estimativas quando os mercados vendem tamanhos diferentes. */
  embalagem: Embalagem | null
  /** Quantidade da última compra em cada unidade; null = nunca comprado. */
  ultimaQuantidade: PorUnidade<number> | null
  /** Último preço por mercado (chave = id do mercado) e unidade. */
  precos: Record<string, PorUnidade<PrecoReferencia>>
}

/** Uma compra do item, na tela dele. */
export interface HistoricoDoItem {
  compraId: number
  data: string
  mercadoId: number
  mercado: string
  unidade: Unidade
  quantidade: number
  precoUnitario: number
  precoCheio: number | null
  variante: string | null
  embalagem: Embalagem | null
  /** Preço por kg, L ou un, quando a embalagem é conhecida. */
  precoBase: number | null
  /** Contra a compra anterior no mesmo mercado. */
  reduflacao: Reduflacao | null
  total: number
}

export interface ItemDetalhe {
  item: {
    id: number
    nome: string
    categoriaId: number
    categoria: string
    unidade: Unidade
    embalagem: Embalagem | null
    aliases: string[]
    /** Compras com o item: com alguma, ele não pode ser apagado. */
    emCompras: number
  }
  ultimoPorMercado: HistoricoDoItem[]
  compras: HistoricoDoItem[]
}

export interface ListaItem {
  id: number
  itemId: number
  nome: string
  categoriaId: number
  unidade: Unidade
  quantidade: string | null
  /** Marca ou variante desejada (ex.: "integral 1 L"). */
  variante: string | null
  prioritario: boolean
  nestaIda: boolean
  criadoEm: string
  /** De onde o item entrou na lista: o app ou a lista de compras da Alexa. */
  origem: 'app' | 'alexa'
  /** Estimativa por mercado (chave = id do mercado), em centavos. */
  estimativas: Record<string, number>
  /** Mercados cuja estimativa foi convertida por kg/L (embalagem de outro tamanho, #12). */
  porConteudo: number[]
}

export interface RespostaLista {
  itens: ListaItem[]
  mercados: Mercado[]
  budget: BaseBudget
  compraAtual: { id: number; mercadoId: number; mercado: string } | null
}

/** Item que costuma voltar à lista e está perto de acabar até a próxima ida (#19). */
export interface Sugestao {
  itemId: number
  nome: string
  categoriaId: number
  /** Dia da última compra. */
  ultimaCompra: string
  diasDesde: number
  /** Dias que a última compra costuma durar. */
  duracaoDias: number
  /** Quantos dias de compra entraram na conta. */
  compras: number
}

export interface RespostaSugestoes {
  sugestoes: Sugestao[]
}

export interface Variacao {
  /** Preço anterior: da unidade/kg, ou por conteúdo quando `porConteudo`. */
  anterior: number
  percentual: number
  /** null = mesmo mercado; senão o nome do mercado comparado. */
  outroMercado: string | null
  /** '/kg', '/L' ou '/un' quando as embalagens diferem e a comparação é por conteúdo. */
  porConteudo: string | null
  /** A embalagem encolheu e o preço por conteúdo subiu. */
  reduflacao: Reduflacao | null
}

export interface CompraItem {
  id: number
  itemId: number
  nome: string
  categoriaId: number
  unidade: Unidade
  quantidade: number
  precoUnitario: number
  precoCheio: number | null
  variante: string | null
  embalagem: Embalagem | null
  daLista: boolean | null
  /** A linha da lista que esta atende: a mesma pessoa pode tirar o item da lista e anotar de novo. */
  listaItemId: number | null
  total: number
  /** Preço ainda não informado (#52): o total usa a estimativa. */
  precoPendente: boolean
  /** Unidades de um item comprado por kg (#51), só informativo. */
  unidades: number | null
  variacao: Variacao | null
}

/** O que a folha de preço envia ao registrar ou corrigir uma linha do carrinho. */
export interface DadosLinha {
  unidade: Unidade
  quantidade: number
  /** null com `precoPendente`: o servidor usa a estimativa. */
  precoUnitario: number | null
  precoPendente: boolean
  /** Só para itens por kg. */
  unidades: number | null
  precoCheio: number | null
  variante: string | null
  /** Só para itens por unidade. */
  embalagem: Embalagem | null
  categoriaId: number | null
}

export interface Compra {
  id: number
  mercadoId: number
  mercado: string
  status: 'em_andamento' | 'finalizada' | 'cancelada'
  data: string
  origem: 'app' | 'importacao' | 'nfce' | 'manual'
  totalNota: number | null
  /** Total oficial (#48): o da nota fiscal quando existe, senão a soma dos itens. */
  total: number
  /** Soma dos itens (a divergência compara com a nota). */
  totalItens: number
}

/** Uma linha do histórico de compras. */
export interface CompraNoHistorico extends Omit<Compra, 'totalItens'> {
  itens: number
}

export interface PendenteMercado {
  listaItemId: number
  itemId: number
  nome: string
  categoriaId: number
  unidade: Unidade
  quantidade: string | null
  variante: string | null
  prioritario: boolean
  nestaIda: boolean
  estimativa: number | null
  /** A estimativa veio de outro mercado. */
  estimativaOutroMercado: boolean
}

export interface RespostaCompraAtual {
  compra: Compra | null
  itens: CompraItem[]
  pendentes: PendenteMercado[]
  budget: BaseBudget
}

export interface ResumoCompra {
  compra: Compra
  itens: CompraItem[]
  budget: BaseBudget | null
  topItens: CompraItem[]
  foraDaLista: { quantidade: number; total: number }
  altas: CompraItem[]
  baixas: CompraItem[]
  /** (total do app − total da nota) / total da nota. */
  divergencia: number | null
}

export interface LinhaConferencia {
  ordem: number
  codigo: string | null
  descricao: string
  quantidade: number
  /** Unidade comercial da nota (UN, KG, PCT…). */
  unidade: string
  /** Preço cheio da unidade. */
  unitario: number
  /** Valor da linha antes do desconto. */
  total: number
  /** Desconto da linha como veio da nota; null = a nota não diz (página simples). */
  descontoNota: number | null
  /** Desconto da linha: o da nota ou, sem ele, o tirado do preço anotado do par. */
  desconto: number
  /** Pago na linha: total − desconto. */
  pago: number
  ean: string | null
  embalagem: Embalagem | null
  /** Nome sugerido para criar um item a partir desta linha. */
  nomeSugerido: string
  /** Par da linha: confirmado (gravado), certo ou sugerido (calculados), ou nenhum. */
  compraItemId: number | null
  nivel: 'confirmado' | 'certo' | 'sugerido' | null
}

/** Nota fiscal de uma compra e o casamento das linhas com os itens anotados. */
export interface ConferenciaNota {
  /** sem_nota: nada lido; pendente: o link está guardado, mas a nota não pôde ser lida. */
  estado: 'sem_nota' | 'pendente' | 'lida' | 'conferida'
  url: string | null
  chave: string | null
  emitente: string | null
  emitidaEm: string | null
  total: number | null
  desconto: number | null
  aPagar: number | null
  /**
   * Desconto da nota que nenhuma linha explica (positivo ou negativo): não é distribuído,
   * fica como diferença entre o total da nota e os itens.
   */
  descontoSemItem: number
  linhas: LinhaConferencia[]
  /** Itens anotados (compra_item) sem par na nota. */
  anotadosSemPar: number[]
}

export type ResultadoLeitura = 'ok' | 'verificacao' | 'limite' | 'erro'

export interface RespostaLeituraNota {
  resultado: ResultadoLeitura
  mensagem: string | null
  conferencia: ConferenciaNota
}

/** Uma decisão da conferência para uma linha da nota. */
export interface DecisaoLinha {
  ordem: number
  /** Par com um item anotado. */
  compraItemId?: number
  /** Linha que não foi anotada: entra na compra como este item (existente ou novo). */
  itemId?: number
  nome?: string
  categoriaId?: number
  /** Fica de fora da compra (ex.: sacola). */
  ignorar?: boolean
}

export interface GastoItem {
  itemId: number
  nome: string
  total: number
  quantidades: PorUnidade<number>
  /** Conteúdo total (kg ou L) das linhas em unidades com embalagem; null se não dá para somar. */
  conteudo: { qtd: number; base: 'kg' | 'l' } | null
}

export interface Gastos {
  tipo: 'mes' | 'trimestre' | 'semestre' | 'ano'
  /** AAAA-MM, AAAA-Tn, AAAA-Sn ou AAAA. */
  periodo: string
  inicio: string
  fim: string
  /** Meses com compras finalizadas (AAAA-MM), do mais recente ao mais antigo. */
  meses: string[]
  total: number
  compras: number
  /** Total de cada mês do período (no trimestre, os 3 meses). */
  porMes: { mes: string; total: number }[]
  /** Com todos os itens de cada categoria, para o drill-down. */
  porCategoria: { categoriaId: number; categoria: string; total: number; itens: GastoItem[] }[]
  porMercado: { mercado: string; total: number }[]
  topItens: GastoItem[]
  /** Só compras em que se sabe se o item estava na lista. */
  foraDaLista: { total: number; conhecido: number }
  /** Budget × gasto por semana (só no mês). */
  semanas: SemanaEvolucao[] | null
  /** Saldo do VR depois do que o mês já gastou (mês futuro: as recargas dele); null sem saldo conhecido. */
  saldo: number | null
  /** Marmitas pagas com o VR no mês, fora de `total` (só no mês; null sem reserva nem pagamento). */
  marmitas: { total: number; reserva: number; restante: number } | null
  /** Mês futuro: as semanas são projetadas pelo saldo e pelas recargas, sem gasto. */
  projecao: boolean
}

/** Sincronização com a lista de compras da Alexa (via Home Assistant). */
export interface EstadoAlexa {
  /** HA_URL, HA_TOKEN e HA_TODO_ENTITY configurados. */
  ligada: boolean
  /** Última rodada (ISO), com ou sem erro. */
  ultimaEm: string | null
  /** Itens que entraram na lista na última rodada. */
  importados: number
  erro: string | null
  /** Última rodada que deu certo (ISO); null se nenhuma desde que o servidor subiu. */
  ultimoSucessoEm: string | null
  /** Rodadas seguidas que falharam (0 = a última deu certo). */
  falhasSeguidas: number
}

export interface Configuracao {
  /** 0 = segunda … 6 = domingo. */
  diaPreferido: number
}

export interface Versao {
  version: string
}

/** Uma importação de CSV, com o total oficial das compras dela. */
export interface Importacao {
  id: number
  arquivo: string
  criadaEm: string
  compras: number
  total: number
}

export interface Saldo {
  budget: BaseBudget
  ajustes: { id: number; em: string; saldo: number }[]
}

/** Reserva do VR para marmitas e os pagamentos. */
export interface Marmitas {
  /** Valor reservado no mês atual (0 = sem reserva). */
  reserva: number
  /** Pago no mês atual. */
  total: number
  /** Ainda guardado no mês atual. */
  restante: number
  /** Últimos 6 meses completos com pagamento; null sem nenhum. */
  recente: { meses: number; media: number; maior: number } | null
  pagamentos: { id: number; data: string; valor: number }[]
}

/** Recargas do VR cadastradas em Ajustes. */
export interface Recargas {
  recargas: {
    id: number
    nome: string
    valor: number
    /** Dia do mês (1–31; em mês mais curto, o último dia). */
    dia: number
    /** Próximo dia em que ela cai, depois de hoje. */
    proxima: string
  }[]
  extras: {
    id: number
    nome: string
    valor: number
    dia: string
    /** `incluida`: caiu antes do último ajuste de saldo, que já conta com ela. */
    situacao: 'futura' | 'somada' | 'incluida' | 'sem_saldo'
  }[]
}
