// Escreve as partes da documentação que descrevem o código, a partir do código (make docs).
//
// Um bloco é o que está entre `<!-- generated:nome -->` e `<!-- /generated -->` nos DOCUMENTOS: mude a fonte, nunca o
// bloco. tests/arquitetura/documentos.test.ts falha quando um deles ficou velho. Nenhuma versão entra aqui: cada
// atualização deixaria os documentos velhos.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { parse } from 'yaml'
import { migracoes } from '../server/db/migracoes.ts'
import { LEIS } from '../tests/apoio/invariantes.ts'
import { rotas } from '../tests/apoio/rotas.ts'
import { excecoes } from '../tests/arquitetura/excecoes.ts'
import { fonte, fontes, ler, percorrer, REGRAS, type Fonte, type No } from '../tests/arquitetura/regras.ts'

const RAIZ = new URL('../', import.meta.url)
export const DOCUMENTOS = ['README.md', 'docs/referencia.md']
const BLOCO = /(<!-- generated:([a-z-]+) -->\n).*?(<!-- \/generated -->)/gs

/** Para que serve cada pasta. Quando uma subpasta está aqui, todas as irmãs têm de estar. */
const PASTAS: Record<string, string> = {
  '.github': 'workflows do CI e da release',
  app: 'front (Vue): páginas, componentes e a fila das mudanças feitas sem conexão',
  'deploy/base': 'o que o app entrega ao cluster: Deployment e Service',
  docs: 'especificação, direção do produto, referência gerada e modelo do CSV',
  otel: 'SDK do OpenTelemetry (pacote próprio, carregado com `node --import`)',
  public: 'estáticos; o `icon.svg` vira os ícones do PWA',
  scripts: 'ferramentas, conferências do CI e o gerador desta documentação',
  'server/api': 'rotas da API',
  'server/db': 'migrações do Postgres',
  'server/plugins': 'o que roda na subida: migrações, telemetria e as rodadas da Alexa',
  'server/routes': 'sondas `/healthz` e `/readyz`',
  'server/utils': 'acesso ao banco, à SEFAZ e ao Home Assistant',
  'shared/contratos': 'formato das respostas da API (`zod`)',
  'shared/types': 'tipos da API',
  'shared/utils': 'regras de cálculo puras, usadas no front e na API',
  tests: 'testes, um diretório por camada',
}

/** Variáveis de ambiente lidas pelo código. */
const VARIAVEIS: Record<string, string> = {
  ALEXA_INTERVALO_MINIMO_MS: 'só nos testes: intervalo mínimo entre duas sincronizações pedidas pelo app',
  ALEXA_PERIODO_MS: 'só nos testes: intervalo entre as rodadas automáticas da Alexa',
  DATABASE_URL: 'endereço do Postgres; as migrações rodam na subida',
  GROCERY_TESTE: 'só nos testes: aceita `NFCE_DESTINO_TESTE`',
  HA_TODO_ENTITY: 'entidade `todo.*` da lista da Alexa (tem um e-mail: é segredo)',
  HA_TOKEN: 'token de acesso ao Home Assistant',
  HA_URL: 'endereço do Home Assistant; sem as três `HA_*`, a sincronização fica desligada',
  NFCE_DESTINO_TESTE: 'só nos testes: a SEFAZ falsa',
  NUXT_APP_VERSION: 'versão do app, posta pelo build da imagem',
  OTEL_EXPORTER_OTLP_ENDPOINT: 'destino da telemetria; sem ele, ela fica desligada',
  OTEL_METRIC_EXPORT_INTERVAL: 'intervalo entre os envios de métricas',
  OTEL_SDK_DISABLED: '`true` desliga a telemetria',
  OTEL_SERVICE_NAME: 'nome do serviço na telemetria',
}

/** O que o deploy lê do cluster. */
const DEPENDENCIAS: Record<string, string> = {
  'grocery-ops-alexa': 'a lista da Alexa (`HA_URL`, `HA_TOKEN` e `HA_TODO_ENTITY`)',
  'grocery-ops-otel': 'destino e ajustes da telemetria (`OTEL_*`)',
  'grocery-ops-postgres-app': 'o banco: qualquer Postgres serve',
}

/** O que o schema não diz sozinho: `tabela` ou `tabela.coluna`. */
const NOTAS: Record<string, string> = {
  alexa_importado: 'itens já trazidos da lista da Alexa',
  'alexa_importado.uid': 'id do item no Home Assistant',
  'categoria.ordem': 'a dos corredores',
  'compra.data': 'dia da compra, em São Paulo',
  'compra_item.da_lista': 'vazia = desconhecido',
  'compra_item.lista_item_id': 'quando veio da lista',
  'compra_item.preco_pendente': 'o preço será informado depois',
  'compra_item.unidades': 'quantas peças, em item por kg',
  'configuracao.valor': '`dia_preferido`: 0 = segunda … 6 = domingo',
  'item.embalagem_qtd': 'a habitual',
  'item.nome_normalizado': 'minúsculo, sem acento, espaços colapsados',
  'item.sugestao_adiada_ate': 'até quando a sugestão de recompra fica adiada',
  item_alias: 'outros nomes do item',
  item_codigo: 'pares confirmados entre o código da nota e o item, por mercado',
  'lista_item.quantidade': 'texto livre',
  'mercado.cnpj': 'aprendido da nota',
  'nfce_item.codigo': 'do produto na loja',
  'nfce_item.compra_item_id': 'par confirmado',
  'nfce_item.desconto_centavos': 'vazia = a nota não diz',
  'nfce_item.total_centavos': 'antes do desconto',
  'nfce_item.unitario_centavos': 'preço cheio',
  operacao: 'mudanças enviadas pelo celular já aplicadas: reenviar não repete',
  'recarga.ate': 'vazia = em vigor; editar encerra a linha e abre outra',
  'reserva_marmitas.mes': 'vale até a próxima linha',
  'reserva_marmitas.valor_centavos': '0 = sem reserva',
  saldo_ajuste: 'o saldo informado num momento',
}

/** O código não diz o que a documentação precisa. */
export class ErroDeFonte extends Error {}

export function tabela(cabecalho: string[], linhas: string[][]): string {
  // Fora de um trecho de código, o GitHub some com o que parece uma tag HTML, como `<Linha>`.
  const celulas = linhas.map((l) => l.map((c) => c.replaceAll('|', '\\|').replace(/(`[^`]*`)|</g, (_, codigo) => codigo ?? '&lt;')))
  return [cabecalho, cabecalho.map(() => '---'), ...celulas].map((l) => `| ${l.join(' | ')} |`).join('\n')
}

/** As descrições de um mapa, na ordem dele: o que o código tem e o mapa não (ou o contrário) é erro. */
export function descrever(mapa: Record<string, string>, nomeDoMapa: string, existentes: string[]): string[][] {
  const faltam = existentes.filter((n) => !(n in mapa))
  if (faltam.length) throw new ErroDeFonte(`descreva em ${nomeDoMapa} (scripts/gerar-docs.ts): ${faltam.join(', ')}`)
  const sobram = Object.keys(mapa).filter((n) => !existentes.includes(n))
  if (sobram.length) throw new ErroDeFonte(`não existe mais, tire de ${nomeDoMapa} (scripts/gerar-docs.ts): ${sobram.join(', ')}`)
  return Object.entries(mapa).map(([n, d]) => [`\`${n}\``, d])
}

/** A primeira frase de um comentário de várias linhas, sem o ponto final. */
export const primeiraFrase = (texto: string) => texto.replace(/\s+/g, ' ').trim().split(/\.(?=\s+[^a-z]|$)/)[0]!

/** O comentário da rota: o que vem logo antes do `export default` ou, na falta dele, o que abre o arquivo. */
export function descricaoDaRota(f: Fonte): string {
  let junto: No[] = []
  percorrer(f.ast, (no) => {
    if (no.type === 'ExportDefaultDeclaration') junto = no.leadingComments ?? []
  })
  const abre = f.texto.startsWith('//') ? /^(?:\/\/.*\n)+/.exec(f.texto)![0].replace(/^\/\/ ?/gm, '') : ''
  const texto = junto.length ? junto.map((c) => c.value.replace(/^\s*\*/gm, '')).join(' ') : abre
  if (!texto.trim()) throw new ErroDeFonte(`${f.caminho}: diga numa frase, num comentário antes do export default, o que a rota faz`)
  return primeiraFrase(texto)
}

export function comandos(makefile: string): string {
  const alvos = [...makefile.matchAll(/^([a-z0-9-]+):.*?## (.+)$/gm)]
  return tabela(['Comando', 'O que faz'], alvos.map((m) => [`\`make ${m[1]}\``, m[2]!]))
}

/** Os jobs, cada um com a primeira frase do comentário logo acima dele. */
export function jobsDoCi(workflow: string): string[][] {
  const corpo = workflow.split(/^jobs:\n/m)[1] ?? ''
  return [...corpo.matchAll(/((?:^ {2}#.*\n)*)^ {2}([\w-]+):\n/gm)].map(([, comentario, nome]) => {
    if (!comentario) throw new ErroDeFonte(`.github/workflows/ci.yaml: diga num comentário acima do job ${nome} o que ele confere`)
    return [`\`${nome}\``, primeiraFrase(comentario.replace(/^ {2}# ?/gm, ''))]
  })
}

function verificacoes(): string {
  const { repos } = parse(ler('.pre-commit-config.yaml')) as { repos: { hooks: { id: string; name?: string }[] }[] }
  const hooks = repos.flatMap((r) => r.hooks).map((h) => h.name ?? `\`${h.id}\``)
  return `${tabela(['Job do CI', 'O que confere'], jobsDoCi(ler('.github/workflows/ci.yaml')))}\n\nHooks do pre-commit: ${hooks.join('; ')}.`
}

function estrutura(): string {
  const ignoradas = new Set(ler('.gitignore').split('\n').map((l) => l.replace(/\/$/, '')))
  const dentro = (pasta: string) =>
    readdirSync(new URL(pasta, RAIZ), { withFileTypes: true })
      .filter((e) => e.isDirectory() && !ignoradas.has(e.name) && (!e.name.startsWith('.') || e.name === '.github'))
      .map((e) => `${pasta}${e.name}`)
  const divididas = new Set(Object.keys(PASTAS).filter((p) => p.includes('/')).map((p) => p.split('/')[0]!))
  const existentes = dentro('').flatMap((p) => (divididas.has(p) ? dentro(`${p}/`) : [p]))
  return tabela(['Pasta', 'O que tem'], descrever(PASTAS, 'PASTAS', existentes))
}

function plataforma(): string {
  const pod = parse(ler('deploy/base/deployment.yaml')).spec.template.spec
  const servico = parse(ler('deploy/base/service.yaml'))
  const app = pod.containers[0]
  const sonda = (s: No) => `\`GET ${s.httpGet.path}\`: ${descricaoDaRota(rotaDaSonda(s.httpGet.path))}`
  const rotaDaSonda = (caminho: string) => fonte(`server/routes${caminho}.get.ts`, ler(`server/routes${caminho}.get.ts`))
  const origens = [
    ...app.env.flatMap((e: No) => {
      const s = e.valueFrom?.secretKeyRef
      return s ? [{ tipo: 'Secret', nome: s.name, opcional: s.optional, chave: s.key }] : []
    }),
    ...app.envFrom.map((e: No) => ({ tipo: e.secretRef ? 'Secret' : 'ConfigMap', nome: (e.secretRef ?? e.configMapRef).name, opcional: (e.secretRef ?? e.configMapRef).optional })),
  ]
  descrever(DEPENDENCIAS, 'DEPENDENCIAS', origens.map((o) => o.nome))
  return tabela(
    ['O que o app espera', 'Valor'],
    [
      ['Porta', `\`${app.ports[0].containerPort}\`, exposta pelo Service \`${servico.metadata.name}\` na ${servico.spec.ports[0].port}`],
      ['Liveness', sonda(app.livenessProbe)],
      ['Readiness', sonda(app.readinessProbe)],
      ['Usuário', `uid ${pod.securityContext.runAsUser}, com a raiz somente leitura; grava só em ${app.volumeMounts.map((v: No) => `\`${v.mountPath}\``).join(', ')}`],
      ...origens.map((o) => [`${o.tipo} \`${o.nome}\`${o.opcional ? ' (opcional)' : ''}`, `${DEPENDENCIAS[o.nome]}${o.chave ? `; chave \`${o.chave}\`` : ''}`]),
    ],
  )
}

/** Variável de ambiente → arquivos que a leem. */
export function variaveisLidas(fs: Fonte[]): Map<string, Set<string>> {
  const lidas = new Map<string, Set<string>>()
  for (const f of fs)
    percorrer(f.ast, (no) => {
      if (no.type !== 'MemberExpression' || no.object.type !== 'MemberExpression') return
      if (no.object.object.name !== 'process' || no.object.property.name !== 'env') return
      if (no.computed) throw new ErroDeFonte(`${f.caminho}: process.env com nome calculado não dá para documentar`)
      lidas.set(no.property.name, (lidas.get(no.property.name) ?? new Set()).add(f.caminho))
    })
  return lidas
}

function variaveis(): string {
  const lidas = variaveisLidas(fontes('server', 'otel', 'shared').filter((f) => !f.caminho.includes('node_modules')))
  const linhas = descrever(VARIAVEIS, 'VARIAVEIS', [...lidas.keys()])
  return tabela(['Variável', 'Para quê', 'Lida em'], linhas.map(([v, d]) => [v!, d!, [...lidas.get(v!.slice(1, -1))!].map((a) => `\`${a}\``).join(', ')]))
}

function rotasDaApi(): string {
  return tabela(
    ['Rota', 'O que faz'],
    rotas.map(({ metodo, caminho, arquivo }) => [`\`${metodo} ${caminho}\``, descricaoDaRota(fonte(arquivo, ler(arquivo)))]),
  )
}

export function metricasDe(f: Fonte): string[][] {
  const achadas: string[][] = []
  percorrer(f.ast, (no) => {
    const tipo = no.type === 'CallExpression' && no.callee.property?.name
    if (!/^create(Counter|Histogram|UpDownCounter|Gauge|Observable\w+)$/.test(tipo || '')) return
    const descricao = no.arguments[1]?.properties.find((p: No) => p.key?.name === 'description')?.value.value
    if (!descricao) throw new ErroDeFonte(`${f.caminho}: a métrica ${no.arguments[0].value} não tem description`)
    achadas.push([`\`${no.arguments[0].value}\``, tipo.replace('create', '').toLowerCase(), descricao])
  })
  return achadas
}

interface Coluna {
  tabela: string
  coluna: string
  tipo: string
  obrigatoria: boolean
  padrao: string | null
}
interface Restricao {
  tabela: string
  tipo: 'p' | 'u' | 'f' | 'c'
  colunas: string[]
  regra: string
  destino: string | null
  aoApagar: string
}
export interface Modelo {
  colunas: Coluna[]
  restricoes: Restricao[]
  /** Índices únicos com condição: a regra que uma restrição não escreve. */
  unicos: { tabela: string; regra: string }[]
}

/** O schema depois de todas as migrações, lido do catálogo de um Postgres em memória. */
async function lerModelo(): Promise<Modelo> {
  const db = new PGlite()
  try {
    for (const m of migracoes) await db.exec(m.sql)
    const colunas = await db.query<Coluna>(`
      select c.relname as tabela, a.attname as coluna, format_type(a.atttypid, a.atttypmod) as tipo,
        a.attnotnull as obrigatoria, pg_get_expr(d.adbin, d.adrelid) as padrao
      from pg_attribute a join pg_class c on c.oid = a.attrelid
        left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
      order by c.relname, a.attnum`)
    const restricoes = await db.query<Restricao>(`
      select c.relname as tabela, r.contype as tipo, pg_get_constraintdef(r.oid, true) as regra, d.relname as destino, r.confdeltype as "aoApagar",
        array(select a.attname::text from unnest(r.conkey) with ordinality k(n, i) join pg_attribute a on a.attrelid = r.conrelid and a.attnum = k.n order by k.i) as colunas
      from pg_constraint r join pg_class c on c.oid = r.conrelid left join pg_class d on d.oid = r.confrelid
      where r.connamespace = 'public'::regnamespace and r.contype in ('p', 'u', 'f', 'c') order by c.relname, r.contype, r.conname`)
    const unicos = await db.query<{ tabela: string; regra: string }>(`
      select c.relname as tabela, 'uma linha por \`' || pg_get_indexdef(i.indexrelid, 1, true) || '\` com \`' || pg_get_expr(i.indpred, i.indrelid, true) || '\`' as regra
      from pg_index i join pg_class c on c.oid = i.indrelid
      where c.relnamespace = 'public'::regnamespace and i.indisunique and i.indpred is not null order by 1, 2`)
    return { colunas: colunas.rows, restricoes: restricoes.rows, unicos: unicos.rows }
  } finally {
    await db.close()
  }
}

const AO_APAGAR: Record<string, string> = { c: ' (some junto)', n: ' (fica vazia)' }
const semTipos = (expressao: string) => expressao.replace(/^CHECK \((.*)\)$/, '$1').replace(/::(?:text|numeric|regclass|jsonb)\b/g, '')

export function modeloDeDados({ colunas, restricoes, unicos }: Modelo, notas: Record<string, string>): string {
  const tabelas = [...new Set(colunas.map((c) => c.tabela))]
  const conhecidas = new Set([...tabelas, ...colunas.map((c) => `${c.tabela}.${c.coluna}`)])
  const perdidas = Object.keys(notas).filter((n) => !conhecidas.has(n))
  if (perdidas.length) throw new ErroDeFonte(`não existe mais no banco, tire de NOTAS (scripts/gerar-docs.ts): ${perdidas.join(', ')}`)

  const relacoes = restricoes.filter((r) => r.tipo === 'f').map((r) => `  ${r.destino} ||--o{ ${r.tabela} : ${r.colunas.join('_')}`)
  const partes = tabelas.map((t) => {
    const dela = restricoes.filter((r) => r.tabela === t)
    const linhas = colunas
      .filter((c) => c.tabela === t)
      .map((c) => {
        const detalhes = dela
          .filter((r) => r.colunas.length === 1 && r.colunas[0] === c.coluna)
          .map((r) => {
            if (r.tipo === 'p') return 'chave'
            if (r.tipo === 'u') return 'única'
            if (r.tipo === 'f') return `→ \`${r.destino}\`${AO_APAGAR[r.aoApagar] ?? ''}`
            const valores = /= ANY \(ARRAY\[(.*)\]\)/.exec(r.regra)?.[1]
            return valores ? [...valores.matchAll(/'([^']*)'/g)].map((v) => `\`${v[1]}\``).join(', ') : `\`${semTipos(r.regra)}\``
          })
        if (c.padrao && !c.padrao.startsWith('nextval(')) detalhes.push(`padrão \`${semTipos(c.padrao)}\``)
        const nota = notas[`${t}.${c.coluna}`]
        return [`\`${c.coluna}\``, c.tipo.replace('timestamp with time zone', 'timestamptz'), c.obrigatoria ? 'sim' : 'não', [...detalhes, ...(nota ? [nota] : [])].join('; ')]
      })
    const daTabela = [
      ...dela.filter((r) => r.colunas.length > 1).map((r) => (r.tipo === 'p' ? `chave: ${lista(r.colunas)}` : r.tipo === 'u' ? `únicas juntas: ${lista(r.colunas)}` : `\`${semTipos(r.regra)}\``)),
      ...unicos.filter((u) => u.tabela === t).map((u) => u.regra.replace(/::text/g, '')),
    ]
    return [
      `### \`${t}\``,
      ...(notas[t] ? [`${notas[t][0]!.toUpperCase()}${notas[t].slice(1)}.`] : []),
      tabela(['Coluna', 'Tipo', 'Obrigatória', 'Detalhes'], linhas),
      ...(daTabela.length ? [daTabela.map((r) => `- ${r}`).join('\n')] : []),
    ].join('\n\n')
  })
  return [`\`\`\`mermaid\nerDiagram\n${relacoes.join('\n')}\n\`\`\``, ...partes].join('\n\n')
}
const lista = (nomes: string[]) => nomes.map((n) => `\`${n}\``).join(' e ')

const regras = () => tabela(['Regra', 'Como cumprir'], Object.entries(REGRAS).map(([nome, como]) => [`\`${nome}\``, como]))

const excecoesAprovadas = () =>
  tabela(['Regra', 'Passa', 'Por quê'], Object.entries(excecoes).flatMap(([regra, es]) => es.map((e) => [`\`${regra}\``, e.assunto, e.motivo])))

const BLOCOS: Record<string, () => string | Promise<string>> = {
  comandos: () => comandos(ler('Makefile')),
  verificacoes,
  estrutura,
  plataforma,
  variaveis,
  rotas: rotasDaApi,
  metricas: () => tabela(['Métrica', 'Tipo', 'O que conta'], fontes('server').flatMap(metricasDe)),
  regras,
  excecoes: excecoesAprovadas,
  leis: () => Object.keys(LEIS).map((l) => `- ${l}`).join('\n'),
  'modelo-de-dados': async () => modeloDeDados(await lerModelo(), NOTAS),
}

/** O documento com os blocos em dia. */
export async function reescrever(texto: string, blocos = BLOCOS): Promise<string> {
  const novos = new Map<string, string>()
  for (const [, , nome] of texto.matchAll(BLOCO)) {
    if (!Object.hasOwn(blocos, nome!)) throw new ErroDeFonte(`não há um bloco gerado chamado "${nome}"`)
    novos.set(nome!, await blocos[nome!]!())
  }
  return texto.replace(BLOCO, (_, abre: string, nome: string, fecha: string) => `${abre}${novos.get(nome)}\n${fecha}`)
}

if (import.meta.main) {
  for (const caminho of DOCUMENTOS) {
    const antes = readFileSync(new URL(caminho, RAIZ), 'utf8')
    const depois = await reescrever(antes)
    if (depois !== antes) writeFileSync(new URL(caminho, RAIZ), depois)
    console.log(`${caminho}: ${depois === antes ? 'em dia' : 'reescrito'}`)
  }
}
