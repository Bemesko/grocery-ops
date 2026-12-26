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
    const existentes = [{ metodo: 'GET', caminho: '/api/a' }, { metodo: 'GET', caminho: '/api/b' }, { metodo: 'POST', caminho: '/api/c' }]
    quebra(leiturasSemContrato(existentes, ['/api/a', '/api/z']), 'GET /api/b', 'GET /api/z')
  })
})
