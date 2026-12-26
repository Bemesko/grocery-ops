// O contrato (zod, conferido contra a API de verdade nos testes de integração) e os tipos que o front usa
// têm de ser iguais, campo por campo. Não há nada para rodar: uma diferença é erro de compilação no `make tipos`.
import type { z } from 'zod'
import type * as api from '../../shared/types/api.ts'
import type { BaseBudget, SemanaEvolucao } from '../../shared/utils/budget.ts'
import type { Embalagem } from '../../shared/utils/embalagem.ts'
import type { RespostaSincronizacao } from '../../shared/utils/offline.ts'

type Contrato = typeof import('../../shared/contratos/api.ts')

/** O tipo de cada schema. Schema novo entra aqui, com o mesmo nome. */
interface Tipos {
  embalagem: Embalagem
  baseBudget: BaseBudget
  mercado: Pick<api.Mercado, 'id' | 'nome'>
  categoria: api.Categoria
  configuracao: api.Configuracao
  versao: api.Versao
  importacao: api.Importacao
  compraNoHistorico: api.CompraNoHistorico
  itemDetalhe: api.ItemDetalhe
  listaItem: api.ListaItem
  respostaLista: api.RespostaLista
  compraItem: api.CompraItem
  compra: api.Compra
  respostaCompraAtual: api.RespostaCompraAtual
  resumoCompra: api.ResumoCompra
  conferenciaNota: api.ConferenciaNota
  respostaLeituraNota: api.RespostaLeituraNota
  semanaEvolucao: SemanaEvolucao
  gastos: api.Gastos
  saldo: api.Saldo
  marmitas: api.Marmitas
  recargas: api.Recargas
  estadoAlexa: api.EstadoAlexa
  respostaSugestoes: api.RespostaSugestoes
  itemResumo: api.ItemResumo
  respostaSincronizacao: RespostaSincronizacao
}

type Igual<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
/** O mesmo tipo escrito por extenso: `extends`, `Omit` e `&` não contam como diferença. */
type Extenso<T> = T extends object ? { [K in keyof T]: Extenso<T[K]> } : T

/** Os schemas que não batem com o tipo, ou que não têm um. */
type Diferentes = {
  [K in keyof Contrato]: K extends keyof Tipos
    ? Igual<Extenso<z.infer<Contrato[K]>>, Extenso<Tipos[K]>> extends true
      ? never
      : K
    : K
}[keyof Contrato]

type Nenhum<T extends never> = T
/** O erro de compilação aqui diz quais schemas são diferentes. */
export type ContratoIgualAosTipos = Nenhum<Diferentes>

// A comparação enxerga campo opcional, nulo e campo a mais, inclusive por dentro (caso ruim).
type Verdade<T extends true> = T
type Falso<T extends false> = T
export type Provas = [
  Verdade<Igual<Extenso<{ a: { b: 1 } & { c: 2 } }>, Extenso<{ a: { b: 1; c: 2 } }>>>,
  Falso<Igual<Extenso<{ a: { b?: 1 } }>, Extenso<{ a: { b: 1 } }>>>,
  Falso<Igual<Extenso<{ a: 1 | null }>, Extenso<{ a: 1 }>>>,
  Falso<Igual<Extenso<{ a: { b?: 1 }[] }>, Extenso<{ a: object[] }>>>,
]
