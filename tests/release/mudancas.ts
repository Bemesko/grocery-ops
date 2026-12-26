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
  { funcao: 'lerEmbalagem', motivo: 'ponto é sempre de milhar: "1.500 ml" é 1500 ml', pedido: 'pedido do dono em 26/12/2026', tag: 'v1.0.0' },
  { funcao: 'parseNumero', motivo: 'ponto é sempre de milhar; "4.59" é recusado', pedido: 'pedido do dono em 26/12/2026', tag: 'v1.0.0' },
  { funcao: 'parseDinheiro', motivo: 'ponto é sempre de milhar; "4.59" é recusado', pedido: 'pedido do dono em 26/12/2026', tag: 'v1.0.0' },
  { funcao: 'totalItem', motivo: 'meio centavo exato arredonda para cima; antes o ponto flutuante tirava 1 centavo em alguns pesos', pedido: 'bug achado pelas propriedades (o dono pediu para corrigir todos)', tag: 'v1.0.0' },
  { funcao: 'quantidadeDoTexto', motivo: 'lê a unidade anotada: "300 g" num item por kg é 0,3', pedido: '#127', tag: 'v1.0.0' },
  { funcao: 'quantidadeEstimada', motivo: '"300 g" não vira mais 300 kg na estimativa', pedido: '#127', tag: 'v1.0.0' },
  { funcao: 'projetar', motivo: 'a tela sem conexão usa as mesmas contas corrigidas, guarda o preço por unidade e por kg em separado e mostra o mesmo que o servidor vai gravar', pedido: '#127, #134 e modelo celular × servidor', tag: 'v1.0.0' },
  { funcao: 'referenciasDoItem', motivo: 'cada preço diz se é por unidade ou por kg, e só vêm os da unidade pedida', pedido: '#134', tag: 'v1.0.0' },
  { funcao: 'detectarReduflacao', motivo: 'preço anterior de menos de meio centavo por kg/L/un: sem reduflação, em vez de porcentagem infinita', pedido: 'bug achado pelo modelo celular × servidor (o dono pediu para corrigir todos)', tag: 'v1.0.0' },
]
