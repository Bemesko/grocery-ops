// Regras de arquitetura que precisam saber o tipo de cada valor, e não só como o código está escrito.
import { before, describe, it } from 'node:test'
import ts from 'typescript'
import { conferir, quebra, telasSemConexao, type Violacao } from '../arquitetura/regras.ts'
import { caminhoDe, percorrerTs, programa, programaDe, type Programa } from './programa.ts'

let app: Programa
let servidor: Programa
let testes: Programa
before(() => {
  app = programa('.nuxt/tsconfig.app.json')
  servidor = programa('.nuxt/tsconfig.server.json')
  testes = programa('tests/tsconfig.json')
})

const em = (p: Programa, ...pastas: string[]) => p.arquivos.filter((a) => pastas.some((x) => caminhoDe(a).startsWith(x)))
const resumo = (no: ts.Node) => no.getText().replace(/\s+/g, ' ').slice(0, 60)

/** O node:test espera sozinho o que `it` e companhia devolvem. */
const DO_NODE_TEST = /^(describe|suite|it|test|before|after|beforeEach|afterEach)(\.\w+)?$/

function promessasSoltas(p: Programa, arquivos: ts.SourceFile[]): Violacao[] {
  const violacoes: Violacao[] = []
  const tratada = (e: ts.Expression) =>
    ts.isCallExpression(e) && ((ts.isPropertyAccessExpression(e.expression) && e.expression.name.text === 'catch') || DO_NODE_TEST.test(e.expression.getText()))
  for (const a of arquivos) {
    percorrerTs(a, (no) => {
      if (!ts.isExpressionStatement(no) || ts.isBinaryExpression(no.expression) || tratada(no.expression)) return
      if (!p.checker.getPropertyOfType(p.checker.getApparentType(p.checker.getTypeAtLocation(no.expression)), 'then')) return
      violacoes.push({ assunto: `${caminhoDe(a)}: ${resumo(no.expression)}`, problema: 'ninguém espera esta promessa' })
    })
  }
  return violacoes
}

/** O valor é o `$fetch` do Nuxt ou o `fetch` do navegador, com qualquer nome? */
function ehFetch(p: Programa, no: ts.Expression): boolean {
  const tipo = p.checker.getTypeAtLocation(no)
  if ((tipo.aliasSymbol ?? tipo.symbol)?.name === '$Fetch') return true
  return tipo.getCallSignatures().some((s) => (s.declaration as ts.FunctionDeclaration | undefined)?.name?.getText() === 'fetch')
}

/** Só é leitura se dá para ver que é: sem opções, ou com opções escritas ali e sem outro método. */
function grava(chamada: ts.CallExpression): boolean {
  const opcoes = chamada.arguments[1]
  if (!opcoes) return false
  if (!ts.isObjectLiteralExpression(opcoes)) return true
  if (opcoes.properties.some(ts.isSpreadAssignment)) return true
  const metodo = opcoes.properties.find((x) => x.name?.getText() === 'method')
  if (!metodo) return false
  return !(ts.isPropertyAssignment(metodo) && ts.isStringLiteralLike(metodo.initializer) && metodo.initializer.text.toUpperCase() === 'GET')
}

/** A fila offline é quem fala com o servidor pelas duas telas. */
const FILA = 'app/composables/useOffline.ts'

function atalhosParaGravar(p: Programa, telas: string[]): Violacao[] {
  const vistas = new Map<ts.Node, boolean>()
  /** A função chega a gravar no servidor, direto ou por outra função do app? */
  const alcanca = (funcao: ts.Node): boolean => {
    if (vistas.has(funcao)) return vistas.get(funcao)!
    vistas.set(funcao, false)
    let achou = false
    percorrerTs(funcao, (no) => {
      if (achou || !ts.isCallExpression(no)) return
      const alvo = declaracao(no)
      achou = ehFetch(p, no.expression) ? grava(no) : alvo !== null && alcanca(alvo)
    })
    vistas.set(funcao, achou)
    return achou
  }
  /** A função chamada, se for do app e não for a fila. */
  const declaracao = (no: ts.CallExpression): ts.Node | null => {
    const d = p.checker.getResolvedSignature(no)?.declaration
    if (!d || !('body' in d) || !d.body) return null
    const caminho = caminhoDe(d.getSourceFile())
    return caminho.startsWith('app/') && caminho !== FILA ? d : null
  }
  const violacoes: Violacao[] = []
  for (const a of p.arquivos.filter((x) => telas.includes(caminhoDe(x)))) {
    percorrerTs(a, (no) => {
      if (!ts.isCallExpression(no)) return
      const nome = no.expression.getText()
      const assunto = `${caminhoDe(a)}: ${nome}`
      if (ehFetch(p, no.expression)) {
        // Com o nome de sempre, quem cuida é a regra gravar-pela-fila.
        if (!/^\$?fetch(\.raw)?$/.test(nome) && grava(no)) violacoes.push({ assunto, problema: 'é o $fetch com outro nome' })
        return
      }
      const alvo = declaracao(no)
      if (alvo && !telas.includes(caminhoDe(alvo.getSourceFile())) && alcanca(alvo)) {
        violacoes.push({ assunto, problema: `grava direto no servidor, em ${caminhoDe(alvo.getSourceFile())}` })
      }
    })
  }
  return violacoes
}

/** Chaves de log em que texto livre é esperado: mensagem de erro, UUID da operação, id da migração e caminho sem a query. */
const CHAVES_DE_TEXTO = ['erro', 'operacao', 'migracao', 'path', 'method']

function textoLivreNoLog(p: Programa, arquivos: ts.SourceFile[]): Violacao[] {
  const violacoes: Violacao[] = []
  const FECHADO = ts.TypeFlags.NumberLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.StringLiteral | ts.TypeFlags.Null | ts.TypeFlags.Undefined
  const fechado = (t: ts.Type): boolean => (t.isUnion() ? t.types.every(fechado) : Boolean(t.flags & FECHADO))
  for (const a of arquivos) {
    percorrerTs(a, (no) => {
      if (!ts.isCallExpression(no) || no.expression.getText() !== 'log') return
      const atributos = no.arguments[2]
      if (!atributos || !ts.isObjectLiteralExpression(atributos)) return
      for (const x of atributos.properties) {
        const chave = x.name?.getText() ?? '?'
        const valor = ts.isPropertyAssignment(x) ? x.initializer : x
        const tipo = ts.isShorthandPropertyAssignment(x)
          ? p.checker.getTypeOfSymbol(p.checker.getShorthandAssignmentValueSymbol(x)!)
          : p.checker.getTypeAtLocation(valor)
        if (CHAVES_DE_TEXTO.includes(chave) || fechado(tipo)) continue
        violacoes.push({ assunto: `${caminhoDe(a)}: ${chave}`, problema: `o tipo é \`${p.checker.typeToString(tipo)}\`` })
      }
    })
  }
  return violacoes
}

describe('promessas', () => {
  it('no servidor e nos testes, toda promessa é esperada', () => {
    const doServidor = em(servidor, 'server/')
    const dosTestes = em(testes, 'tests/')
    conferir('promessas-esperadas', doServidor.length && dosTestes.length ? [...doServidor, ...dosTestes] : [], [
      ...promessasSoltas(servidor, doServidor),
      ...promessasSoltas(testes, dosTestes),
    ])
  })

  it('caso ruim: consulta e função assíncrona sem await', () => {
    const p = programaDe({
      'server/x.ts': `
        declare const sql: (t: TemplateStringsArray) => PromiseLike<number[]>
        declare function gravar(): Promise<void>
        export async function a() {
          sql\`delete from x\`
          gravar()
          await gravar()
          gravar().catch(() => {})
          return gravar()
        }`,
    })
    quebra(promessasSoltas(p, p.arquivos), 'server/x.ts: sql`delete from x`', 'server/x.ts: gravar()')
  })
})

describe('Lista e Mercado sem conexão', () => {
  it('nenhum atalho grava fora da fila', () => {
    const telas = telasSemConexao().map((t) => t.caminho)
    const achadas = app.arquivos.filter((a) => telas.includes(caminhoDe(a)))
    conferir('gravar-sem-atalho', achadas.length === telas.length ? telas : [], atalhosParaGravar(app, telas))
  })

  it('caso ruim: outro nome para o $fetch e função que grava por dentro de outra', () => {
    const p = programaDe({
      'app/global.d.ts': 'interface $Fetch { (u: string, o?: { method?: string }): Promise<unknown> }\ndeclare const $fetch: $Fetch',
      'app/utils/x.ts': `
        const enviar = () => $fetch('/api/x', { method: 'POST' })
        export const salvar = async () => { await enviar() }
        export const buscar = () => $fetch('/api/x')`,
      [FILA]: `export const registrar = () => fetch('/api/sincronizar', { method: 'POST' })`,
      'app/pages/tela.ts': `
        import { salvar, buscar } from '../utils/x'
        import { registrar } from '../composables/useOffline'
        const gravar = $fetch
        const local = () => gravar('/api/y', { method: 'PUT' })
        gravar('/api/y')
        local(); salvar(); buscar(); registrar()`,
    })
    quebra(atalhosParaGravar(p, ['app/pages/tela.ts']), 'app/pages/tela.ts: gravar', 'app/pages/tela.ts: salvar')
  })
})

describe('logs', () => {
  it('o valor é número, sim/não ou de uma lista fechada', () => {
    const arquivos = em(servidor, 'server/')
    conferir('logs-sem-texto-livre', arquivos, textoLivreNoLog(servidor, arquivos))
  })

  it('caso ruim: texto livre e any com uma chave permitida', () => {
    const p = programaDe({
      'server/x.ts': `
        declare function log(n: string, m: string, a?: object): void
        declare const c: { nome: string; status: 'a' | 'b' | null; n?: number; linha: any }
        const tipo = c.nome
        log('info', 'x', { status: c.nome, origem: c.status, itens: c.n, linhas: c.linha, tipo, erro: c.nome })`,
    })
    quebra(textoLivreNoLog(p, p.arquivos), 'server/x.ts: status', 'server/x.ts: linhas', 'server/x.ts: tipo')
  })
})
