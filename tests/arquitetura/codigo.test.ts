// Regras sobre o código: quem depende de quem, o que é puro e por onde se grava.
import { describe, it } from 'node:test'
import { posix } from 'node:path'
import { LEITURAS, rotas, type Rota } from '../apoio/rotas.ts'
import {
  chavesDe, conferir, ehUso, fonte, fontes, nomeDe, percorrer, quebra, telasE, telasSemConexao, textoLiteral, type Fonte, type No, type Violacao,
} from './regras.ts'

const camadaDe = (caminho: string) => caminho.split('/')[0]!

/** Módulos citados em import, export … from e import(). */
function importados(f: Fonte): string[] {
  const lista: string[] = []
  percorrer(f.ast, (no) => {
    if (/^(Import|ExportNamed|ExportAll)Declaration$/.test(no.type) && no.source) lista.push(no.source.value)
    if (no.type === 'CallExpression' && no.callee.type === 'Import') lista.push(textoLiteral(no.arguments[0]) ?? '?')
    if (no.type === 'ImportExpression') lista.push(textoLiteral(no.source) ?? '?')
    if (no.type === 'TSImportType') lista.push(textoLiteral(no.argument?.literal ?? no.argument) ?? '?')
  })
  return lista
}

/** Caminho no repositório de um módulo importado; null = pacote. */
function resolver(de: string, modulo: string): string | null {
  if (modulo.startsWith('.')) return posix.join(posix.dirname(de), modulo)
  const apelido = /^(~~|@@|~|@|#shared)\/(.*)$/.exec(modulo)
  if (!apelido) return null
  return posix.join({ '~~': '', '@@': '', '~': 'app', '@': 'app', '#shared': 'shared' }[apelido[1]!]!, apelido[2]!)
}

/** Nomes exportados: o Nuxt os importa sozinho, sem `import` no arquivo que usa. */
function exportados(fs: Fonte[]): Map<string, string> {
  const nomes = new Map<string, string>()
  for (const f of fs) {
    for (const no of f.ast.program.body) {
      if (no.type !== 'ExportNamedDeclaration' || no.exportKind === 'type') continue
      const d = no.declaration
      if (d?.id?.name) nomes.set(d.id.name, f.caminho)
      for (const v of d?.declarations ?? []) if (v.id.name) nomes.set(v.id.name, f.caminho)
    }
  }
  return nomes
}

/** Nomes que o arquivo declara ou importa. */
function declarados(f: Fonte): Set<string> {
  const nomes = new Set<string>()
  const padrao = (no: No) => percorrer(no, (n, pai) => ehUso(n, pai) && nomes.add(n.name))
  percorrer(f.ast, (no) => {
    if (/^Import.*Specifier$/.test(no.type)) nomes.add(no.local.name)
    if (no.type === 'VariableDeclarator') padrao(no.id)
    if (no.id?.name && /Declaration$/.test(no.type)) nomes.add(no.id.name)
    for (const p of no.params ?? []) padrao(p)
  })
  return nomes
}

const PERMITE: Record<string, string[]> = { shared: ['shared'], app: ['app', 'shared'], server: ['server', 'shared'] }

function camadas(fs: Fonte[]): Violacao[] {
  const violacoes: Violacao[] = []
  const deFora = exportados(fs.filter((f) => /^(server\/utils|app\/(utils|composables))\//.test(f.caminho)))
  for (const f of fs) {
    const camada = camadaDe(f.caminho)
    for (const modulo of importados(f)) {
      const alvo = resolver(f.caminho, modulo)
      if (alvo !== null && !PERMITE[camada]!.includes(camadaDe(alvo))) {
        violacoes.push({ assunto: `${f.caminho}: ${modulo}`, problema: `${camada}/ não pode importar de ${camadaDe(alvo)}/` })
      }
      // O contrato (zod) só é usado nos testes.
      if (camada === 'shared' && alvo === null && !(f.caminho.startsWith('shared/contratos/') && modulo === 'zod')) {
        violacoes.push({ assunto: `${f.caminho}: ${modulo}`, problema: 'shared/ não usa pacotes' })
      }
    }
    if (camada !== 'shared') continue
    const daqui = declarados(f)
    percorrer(f.ast, (no, pai) => {
      if (!ehUso(no, pai) || daqui.has(no.name) || !deFora.has(no.name)) return
      violacoes.push({ assunto: `${f.caminho}: ${no.name}`, problema: `vem de ${deFora.get(no.name)}, importado sozinho pelo Nuxt` })
    })
  }
  return violacoes
}

const AMBIENTE = new Set([
  'process', 'window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'indexedDB', 'location', 'fetch', '$fetch',
  'crypto', 'performance', 'setTimeout', 'setInterval', 'queueMicrotask', 'globalThis', 'Buffer', 'require',
])

function impurezas(fs: Fonte[]): Violacao[] {
  const violacoes: Violacao[] = []
  for (const f of fs) {
    const daqui = declarados(f)
    const achou = (o: string) => violacoes.push({ assunto: `${f.caminho}: ${o}`, problema: 'depende do ambiente, e não só dos parâmetros' })
    percorrer(f.ast, (no, pai) => {
      if (ehUso(no, pai) && AMBIENTE.has(no.name) && !daqui.has(no.name)) achou(no.name)
      if (no.type === 'NewExpression' && nomeDe(no.callee) === 'Date' && !no.arguments.length) achou('new Date()')
      if (no.type === 'CallExpression' && nomeDe(no.callee) === 'Date') achou('Date()')
      if (no.type === 'MemberExpression' && ['Date.now', 'Math.random'].includes(nomeDe(no))) achou(nomeDe(no))
    })
  }
  return violacoes
}

function gravacoesDiretas(telas: Fonte[]): Violacao[] {
  const violacoes: Violacao[] = []
  for (const f of telas) {
    percorrer(f.ast, (no) => {
      if (no.type !== 'CallExpression' || !['$fetch', 'fetch', '$fetch.raw'].includes(nomeDe(no.callee))) return
      const [rota, opcoes] = no.arguments
      const chaves = opcoes ? chavesDe(opcoes) : []
      const metodo = opcoes?.properties?.find((p: No) => p.key?.name === 'method')
      const nome = chaves === null ? '?' : metodo ? (textoLiteral(metodo.value) ?? '?').toUpperCase() : 'GET'
      if (nome === 'GET') return
      violacoes.push({ assunto: `${f.caminho}: ${nome} ${textoLiteral(rota) ?? '?'}`, problema: 'grava direto no servidor, e se perde sem conexão' })
    })
  }
  return violacoes
}

/** Chaves do objeto guardado numa constante. */
function chavesDaConstante(f: Fonte, nome: string): string[] {
  let chaves: string[] | null = null
  percorrer(f.ast, (no) => {
    if (no.type === 'VariableDeclarator' && no.id.name === nome) chaves = chavesDe(no.init)
  })
  return chaves ?? []
}
function tiposDeOperacao(f: Fonte): string[] {
  const tipos: string[] = []
  percorrer(f.ast, (no) => {
    if (no.type === 'TSTypeAliasDeclaration' && no.id.name === 'TipoOperacao') {
      percorrer(no.typeAnnotation, (n) => n.type === 'StringLiteral' && tipos.push(n.value))
    }
  })
  return tipos
}
function operacoesIncompletas(tipos: string[], efeitos: Record<string, string[]>): Violacao[] {
  return Object.entries(efeitos).flatMap(([onde, chaves]) => [
    ...tipos.filter((t) => !chaves.includes(t)).map((t) => ({ assunto: `${onde}: ${t}`, problema: 'sem efeito' })),
    ...chaves.filter((c) => !tipos.includes(c)).map((c) => ({ assunto: `${onde}: ${c}`, problema: 'não está em TipoOperacao' })),
  ])
}

describe('camadas', () => {
  it('shared/ não depende de ninguém; app/ e server/ não se importam', () => {
    const fs = fontes('app', 'server', 'shared')
    conferir('camadas', fs, camadas(fs))
  })

  it('caso ruim: import relativo, por apelido, só de tipo, de pacote e automático', () => {
    quebra(
      camadas([
        fonte('server/utils/db.ts', 'export async function useDb() {}'),
        fonte('app/pages/a.vue', `<script setup lang="ts">import { useDb } from '~~/server/utils/db'</script>`),
        fonte('server/api/b.get.ts', `import type { X } from '../../app/utils/x'`),
        fonte('shared/utils/c.ts', `import fs from 'node:fs'\nexport const z = () => useDb()`),
        fonte('shared/utils/ok.ts', `import { z } from './c.ts'\nexport const f = (useDb: number) => useDb + z.useDb`),
      ]),
      'app/pages/a.vue: ~~/server/utils/db',
      'server/api/b.get.ts: ../../app/utils/x',
      'shared/utils/c.ts: node:fs',
      'shared/utils/c.ts: useDb',
    )
  })
})

describe('shared/utils é puro', () => {
  it('não lê relógio, sorteio, rede nem ambiente', () => {
    const fs = fontes('shared/utils')
    conferir('shared-puro', fs, impurezas(fs))
  })

  it('caso ruim', () => {
    const f = fonte('shared/utils/x.ts', `export const a = () => [Date.now(), Math.random(), new Date(), process.env.X, new Date(0), ({ window: 1 }).window]`)
    const p = 'shared/utils/x.ts'
    quebra(impurezas([f]), `${p}: Date.now`, `${p}: Math.random`, `${p}: new Date()`, `${p}: process`)
  })
})

describe('Lista e Mercado sem conexão', () => {
  it('as duas telas gravam pela fila', () => {
    const telas = telasSemConexao()
    conferir('gravar-pela-fila', telas, gravacoesDiretas(telas))
  })

  it('caso ruim: gravação na página, dentro de um componente dela e com opções calculadas', () => {
    const vue = (script: string, template = '') => `<template>${template}</template><script setup lang="ts">${script}</script>`
    const paginas = [fonte('app/pages/index.vue', vue("$fetch('/api/lista'); $fetch(`/api/lista/${id}`, { method: 'delete' })", '<Folha />'))]
    const componentes = [
      fonte('app/components/Folha.vue', vue("fetch('/api/x', opcoes)")),
      fonte('app/components/Outra.vue', vue("$fetch('/api/y', { method: 'POST' })")),
    ]
    quebra(gravacoesDiretas(telasE(componentes, paginas)), 'app/pages/index.vue: DELETE /api/lista/:x', 'app/components/Folha.vue: ? /api/x')
  })

  it('toda operação tem efeito no celular e no servidor', () => {
    const [offline] = fontes('shared/utils').filter((f) => f.caminho.endsWith('/offline.ts'))
    const [sincronizacao] = fontes('server/utils').filter((f) => f.caminho.endsWith('/sincronizacao.ts'))
    const tipos = tiposDeOperacao(offline!)
    const efeitos = { projetar: chavesDaConstante(offline!, 'aplicar'), executar: chavesDaConstante(sincronizacao!, 'executar') }
    conferir('operacoes-completas', tipos, operacoesIncompletas(tipos, efeitos))
  })

  it('caso ruim: falta de um lado, sobra do outro', () => {
    const f = fonte('x.ts', `type TipoOperacao = 'a' | 'b'\nconst aplicar: Record<TipoOperacao, () => void> = { a: () => {}, 'c': () => {} }`)
    quebra(operacoesIncompletas(tiposDeOperacao(f), { projetar: chavesDaConstante(f, 'aplicar') }), 'projetar: b', 'projetar: c')
  })
})

/** O que desliga o `make tipos` num ponto do código. */
function escapesDeTipo(fs: Fonte[]): Violacao[] {
  const violacoes: Violacao[] = []
  for (const f of fs) {
    const achou = (o: string) => violacoes.push({ assunto: `${f.caminho}: ${o}`, problema: 'desliga a checagem de tipos' })
    for (const [, diretiva] of f.texto.matchAll(/(?:\/\/|\/\*|<!--)\s*(@(?:ts|vue)-(?:ignore|nocheck|expect-error|skip))/g)) achou(diretiva!)
    percorrer(f.ast, (no) => {
      if (no.type === 'TSAnyKeyword') achou('any')
      if (no.type !== 'TSAsExpression') return
      const dentro = no.expression.type === 'ParenthesizedExpression' ? no.expression.expression : no.expression
      if (dentro.type === 'TSAsExpression' && dentro.typeAnnotation.type === 'TSUnknownKeyword') achou('as unknown as')
    })
    if (/\bas\s+(any|unknown\s+as)\b/.test(f.template)) achou('as any no template')
  }
  return violacoes
}

describe('tipos', () => {
  it('app/, server/ e shared/ não desligam a checagem', () => {
    const fs = fontes('app', 'server', 'shared')
    conferir('tipos-sem-escape', fs, escapesDeTipo(fs))
  })

  it('caso ruim: any, conversão dupla, diretiva e no template', () => {
    const x = 'shared/x.ts'
    const v = 'app/x.vue'
    quebra(
      escapesDeTipo([
        fonte(x, '// @ts-ignore\nexport const a = (b: any) => (b as unknown) as string\nexport const c = "any" as string'),
        fonte(v, '<template><p>{{ (a as any).b }}</p></template><script setup lang="ts">const a = 1</script>'),
      ]),
      `${x}: @ts-ignore`,
      `${x}: any`,
      `${x}: as unknown as`,
      `${v}: as any no template`,
    )
  })
})

/** GETs sem contrato, e contratos de rotas que não existem mais. */
function leiturasSemContrato(existentes: Rota[], contratos: string[]): Violacao[] {
  const gets = existentes.filter((r) => r.metodo === 'GET').map((r) => r.caminho)
  return [
    ...gets.filter((c) => !contratos.includes(c)).map((c) => ({ assunto: `GET ${c}`, problema: 'ninguém confere o formato da resposta' })),
    ...contratos.filter((c) => !gets.includes(c)).map((c) => ({ assunto: `GET ${c}`, problema: 'tem contrato, mas a rota não existe' })),
  ]
}

describe('contrato da API', () => {
  it('todo GET tem o formato da resposta conferido', () => {
    conferir('leituras-com-contrato', rotas, leiturasSemContrato(rotas, Object.keys(LEITURAS)))
  })

  it('caso ruim: rota sem contrato e contrato sem rota', () => {
    const rota = (metodo: string, caminho: string): Rota => ({ metodo, caminho, arquivo: '' })
    const existentes = [rota('GET', '/api/a'), rota('GET', '/api/b'), rota('POST', '/api/c')]
    quebra(leiturasSemContrato(existentes, ['/api/a', '/api/z']), 'GET /api/b', 'GET /api/z')
  })
})

/** O que roda dentro dos argumentos de uma chamada a `nome`. */
function dentroDe(f: Fonte, nome: string): Set<No> {
  const nos = new Set<No>()
  percorrer(f.ast, (no) => {
    if (no.type === 'CallExpression' && nomeDe(no.callee) === nome) for (const a of no.arguments) percorrer(a, (n) => nos.add(n))
  })
  return nos
}

const leiturasCruas = (fs: Fonte[]): Violacao[] =>
  fs.flatMap((f) => {
    const achados: Violacao[] = []
    percorrer(f.ast, (no) => {
      if (no.type !== 'CallExpression') return
      const nome = nomeDe(no.callee)
      if (/^read(Body|RawBody|ValidatedBody|FormData|MultipartFormData)$/.test(nome)) achados.push({ assunto: `${f.caminho}: ${nome}`, problema: 'usa o corpo sem conferir o formato' })
    })
    return achados
  })

describe('corpo das requisições', () => {
  it('só é lido pelas funções que conferem o formato', () => {
    const fs = fontes('server').filter((f) => f.caminho !== 'server/utils/entrada.ts')
    conferir('corpo-validado', fs, leiturasCruas(fs))
  })

  it('caso ruim: readBody direto na rota', () => {
    quebra(leiturasCruas([fonte('server/api/a.put.ts', 'const a = await readBody(event); const b = await lerCorpo(event)')]), 'server/api/a.put.ts: readBody')
  })
})

const DIA_LOCAL = /^get(Day|Date|Month|FullYear|Hours|Minutes)$/

/** Datas lidas no fuso de quem roda. As migrações ficam de fora: as publicadas não mudam. */
function diasLocais(fs: Fonte[]): Violacao[] {
  const violacoes: Violacao[] = []
  for (const f of fs) {
    const achou = (o: string) => violacoes.push({ assunto: `${f.caminho}: ${o}`, problema: 'usa o fuso do container, e não o de São Paulo' })
    const semFuso = (opcoes: No) => !chavesDe(opcoes)?.includes('timeZone')
    percorrer(f.ast, (no) => {
      if (no.type === 'CallExpression' && no.callee.type === 'MemberExpression') {
        const metodo = no.callee.property.name ?? ''
        const ehData = metodo !== 'toLocaleString' || nomeDe(no.callee.object?.callee) === 'Date'
        if (DIA_LOCAL.test(metodo)) achou(metodo)
        if (/^toLocale(Date|Time)?String$/.test(metodo) && ehData && semFuso(no.arguments[1])) achou(metodo)
      }
      if (/^(New|Call)Expression$/.test(no.type) && nomeDe(no.callee) === 'Intl.DateTimeFormat' && semFuso(no.arguments[1])) achou('Intl.DateTimeFormat')
      if (no.type !== 'TaggedTemplateExpression') return
      const sql = no.quasi.quasis.map((q: No) => q.value.cooked).join('$')
      for (const [achado] of sql.matchAll(/\b(current_date|current_time|localtime|localtimestamp)\b/gi)) achou(achado)
      if (/(\bnow\(\)|_em|\bem)\s*::\s*date\b/i.test(sql)) achou('::date')
    })
  }
  return violacoes
}

describe('dia de São Paulo', () => {
  it('servidor e regras não usam o fuso do container', () => {
    const fs = fontes('server/api', 'server/utils', 'server/plugins', 'shared')
    conferir('dia-de-sao-paulo', fs, diasLocais(fs))
  })

  it('caso ruim: métodos locais, formato sem fuso e SQL', () => {
    const p = 'server/a.ts'
    const f = fonte(
      p,
      `d.getDay(); d.getUTCDay(); n.toLocaleString('pt-BR'); new Date(x).toLocaleString('pt-BR', { day: '2-digit' })
      d.toLocaleDateString('pt-BR', { timeZone: TZ }); new Intl.DateTimeFormat('pt-BR')
      sql\`select current_date, criado_em::date, (em at time zone 'America/Sao_Paulo')::date\``,
    )
    quebra(diasLocais([f]), ...['getDay', 'toLocaleString', 'Intl.DateTimeFormat', 'current_date', '::date'].map((a) => `${p}: ${a}`))
  })
})

/** Dinheiro escrito sem formatarDinheiro: fica à mostra com os valores ocultos. */
function dinheiroAMostra(fs: Fonte[]): Violacao[] {
  const violacoes: Violacao[] = []
  for (const f of fs) {
    const achou = (o: string) => violacoes.push({ assunto: `${f.caminho}: ${o}`, problema: 'mostra o valor mesmo com "Ocultar valores" ligado' })
    if (/R\$\s*(<[^>]+>\s*)?\{\{/.test(f.template)) achou('R$ no template')
    for (const [, expressao] of f.template.matchAll(/\{\{(.*?)\}\}/gs)) {
      if (/\/\s*100\b/.test(expressao!)) achou('/ 100')
      if (/\bdinheiroParaCampo\b/.test(expressao!)) achou('dinheiroParaCampo')
    }
    percorrer(f.ast, (no) => {
      if (no.type === 'TemplateLiteral' && no.quasis.slice(0, -1).some((q: No) => /R\$\s*$/.test(q.value.cooked))) achou('R$ no texto')
      if (no.type === 'BinaryExpression' && no.operator === '+' && /R\$\s*$/.test(textoLiteral(no.left) ?? '')) achou('R$ no texto')
      if (no.type === 'BinaryExpression' && no.operator === '/' && no.right.value === 100) achou('/ 100')
      if (no.type === 'ObjectProperty' && no.value.value === 'currency') achou('currency')
    })
  }
  return violacoes
}

const numerosCrus = (fs: Fonte[]): Violacao[] =>
  fs.flatMap((f) => (/\bparseFloat\b|v-model[\w.-]*\.number="[^"]*(?:preco|valor|quantidade|peso|total)/i.test(`${f.texto}`) ? [{ assunto: f.caminho, problema: 'lê o número no formato americano' }] : []))

describe('valores na tela', () => {
  it('dinheiro só aparece por formatarDinheiro', () => {
    const fs = fontes('app')
    conferir('dinheiro-ocultavel', fs, dinheiroAMostra(fs))
  })

  it('caso ruim: no template, no texto montado e a conta de centavos à mão', () => {
    const f = fonte(
      'app/a.vue',
      "<template><p>Total (R$) R$ <b>{{ x }}</b> {{ y / 100 }} {{ dinheiroParaCampo(z) }}</p></template><script setup lang=\"ts\">const a = `R$ ${v}`\nconst b = v / 100\nconst c = { style: 'currency' }\nconst d = `${v} (R$)`</script>",
    )
    quebra(dinheiroAMostra([f]), ...['R$ no template', '/ 100', 'dinheiroParaCampo', 'R$ no texto', 'currency'].map((a) => `app/a.vue: ${a}`))
  })

  it('número digitado é lido no formato brasileiro', () => {
    const fs = fontes('app', 'server', 'shared')
    conferir('numero-brasileiro', fs, numerosCrus(fs))
  })

  it('caso ruim: parseFloat e campo numérico de preço', () => {
    const vue = (campo: string) => `<template><input v-model.number="${campo}" /></template><script setup lang="ts">const a = 1</script>`
    quebra(
      numerosCrus([fonte('server/a.ts', 'parseFloat(x)'), fonte('app/b.vue', vue('linha.preco')), fonte('app/c.vue', vue('recarga.dia'))]),
      'server/a.ts',
      'app/b.vue',
    )
  })
})

const CHAMADAS_HTTP = ['fetch', '$fetch', '$fetch.raw', 'globalThis.fetch', 'ofetch']
const SEFAZ = 'server/utils/nfce.ts'
const HOME_ASSISTANT = 'server/utils/alexa.ts'

function saidas(fs: Fonte[]): Violacao[] {
  const violacoes: Violacao[] = []
  for (const f of fs) {
    if (f.caminho === HOME_ASSISTANT) continue
    const semTrace = dentroDe(f, 'chamadaExterna')
    /** Funções que consultam a SEFAZ: só podem ser chamadas por dentro de chamadaExterna. */
    const consultam = new Map<string, Set<No>>()
    if (f.caminho === SEFAZ) {
      percorrer(f.ast, (no) => {
        if (no.type !== 'FunctionDeclaration') return
        const nos = new Set<No>()
        let busca = false
        percorrer(no, (n) => {
          nos.add(n)
          if (n.type === 'CallExpression' && CHAMADAS_HTTP.includes(nomeDe(n.callee)) && !semTrace.has(n)) busca = true
        })
        if (busca) consultam.set(no.id.name, nos)
      })
    }
    percorrer(f.ast, (no) => {
      if (no.type !== 'CallExpression') return
      const nome = nomeDe(no.callee)
      const assunto = `${f.caminho}: ${nome}`
      if (CHAMADAS_HTTP.includes(nome)) {
        if (f.caminho !== SEFAZ) violacoes.push({ assunto, problema: 'chama um serviço de fora' })
        else if (!semTrace.has(no) && ![...consultam.values()].some((nos) => nos.has(no))) violacoes.push({ assunto, problema: 'o link da nota iria para os traces' })
      } else if (consultam.has(nome) && !semTrace.has(no)) violacoes.push({ assunto, problema: 'consulta a SEFAZ fora de chamadaExterna: o link da nota iria para os traces' })
    })
  }
  return violacoes
}

const otelNoApp = (fs: Fonte[]): Violacao[] =>
  fs.flatMap((f) =>
    importados(f)
      .filter((m) => /^@opentelemetry\/|^import-in-the-middle/.test(m) && !/^@opentelemetry\/(api|core)$/.test(m))
      .map((m) => ({ assunto: `${f.caminho}: ${m}`, problema: 'liga o SDK dentro do app' })),
  )

describe('o servidor e o mundo de fora', () => {
  it('só fala com a SEFAZ e com o Home Assistant, e o link da nota não vai para os traces', () => {
    const fs = fontes('server')
    conferir('saida-para-fora', fs, saidas(fs))
  })

  it('caso ruim: outro serviço, e a SEFAZ sem chamadaExterna', () => {
    quebra(
      saidas([
        fonte('server/api/a.ts', "$fetch('https://x')"),
        fonte(HOME_ASSISTANT, "fetch('http://ha')"),
        fonte(SEFAZ, "async function buscar(u) { return fetch(u) }\nexport const a = (u) => chamadaExterna('x', {}, () => buscar(u))\nexport const b = (u) => buscar(u)"),
      ]),
      'server/api/a.ts: $fetch',
      `${SEFAZ}: buscar`,
    )
    quebra(saidas([fonte(SEFAZ, 'export const c = (u) => fetch(u)')]), `${SEFAZ}: fetch`)
  })

  it('o SDK do OpenTelemetry fica em otel/', () => {
    const fs = fontes('server', 'app')
    conferir('otel-fora-do-app', fs, otelNoApp(fs))
  })

  it('caso ruim: o SDK importado no servidor', () => {
    quebra(otelNoApp([fonte('server/a.ts', "import { trace } from '@opentelemetry/api'\nimport { NodeSDK } from '@opentelemetry/sdk-node'")]), 'server/a.ts: @opentelemetry/sdk-node')
  })
})
