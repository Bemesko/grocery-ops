// Peças comuns dos testes de arquitetura (o mesmo desenho do Bemesko/homelab, docs/adr/037).
//
// Uma regra é uma função que recebe dados e devolve violações: o teste a roda no repositório e também
// num caso ruim, que tem de falhar. `conferir` tira as exceções aprovadas e monta a mensagem de erro.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { babelParse, parse as lerSfc, walk } from 'vue/compiler-sfc'
import { excecoes, type Excecao } from './excecoes.ts'

export const RAIZ = new URL('../../', import.meta.url).pathname

/** Regras e como consertar cada uma. */
export const REGRAS = {
  camadas: 'shared/ é usado no front e na API: não depende de nenhum dos dois. app/ fala com server/ só por HTTP (/api). Mova o código comum para shared/.',
  'shared-puro': 'receba o valor por parâmetro (ex.: `hoje`), como em shared/utils/recompra.ts. Uma regra que lê o relógio ou a rede não dá para testar nem para repetir no celular.',
  'gravar-pela-fila': 'na Lista e no Mercado, grave com `registrar(...)` de useOffline: a mudança fica no celular e é enviada depois (docs/produto-v1.md, "Sem conexão").',
  'operacoes-completas': 'uma ação nova precisa do tipo em `TipoOperacao`, do efeito em `projetar` (shared/utils/offline.ts) e do efeito em `executar` (server/utils/sincronizacao.ts).',
  'total-oficial': 'use a view `compra_total`: o total de uma compra é o da nota e, sem ela, a soma dos itens (docs/produto-v1.md, "Fechar a compra").',
  'migracoes-publicadas': 'desfaça a mudança e crie uma migração nova no fim da lista: a publicada já rodou no banco de produção e não roda de novo.',
  'tabelas-limpas': 'acrescente a tabela a TABELAS (tests/apoio/ambiente.ts): sem isso, um teste herda os dados do anterior.',
  'imagens-por-digest': 'escreva a imagem como `nome:tag@sha256:...`.',
  'versoes-iguais': 'atualize os dois lugares juntos: uma versão só em um deles faz o teste rodar em algo diferente da produção.',
  'saude-e-porta': 'a porta e as sondas são um contrato entre o código, o Dockerfile e deploy/base: mude todos juntos.',
  'logs-sem-dados-pessoais': 'use `log()` com uma chave de CHAVES_DE_LOG. Nome, CPF, link da nota e itens da lista nunca vão para o log.',
  'sql-parametrizado': 'use o template `sql`...``, que passa os valores como parâmetros.',
  'leituras-com-contrato': 'acrescente o schema da resposta em shared/contratos/api.ts, o tipo dele em tests/tipos/contratos.ts e a rota em LEITURAS (tests/apoio/rotas.ts).',
  'promessas-esperadas': 'use `await` (ou `.catch(...)`, se for de propósito em segundo plano). No driver `postgres`, a consulta sem `await` nem chega a rodar.',
  'gravar-sem-atalho': 'na Lista e no Mercado, grave com `registrar(...)` de useOffline. Um `$fetch` com outro nome, ou dentro de uma função de app/utils ou app/composables, também se perde sem conexão.',
  'logs-sem-texto-livre': 'registre um id, uma contagem ou um valor de lista fechada. Texto livre pode levar nome, CPF ou link da nota para o log.',
  'tipos-sem-escape': 'dê o tipo certo (ex.: sql<Tipo[]>`...`) ou estreite o valor com um `if`. `any`, `as unknown as` e `@ts-ignore` desligam a checagem.',
  'corpo-validado': 'leia o corpo com `lerCorpo(event)` ou `lerListaDeIds(event)` (server/utils/entrada.ts): eles recusam o formato errado com 400, e sem isso o banco responde 500.',
  'dia-de-sao-paulo': 'use hojeSP(), meioDiaSP() e as contas de shared/utils/datas.ts, ou `at time zone` no SQL. O container roda em UTC: à noite, o dia dele já é o seguinte (docs/produto-v1.md, "Regras de cálculo").',
  'dinheiro-ocultavel': 'mostre o valor com formatarDinheiro(): é ele que respeita o "Ocultar valores" (docs/produto-v1.md, "Configurações").',
  'numero-brasileiro': 'leia com parseNumero() ou parseDinheiro(): parseFloat entende "1.500" como 1,5 (docs/produto-v1.md, "Valores").',
  'saida-para-fora': 'o servidor só fala com a SEFAZ (server/utils/nfce.ts, por dentro de chamadaExterna) e com o Home Assistant (server/utils/alexa.ts). O link da nota abre a nota inteira e não pode ir para os traces (docs/produto-v1.md, "Nota fiscal (NFC-e)").',
  'otel-fora-do-app': 'server/ usa só a API (@opentelemetry/api e core). O SDK e as instrumentações ficam em otel/, carregados com `node --import`, e só ligam com OTEL_EXPORTER_OTLP_ENDPOINT.',
  'teste-fora-da-producao': 'essas variáveis desviam o app para servidores falsos: só tests/apoio/ambiente.ts as define.',
  'ci-ok-completo': 'acrescente o job ao `needs` de ci-ok (.github/workflows/ci.yaml): é o único check obrigatório, e um job fora dele pode falhar sem travar o PR.',
  'numeros-da-especificacao': 'a especificação manda: conserte o código, ou mude os dois juntos se a mudança foi pedida.',
  'citacoes-da-especificacao': 'cite o título da seção como ele está em docs/produto-v1.md.',
  'regua-nao-afrouxa': 'escreva o teste que falta em vez de baixar a nota, e conserte o código em vez de tirar a lei ou a regra.',
  'documentos-gerados': 'rode `make docs` e faça commit do resultado. Mude a fonte, nunca o bloco gerado.',
  'limite-de-palavras': 'encurte o texto em vez de subir o limite: uma regra vira teste, e a descrição do código vai para scripts/gerar-docs.ts.',
  'lugar-dos-documentos': 'ponha o texto num documento que já existe. Documento solto envelhece sem ninguém ver.',
  'links-que-funcionam': 'aponte o link para onde o arquivo ou o título está agora.',
  'testes-de-verdade': 'conserte o teste ou o código. Um teste pulado, sem `await` no fc.assert ou sem verificação fica verde sem conferir nada.',
} as const
export type Regra = keyof typeof REGRAS

const SEM_ATALHO =
  'Conserte a mudança, não a régua: uma exceção ou uma regra mais frouxa precisa antes da aprovação explícita do dono. ' +
  'Se a regra não puder ser cumprida, pare e pergunte.'

export interface Violacao {
  /** O que quebra a regra, sem número de linha: excecoes.ts casa com ele. */
  assunto: string
  problema: string
}

/** Tira as violações aprovadas. Exceção que não casa com nada também é violação: a lista não envelhece. */
export function aplicarExcecoes(violacoes: Violacao[], aprovadas: Excecao[]): Violacao[] {
  const achadas = new Set(violacoes.map((v) => v.assunto))
  const permitidas = new Set(aprovadas.map((e) => e.assunto))
  return [
    ...violacoes.filter((v) => !permitidas.has(v.assunto)),
    ...aprovadas
      .filter((e) => !achadas.has(e.assunto))
      .map((e) => ({ assunto: e.assunto, problema: 'está em excecoes.ts, mas não quebra nada: tire a entrada' })),
  ]
}

/** Falha com qualquer violação do repositório, e também se não havia nada para conferir (pasta renomeada, por exemplo). */
export function conferir(regra: Regra, conferidos: { length: number }, violacoes: Violacao[]) {
  assert.ok(conferidos.length > 0, `${regra}: nada para conferir; os arquivos mudaram de lugar?`)
  const restam = aplicarExcecoes(violacoes, excecoes[regra] ?? [])
  if (!restam.length) return
  const linhas = restam.map((v) => `  - ${v.assunto}: ${v.problema}`).join('\n')
  assert.fail(`\nRegra "${regra}" quebrada:\n${linhas}\nComo consertar: ${REGRAS[regra]}\n${SEM_ATALHO}`)
}

/** O caso ruim: exatamente estes assuntos quebram a regra. */
export function quebra(violacoes: Violacao[], ...assuntos: string[]) {
  assert.deepEqual([...new Set(violacoes.map((v) => v.assunto))].sort(), assuntos.sort())
}

export const ler = (caminho: string) => readFileSync(`${RAIZ}${caminho}`, 'utf8')

/** Arquivos de uma pasta, com o caminho a partir da raiz do repositório. */
export function arquivos(pasta: string, extensoes = ['.ts', '.vue', '.mjs']): string[] {
  if (!existsSync(`${RAIZ}${pasta}`)) return []
  return readdirSync(`${RAIZ}${pasta}`, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && extensoes.some((x) => e.name.endsWith(x)))
    .map((e) => posix.join(e.parentPath.slice(RAIZ.length), e.name))
    .sort()
}

export type No = any

export interface Fonte {
  caminho: string
  texto: string
  /** Só em .vue. */
  template: string
  ast: No
}

/** Lê um .ts ou um .vue (os blocos <script>) como árvore. Arquivo com erro de sintaxe falha aqui. */
export function fonte(caminho: string, texto: string): Fonte {
  let codigo = texto
  let template = ''
  if (caminho.endsWith('.vue')) {
    const { descriptor } = lerSfc(texto)
    codigo = [descriptor.script?.content, descriptor.scriptSetup?.content].filter(Boolean).join('\n')
    template = descriptor.template?.content ?? ''
  }
  try {
    const ast = babelParse(codigo, { sourceType: 'module', plugins: ['typescript', 'topLevelAwait'] })
    return { caminho, texto, template, ast }
  } catch (e) {
    throw new Error(`${caminho}: ${(e as Error).message}`)
  }
}
export const fontes = (...pastas: string[]) => pastas.flatMap((p) => arquivos(p)).map((c) => fonte(c, ler(c)))

export function percorrer(no: No, entrar: (no: No, pai: No) => void) {
  walk(no, { enter: (n: No, pai: No) => entrar(n, pai) })
}

/** Nome de uma função chamada: `a.b.c()` → "a.b.c". */
export function nomeDe(no: No): string {
  if (no?.type === 'Identifier') return no.name
  if (no?.type === 'MemberExpression' && !no.computed) return `${nomeDe(no.object)}.${nomeDe(no.property)}`
  if (no?.type === 'CallExpression') return `${nomeDe(no.callee)}()`
  return '?'
}

/** O identificador é um uso de variável (e não o nome de uma propriedade)? */
export function ehUso(no: No, pai: No): boolean {
  if (no.type !== 'Identifier') return false
  if (pai?.type === 'MemberExpression' && pai.property === no && !pai.computed) return false
  if (/^(ObjectProperty|ObjectMethod|ClassMethod|ClassProperty)$/.test(pai?.type) && pai.key === no && !pai.computed) return Boolean(pai.shorthand)
  return !/^TS(PropertySignature|MethodSignature|QualifiedName|TypeReference|EnumMember)$/.test(pai?.type ?? '')
}

/** Texto de um literal ou template; as partes calculadas viram `:x`. null = não dá para saber. */
export function textoLiteral(no: No): string | null {
  if (no?.type === 'StringLiteral') return no.value
  if (no?.type === 'TemplateLiteral') return no.quasis.map((q: No) => q.value.cooked).join(':x')
  return null
}

/** Conteúdo de um objeto literal: chaves escritas; null se alguma não é conhecida (spread, calculada) ou se não é literal. */
export function chavesDe(no: No): string[] | null {
  if (no?.type !== 'ObjectExpression') return null
  const chaves = no.properties.map((p: No) => (p.type === 'SpreadElement' || p.computed ? null : (p.key.name ?? String(p.key.value))))
  return chaves.includes(null) ? null : chaves
}

/** As páginas e os componentes que elas mostram, direto ou por dentro de outro. */
export function telasE(componentes: Fonte[], paginas: Fonte[]): Fonte[] {
  const porNome = new Map(componentes.map((c) => [posix.basename(c.caminho, '.vue'), c]))
  const telas = new Set(paginas)
  for (const t of telas) for (const [, tag] of t.template.matchAll(/<([A-Z]\w+)/g)) if (porNome.has(tag!)) telas.add(porNome.get(tag!)!)
  return [...telas]
}

/** Lista e Mercado, com os componentes delas: o que tem de funcionar sem conexão. */
export function telasSemConexao(): Fonte[] {
  const paginas = ['app/pages/index.vue', 'app/pages/mercado.vue'].map((c) => fonte(c, ler(c)))
  return telasE(fontes('app/components'), paginas)
}
