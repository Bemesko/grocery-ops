// O programa do TypeScript, com os .vue: o que o `vue-tsc` monta, aberto para as regras consultarem tipos.
import { dirname } from 'node:path'
import { proxyCreateProgram } from '@volar/typescript'
import { createParsedCommandLine, createVueLanguagePlugin } from '@vue/language-core'
import ts from 'typescript'
import { RAIZ } from '../arquitetura/regras.ts'

export interface Programa {
  checker: ts.TypeChecker
  arquivos: ts.SourceFile[]
}

const criar = (projeto: string) =>
  proxyCreateProgram(ts, ts.createProgram, (_, { options }) => ({
    languagePlugins: [createVueLanguagePlugin(ts, options, createParsedCommandLine(ts, ts.sys, projeto).vueOptions)],
  }))

/** Os arquivos do repositório (sem .nuxt nem node_modules) de um tsconfig. */
export function programa(tsconfig: string): Programa {
  const projeto = `${RAIZ}${tsconfig}`
  if (!ts.sys.fileExists(projeto)) throw new Error(`Falta ${tsconfig}: rode \`npx nuxt prepare\`.`)
  const vue = [{ extension: '.vue', isMixedContent: true, scriptKind: ts.ScriptKind.Deferred }]
  const lido = ts.readConfigFile(projeto, ts.sys.readFile)
  const { fileNames, options } = ts.parseJsonConfigFileContent(lido.config, ts.sys, dirname(projeto), {}, projeto, undefined, vue)
  const opcoes = { ...options, noEmit: true, allowNonTsExtensions: true }
  return montar(criar(projeto)({ rootNames: fileNames, options: opcoes, host: ts.createCompilerHost(opcoes, true) }))
}

/** Um programa com arquivos de mentira, para os casos ruins. */
export function programaDe(textos: Record<string, string>): Programa {
  const opcoes: ts.CompilerOptions = { strict: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, noEmit: true, types: [] }
  const host = ts.createCompilerHost(opcoes)
  const { getSourceFile, fileExists, readFile } = host
  const daRaiz = (c: string) => (c.startsWith(RAIZ) ? textos[c.slice(RAIZ.length)] : undefined)
  host.getSourceFile = (c, v, ...r) => {
    const texto = daRaiz(c)
    return texto === undefined ? getSourceFile(c, v, ...r) : ts.createSourceFile(c, texto, v, true)
  }
  host.fileExists = (c) => daRaiz(c) !== undefined || fileExists(c)
  host.readFile = (c) => daRaiz(c) ?? readFile(c)
  return montar(ts.createProgram(Object.keys(textos).map((c) => `${RAIZ}${c}`), opcoes, host))
}

const montar = (p: ts.Program): Programa => ({
  checker: p.getTypeChecker(),
  arquivos: p.getSourceFiles().filter((a) => a.fileName.startsWith(RAIZ) && !/\/(node_modules|\.nuxt|\.cache)\//.test(a.fileName)),
})

export const caminhoDe = (a: ts.SourceFile) => a.fileName.slice(RAIZ.length)

export function percorrerTs(no: ts.Node, entrar: (no: ts.Node) => void) {
  entrar(no)
  ts.forEachChild(no, (filho) => percorrerTs(filho, entrar))
}
