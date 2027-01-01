// Regras sobre o que o código, a imagem, o deploy e o CI têm de combinar entre si.
import { describe, it } from 'node:test'
import { arquivos, conferir, ler, quebra, type Violacao } from './regras.ts'

type Textos = Record<string, string>
const textos = (...caminhos: string[]): Textos => Object.fromEntries(caminhos.map((c) => [c, ler(c)]))
const semComentarios = (t: string) => t.replace(/^\s*(#|\/\/).*$/gm, '')

/** Imagens escritas num Dockerfile, no Makefile ou num workflow. */
function imagens(arquivo: string, texto: string): string[] {
  const linhas = semComentarios(texto)
  const re = arquivo.endsWith('Dockerfile') ? /^FROM\s+(\S+)/gm : arquivo.endsWith('Makefile') ? /^\w+_IMAGE\s*:?=\s*(\S+)/gm : /^\s*image:\s*(\S+)/gm
  return [...linhas.matchAll(re)].map((m) => m[1]!)
}

const semDigest = (ts: Textos): Violacao[] =>
  Object.entries(ts).flatMap(([arquivo, texto]) =>
    imagens(arquivo, texto)
      .filter((i) => !/@sha256:[0-9a-f]{64}$/.test(i))
      .map((i) => ({ assunto: `${arquivo}: ${i}`, problema: 'sem digest, a imagem pode mudar sozinha' })),
  )

/** O mesmo valor em todos os lugares; achar menos de dois também falha (a regra deixou de ver um deles). */
function diferentes(nome: string, lugares: [string, string | undefined][]): Violacao[] {
  const valores = new Set(lugares.map(([, v]) => v))
  if (valores.size === 1 && !valores.has(undefined) && lugares.length > 1) return []
  return [{ assunto: nome, problema: lugares.map(([onde, v]) => `${onde} = ${v ?? 'não achei'}`).join('; ') }]
}

const daImagem = (ts: Textos, nome: string): [string, string | undefined][] =>
  Object.entries(ts).flatMap(([arquivo, texto]): [string, string | undefined][] => {
    const achadas = imagens(arquivo, texto).filter((i) => i.startsWith(`${nome}:`))
    return achadas.length ? achadas.map((i) => [arquivo, i]) : [[arquivo, undefined]]
  })

function versoes(ts: Textos): Violacao[] {
  const pacote = JSON.parse(ts['package.json']!)
  const otel = JSON.parse(ts['otel/package.json']!)
  const playwright = /playwright:v([\d.]+)-/.exec(ts.Makefile!)?.[1]
  return [
    ...diferentes('node', daImagem({ Dockerfile: ts.Dockerfile!, Makefile: ts.Makefile! }, 'node')),
    ...diferentes('postgres', daImagem({ Makefile: ts.Makefile!, 'ci.yaml': ts['.github/workflows/ci.yaml']! }, 'postgres')),
    ...diferentes('playwright', [['Makefile', playwright], ['package.json', pacote.devDependencies['@playwright/test']]]),
    ...diferentes('@opentelemetry/api', [
      ['package.json', pacote.dependencies['@opentelemetry/api']],
      ['otel/package.json', otel.dependencies['@opentelemetry/api']],
    ]),
  ]
}

const PORTA = '8080'

function saude(ts: Textos, rotas: string[]): Violacao[] {
  const [docker, deploy, servico, banco, nuxt] = [
    'Dockerfile', 'deploy/base/deployment.yaml', 'deploy/base/service.yaml', 'server/utils/db.ts', 'nuxt.config.ts',
  ].map((c) => semComentarios(ts[c]!)) as [string, string, string, string, string]
  const violacoes: Violacao[] = []
  const exigir = (assunto: string, ok: boolean, problema: string) => ok || violacoes.push({ assunto, problema })
  const porta = (assunto: string, valor: string | undefined) => exigir(assunto, valor === PORTA, `a porta é ${valor ?? 'desconhecida'}, e não ${PORTA}`)
  porta('Dockerfile: PORT', /\bPORT=(\d+)/.exec(docker)?.[1])
  porta('Dockerfile: EXPOSE', /^EXPOSE\s+(\d+)/m.exec(docker)?.[1])
  porta('deployment: containerPort', /containerPort:\s*(\d+)/.exec(deploy)?.[1])
  exigir('service: targetPort', /targetPort:\s*(http|8080)\s*$/m.test(servico), 'o Service não aponta para a porta do app')

  const sonda = (nome: string) => new RegExp(`${nome}:\\n((?: {12,}.*\\n|\\s*\\n)+)`).exec(deploy)?.[1] ?? ''
  for (const [nome, rota] of [['readinessProbe', 'readyz'], ['livenessProbe', 'healthz']] as const) {
    exigir(`deployment: ${nome}`, new RegExp(`path:\\s*/${rota}\\s*$`, 'm').test(sonda(nome)), `tem de usar /${rota}`)
    exigir(`rota: /${rota}`, rotas.includes(`server/routes/${rota}.get.ts`), 'a rota não existe')
    exigir(`service worker: /${rota}`, nuxt.includes(`/^\\/${rota}$/`), 'falta em navigateFallbackDenylist: o app instalado responderia no lugar do servidor')
  }
  const limite = Number(/PRONTO_TEMPO_LIMITE_MS\s*=\s*([\d_]+)/.exec(banco)?.[1]?.replaceAll('_', ''))
  const espera = Number(/timeoutSeconds:\s*(\d+)/.exec(sonda('readinessProbe'))?.[1] ?? 1) * 1000
  exigir('timeoutSeconds', espera > limite, `a sonda desiste em ${espera} ms, antes de o app responder (${limite} ms)`)
  return violacoes
}

describe('imagens e versões', () => {
  const lidos = () => textos('Dockerfile', 'Makefile', '.github/workflows/ci.yaml', 'package.json', 'otel/package.json')

  it('toda imagem tem digest', () => {
    const ts = lidos()
    const todas = Object.entries(ts).flatMap(([a, t]) => imagens(a, t))
    conferir('imagens-por-digest', todas, semDigest(ts))
  })

  it('caso ruim: imagem só com a tag', () => {
    const bom = `node:26@sha256:${'a'.repeat(64)}`
    quebra(
      semDigest({ Dockerfile: `FROM ${bom} AS build\nFROM node:26`, Makefile: 'NODE_IMAGE := node:latest', 'ci.yaml': '  image: postgres:18' }),
      'Dockerfile: node:26',
      'Makefile: node:latest',
      'ci.yaml: postgres:18',
    )
  })

  it('a mesma versão em todos os lugares', () => {
    const ts = lidos()
    conferir('versoes-iguais', Object.keys(ts), versoes(ts))
  })

  it('caso ruim: um lugar atualizado sem o outro (#126)', () => {
    quebra(
      versoes({
        Dockerfile: 'FROM node:26.13 AS build\nFROM node:26.15',
        Makefile: 'NODE_IMAGE := node:26.13\nPOSTGRES_IMAGE := postgres:18.1\nPLAYWRIGHT_IMAGE := mcr.microsoft.com/playwright:v1.64.1-noble',
        '.github/workflows/ci.yaml': 'jobs: {}',
        'package.json': '{"dependencies":{"@opentelemetry/api":"1.10.0"},"devDependencies":{"@playwright/test":"1.66.1"}}',
        'otel/package.json': '{"dependencies":{"@opentelemetry/api":"1.9.0"}}',
      }),
      'node',
      'postgres',
      'playwright',
      '@opentelemetry/api',
    )
  })
})

describe('porta e sondas', () => {
  const lidos = () => textos('Dockerfile', 'deploy/base/deployment.yaml', 'deploy/base/service.yaml', 'server/utils/db.ts', 'nuxt.config.ts')

  it('código, imagem e deploy combinam', () => {
    const rotas = arquivos('server/routes')
    conferir('saude-e-porta', rotas, saude(lidos(), rotas))
  })

  it('caso ruim: porta trocada, sonda na rota errada e tempo curto', () => {
    const ts = lidos()
    const rotas = ['server/routes/healthz.get.ts', 'server/routes/readyz.get.ts']
    const com = (arquivo: string, de: string, para: string) => ({ ...ts, [arquivo]: ts[arquivo]!.replace(de, para) })
    quebra(saude(com('Dockerfile', 'EXPOSE 8080', 'EXPOSE 3000'), rotas), 'Dockerfile: EXPOSE')
    quebra(saude(com('deploy/base/deployment.yaml', 'path: /readyz', 'path: /healthz'), rotas), 'deployment: readinessProbe')
    quebra(saude(com('deploy/base/deployment.yaml', 'timeoutSeconds: 3', 'timeoutSeconds: 2'), rotas), 'timeoutSeconds')
    quebra(saude(com('server/utils/db.ts', '= 2000', '= 5_000'), rotas), 'timeoutSeconds')
    quebra(saude(com('nuxt.config.ts', '/^\\/readyz$/', '/^x$/'), rotas), 'service worker: /readyz')
    quebra(saude(ts, rotas.slice(0, 1)), 'rota: /readyz')
  })
})

const SO_DE_TESTE = ['GROCERY_TESTE', 'NFCE_DESTINO_TESTE', 'ALEXA_PERIODO_MS', 'ALEXA_INTERVALO_MINIMO_MS']
const variaveisDeTeste = (ts: Textos): Violacao[] =>
  Object.entries(ts).flatMap(([arquivo, t]) => SO_DE_TESTE.filter((v) => semComentarios(t).includes(v)).map((v) => ({ assunto: `${arquivo}: ${v}`, problema: 'vai para a produção' })))

describe('variáveis só de teste', () => {
  it('não estão na imagem nem no deploy', () => {
    const ts = textos('Dockerfile', ...arquivos('deploy', ['.yaml']))
    conferir('teste-fora-da-producao', Object.keys(ts).slice(1), variaveisDeTeste(ts))
  })

  it('caso ruim: no Dockerfile', () => {
    quebra(variaveisDeTeste({ Dockerfile: 'ENV GROCERY_TESTE=1', 'a.yaml': '# GROCERY_TESTE' }), 'Dockerfile: GROCERY_TESTE')
  })
})

function jobsForaDoCiOk(workflow: string): { jobs: string[]; violacoes: Violacao[] } {
  const [, corpo = ''] = semComentarios(workflow).split(/^jobs:\s*$/m)
  const jobs = [...corpo.matchAll(/^ {2}([\w-]+):\s*$/gm)].map((m) => m[1]!)
  const ciOk = corpo.split(/^ {2}ci-ok:\s*$/m)[1]?.split(/^ {2}\S/m)[0] ?? ''
  const needs: string[] = /^ {4}needs:\s*(\[[^\]]*\]|(?:\n {6}- .*)+)/m.exec(ciOk)?.[1]?.match(/[\w-]+/g) ?? []
  return { jobs, violacoes: jobs.filter((j) => j !== 'ci-ok' && !needs.includes(j)).map((j) => ({ assunto: j, problema: 'pode falhar sem travar o PR' })) }
}

describe('CI', () => {
  it('ci-ok espera todos os jobs', () => {
    const { jobs, violacoes } = jobsForaDoCiOk(ler('.github/workflows/ci.yaml'))
    conferir('ci-ok-completo', jobs.filter((j) => j === 'ci-ok'), violacoes)
  })

  it('caso ruim: job novo fora do needs, e ci-ok sem needs', () => {
    const ci = (needs: string) => `jobs:\n  lint:\n    steps: []\n  novo:\n    steps: []\n  ci-ok:\n    ${needs}\n    steps: []\n`
    quebra(jobsForaDoCiOk(ci('needs: [lint]')).violacoes, 'novo')
    quebra(jobsForaDoCiOk(ci('needs:\n      - lint\n      - novo')).violacoes)
    quebra(jobsForaDoCiOk(ci('if: always()')).violacoes, 'lint', 'novo')
  })
})
