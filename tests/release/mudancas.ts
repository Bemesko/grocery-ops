// O que mudou de propósito nas regras desde a última release. Vale só para a tag citada: depois da
// próxima release, a entrada falha e sai daqui.
// Agentes de código: declare só a mudança que foi pedida. Se o teste acusar outra, conserte o código.
export interface Mudanca {
  /** Função de shared/utils cujo resultado mudou. */
  funcao: string
  /** O que muda para quem usa o app. */
  motivo: string
  /** Issue ou PR em que a mudança foi pedida. */
  pedido: string
  /** Última release, com que esta versão é comparada. */
  tag: string
}

export const mudancas: Mudanca[] = []
