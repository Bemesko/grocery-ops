// Regras sobre os próprios testes: nenhum fica verde sem conferir nada.
import { describe, it } from 'node:test'
import { conferir, fonte, fontes, nomeDe, percorrer, quebra, textoLiteral, type Fonte, type No, type Violacao } from './regras.ts'

const BLOCO = /^(it|test|describe|suite)(\.|$)/
const DESLIGA = ['skip', 'only', 'todo', 'fixme', 'fail']
const ehFuncao = (no: No) => /^(ArrowFunctionExpression|FunctionExpression|FunctionDeclaration)$/.test(no?.type)

/** Nome do teste, para o assunto da violação. */
const titulo = (f: Fonte, no: No) => `${f.caminho}: ${textoLiteral(no.arguments[0]) ?? '?'}`

const confere = (no: No, nomes: Set<string>): boolean => {
  let achou = false
  percorrer(no, (n) => {
    if (n.type === 'CallExpression' && (nomes.has(nomeDe(n.callee).split('.')[0]!) || /^expect\(/.test(nomeDe(n.callee)) || nomeDe(n.callee) === 'fc.assert')) achou = true
  })
  return achou
}

/** `assert`, `expect` e as funções dos testes que os chamam, direto ou por outra. */
function verificadores(fs: Fonte[]): Set<string> {
  const nomes = new Set(['assert', 'expect'])
  const funcoes: [string, No][] = []
  for (const f of fs) {
    percorrer(f.ast, (no) => {
      if (no.type === 'FunctionDeclaration' && no.id) funcoes.push([no.id.name, no.body])
      if (no.type === 'VariableDeclarator' && no.id.name && ehFuncao(no.init)) funcoes.push([no.id.name, no.init.body])
    })
  }
  for (let antes = -1; antes !== nomes.size; ) {
    antes = nomes.size
    for (const [nome, corpo] of funcoes) if (!nomes.has(nome) && confere(corpo, nomes)) nomes.add(nome)
  }
  return nomes
}

function testesFracos(fs: Fonte[]): Violacao[] {
  const violacoes: Violacao[] = []
  const nomes = verificadores(fs)
  for (const f of fs) {
    percorrer(f.ast, (no, pai) => {
      if (no.type !== 'CallExpression') return
      const nome = nomeDe(no.callee)
      if (nome === 'fc.assert' && !['AwaitExpression', 'ReturnStatement'].includes(pai?.type) && !ehFuncao(pai)) {
        violacoes.push({ assunto: `${f.caminho}: fc.assert`, problema: 'sem `await`: a falha escapa do teste' })
      }
      if (!BLOCO.test(nome)) return
      const [bloco, ...modos] = nome.split('.')
      const opcoes = no.arguments.find((a: No) => a.type === 'ObjectExpression')
      const opcao = opcoes?.properties.find((p: No) => DESLIGA.includes(p.key?.name))?.key.name
      const desligado = modos.find((m) => DESLIGA.includes(m)) ?? opcao
      if (desligado) violacoes.push({ assunto: titulo(f, no), problema: `usa \`${desligado}\`: este ou os outros testes não rodam` })
      const corpo = no.arguments.find(ehFuncao)
      if (modos.length || !/^(it|test)$/.test(bloco!) || desligado) return
      if (!corpo || !confere(corpo, nomes)) violacoes.push({ assunto: titulo(f, no), problema: 'não verifica nada' })
    })
  }
  return violacoes
}

/** Um mutante calado no código some da nota do teste de mutação. */
const mutantesCalados = (fs: Fonte[]): Violacao[] =>
  fs.filter((f) => /\bStryker\s+disable\b/.test(f.texto)).map((f) => ({ assunto: f.caminho, problema: 'usa `Stryker disable`' }))

describe('os testes', () => {
  it('rodam todos, esperam as propriedades e verificam alguma coisa', () => {
    const fs = fontes('tests')
    conferir('testes-de-verdade', fs, [...testesFracos(fs), ...mutantesCalados(fontes('shared', 'server', 'app'))])
  })

  it('caso ruim: pulado, só ele, sem await e sem verificação', () => {
    const f = fonte(
      'tests/x.test.ts',
      `
      const ajuda = (x) => assert.ok(x)
      const outra = (x) => ajuda(x)
      it('bom', () => outra(1))
      it('com expect', async () => { await expect(p).not.toBeVisible() })
      it('esperado', async () => { await fc.assert(p) })
      it.skip('pulado', () => assert.ok(1))
      test('opção', { only: true }, () => assert.ok(1))
      it('vazio', () => { calcular() })
      it('sem corpo')
      describe('grupo', () => { it('solto', () => { fc.assert(p) }) })
      `,
    )
    quebra(
      testesFracos([f]),
      ...['pulado', 'opção', 'vazio', 'sem corpo', 'fc.assert'].map((t) => `tests/x.test.ts: ${t}`),
    )
    quebra(mutantesCalados([fonte('shared/utils/x.ts', '// Stryker disable all\nexport const a = 1')]), 'shared/utils/x.ts')
  })
})
