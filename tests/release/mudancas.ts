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

export const mudancas: Mudanca[] = [
  { funcao: 'formatarEmbalagem', motivo: '1000 g aparece sem ponto de milhar; antes a folha de preço lia "1.000 g" de volta como 1 g', pedido: 'bug achado pelas propriedades (o dono pediu para corrigir todos)', tag: 'v1.0.0' },
  { funcao: 'lerEmbalagem', motivo: '"1.500 ml" é 1500 ml, e não 1,5 ml', pedido: 'bug achado pelas propriedades (o dono pediu para corrigir todos)', tag: 'v1.0.0' },
  { funcao: 'totalItem', motivo: 'meio centavo exato arredonda para cima; antes o ponto flutuante tirava 1 centavo em alguns pesos', pedido: 'bug achado pelas propriedades (o dono pediu para corrigir todos)', tag: 'v1.0.0' },
  { funcao: 'quantidadeDoTexto', motivo: 'lê a unidade anotada: "300 g" num item por kg é 0,3', pedido: '#127', tag: 'v1.0.0' },
  { funcao: 'quantidadeEstimada', motivo: '"300 g" não vira mais 300 kg na estimativa', pedido: '#127', tag: 'v1.0.0' },
  { funcao: 'projetar', motivo: 'a tela sem conexão usa as mesmas contas corrigidas', pedido: '#127', tag: 'v1.0.0' },
]
