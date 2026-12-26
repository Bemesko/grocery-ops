// Lista fechada: o que cada regra de arquitetura deixa passar, e por quê. O assunto é o que a
// mensagem de erro mostra. Uma entrada que não casa com nada falha.
// Agentes de código: nunca acrescente nem mude uma entrada sem a aprovação do dono para ela.
import type { Regra } from './regras.ts'

export interface Excecao {
  assunto: string
  motivo: string
}

export const excecoes: Partial<Record<Regra, Excecao[]>> = {
  'shared-puro': [
    { assunto: 'shared/utils/datas.ts: new Date()', motivo: 'valor padrão de hojeSP(), o único lugar que lê o relógio' },
  ],
  // docs/produto-v1.md, "Sem conexão": "Precisam do servidor: ler a nota, mudar nome e categoria de um item, adiar sugestão".
  'gravar-pela-fila': [
    { assunto: 'app/pages/index.vue: POST /api/alexa/sincronizar', motivo: 'só pede ao servidor para ler a lista da Alexa' },
    { assunto: 'app/pages/index.vue: POST /api/itens/:x/adiar-sugestao', motivo: 'adiar sugestão precisa do servidor' },
    { assunto: 'app/pages/index.vue: PATCH /api/itens/:x', motivo: 'mudar nome e categoria de um item precisa do servidor' },
    { assunto: 'app/pages/mercado.vue: POST /api/compras/:x/nfce', motivo: 'ler a nota precisa do servidor' },
  ],
  'tabelas-limpas': [
    { assunto: 'categoria', motivo: 'vem do seed das migrações, e os testes usam os ids dela' },
    { assunto: 'configuracao', motivo: 'vem do seed das migrações; limpar() volta o valor padrão' },
  ],
}
