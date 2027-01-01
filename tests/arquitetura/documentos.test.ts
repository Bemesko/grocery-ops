// A documentação gerada (scripts/gerar-docs.ts) diz o que o código diz.
import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { posix } from 'node:path'
import { describe, it } from 'node:test'
import { comandos, descrever, descricaoDaRota, DOCUMENTOS, ErroDeFonte, jobsDoCi, metricasDe, modeloDeDados, reescrever, tabela, variaveisLidas, type Modelo } from '../../scripts/gerar-docs.ts'
import { conferir, fonte, ler, quebra, type Violacao } from './regras.ts'

async function velhos(textos: Record<string, string>, gerar: (texto: string) => Promise<string>): Promise<Violacao[]> {
  const violacoes: Violacao[] = []
  for (const [caminho, texto] of Object.entries(textos)) if ((await gerar(texto)) !== texto) violacoes.push({ assunto: caminho, problema: 'não diz mais o que o código diz' })
  return violacoes
}

describe('documentos gerados', () => {
  it('estão em dia', async () => {
    const textos = Object.fromEntries(DOCUMENTOS.map((d) => [d, ler(d)]))
    conferir('documentos-gerados', Object.values(textos).join('').match(/<!-- generated:/g) ?? [], await velhos(textos, (t) => reescrever(t)))
  })

  it('caso ruim: bloco velho; o que está fora do bloco não conta', async () => {
    const bloco = (conteudo: string) => `prosa\n<!-- generated:a -->\n${conteudo}\n<!-- /generated -->\n`
    quebra(await velhos({ 'velho.md': bloco('x'), 'certo.md': bloco('novo') }, (t) => reescrever(t, { a: () => 'novo' })), 'velho.md')
    await assert.rejects(reescrever(bloco('x'), {}), ErroDeFonte)
  })
})

/** Baixe o limite quando o texto sair do arquivo; nunca suba para caber prosa nova. O bloco gerado não conta. */
const LIMITES: Record<string, number> = { 'AGENTS.md': 440, 'README.md': 535 }
const LUGARES = ['AGENTS.md', 'README.md', 'docs/produto-v1.md', 'docs/produto.md', 'docs/referencia.md']
const RAIZ = new URL('../../', import.meta.url)

/** Todo documento do repositório, fora das pastas que o git ignora. */
function documentos(pasta = ''): string[] {
  const ignoradas = ler('.gitignore').split('\n').filter((l) => l.endsWith('/')).map((l) => l.slice(0, -1))
  return readdirSync(new URL(pasta || '.', RAIZ), { withFileTypes: true }).flatMap((e) => {
    const caminho = `${pasta}${e.name}`
    if (e.isDirectory()) return e.name === '.git' || ignoradas.includes(e.name) || ignoradas.includes(caminho) ? [] : documentos(`${caminho}/`)
    return /\.(md|mdx|markdown)$/i.test(e.name) ? [caminho] : []
  })
}

const palavras = (texto: string) => texto.replace(/<!-- generated:.*?<!-- \/generated -->/gs, '').split(/\s+/).filter(Boolean).length
const compridos = (textos: Record<string, string>, limites: Record<string, number>): Violacao[] =>
  Object.entries(limites).filter(([c, l]) => palavras(textos[c]!) > l).map(([c, l]) => ({ assunto: c, problema: `tem ${palavras(textos[c]!)} palavras, acima do limite de ${l}` }))

const foraDoLugar = (caminhos: string[], lugares: string[]): Violacao[] =>
  caminhos.filter((c) => !lugares.includes(c)).map((c) => ({ assunto: c, problema: 'é um documento novo' }))

const semBlocos = (texto: string) => texto.replace(/^ *```.*?^ *```/gms, '')

/** As âncoras que o GitHub dá aos títulos. */
function ancoras(texto: string): Set<string> {
  const vezes = new Map<string, number>()
  const achadas = new Set<string>()
  for (const [, titulo] of semBlocos(texto).matchAll(/^#+ (.+)$/gm)) {
    const ancora = titulo!.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim().toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replaceAll(' ', '-')
    const n = vezes.get(ancora) ?? 0
    vezes.set(ancora, n + 1)
    achadas.add(n ? `${ancora}-${n}` : ancora)
  }
  return achadas
}

function linksQuebrados(textos: Record<string, string>, existe: (caminho: string) => boolean): Violacao[] {
  const violacoes: Violacao[] = []
  for (const [caminho, texto] of Object.entries(textos)) {
    for (const [, link] of semBlocos(texto).replace(/`[^`\n]*`/g, '').matchAll(/\]\(([^)\s]+)\)/g)) {
      if (/^[a-z]+:/.test(link!)) continue
      const [arquivo, ancora] = link!.split('#') as [string, string?]
      const destino = arquivo ? posix.join(posix.dirname(caminho), arquivo) : caminho
      if (!existe(destino)) violacoes.push({ assunto: `${caminho}: ${link}`, problema: 'o arquivo não existe' })
      else if (ancora && textos[destino] !== undefined && !ancoras(textos[destino]).has(ancora)) violacoes.push({ assunto: `${caminho}: ${link}`, problema: 'o título não existe' })
    }
  }
  return violacoes
}

describe('documentos', () => {
  const textos = Object.fromEntries(documentos().map((d) => [d, ler(d)]))

  it('são curtos', () => conferir('limite-de-palavras', Object.keys(LIMITES), compridos(textos, LIMITES)))
  it('estão nos lugares conhecidos', () => conferir('lugar-dos-documentos', Object.keys(textos), foraDoLugar(Object.keys(textos), LUGARES)))
  it('têm links que funcionam', () => conferir('links-que-funcionam', Object.keys(textos), linksQuebrados(textos, (c) => existsSync(new URL(c, RAIZ)))))

  it('caso ruim: comprido sem contar o bloco gerado, e documento fora da lista', () => {
    const gerado = 'a b <!-- generated:x -->\nc d e\n<!-- /generated -->'
    quebra(compridos({ 'a.md': gerado, 'b.md': 'a b c' }, { 'a.md': 2, 'b.md': 2 }), 'b.md')
    quebra(foraDoLugar(['a.md', 'PLANO.MD'], ['a.md']), 'PLANO.MD')
  })

  it('caso ruim: link para arquivo ou título que não existe', () => {
    const a = '[b](b.md#são-só-duas-1) [site](https://x.y/z#w) `[c](sumiu.md)` [b](b.md#sumiu) [c](sumiu.md) [aqui](#nada)\n```\n[d](sumiu2.md)\n```'
    const textosRuins = { 'docs/a.md': a, 'docs/b.md': '# São: só `duas`\n## São só duas\n```\n# sumiu\n```\n' }
    quebra(linksQuebrados(textosRuins, (c) => c in textosRuins), 'docs/a.md: b.md#sumiu', 'docs/a.md: sumiu.md', 'docs/a.md: #nada')
  })
})

describe('gerador', () => {
  it('descrição que falta ou que sobra é erro', () => {
    assert.deepEqual(descrever({ a: 'x' }, 'M', ['a']), [['`a`', 'x']])
    assert.throws(() => descrever({ a: 'x' }, 'M', ['a', 'b']), /descreva em M.*: b$/)
    assert.throws(() => descrever({ a: 'x', b: 'y' }, 'M', ['a']), /tire de M.*: b$/)
  })

  it('a rota se descreve no comentário do export default, ou no que abre o arquivo', () => {
    const rota = (texto: string) => descricaoDaRota(fonte('server/api/a.get.ts', texto))
    assert.equal(rota("// Lê isto (ex.: aquilo)\n// e isso. Mais nada.\nimport a from 'a'\nexport default a"), 'Lê isto (ex.: aquilo) e isso')
    assert.equal(rota("// Um limite.\nconst a = 1\n/**\n * Faz aquilo.\n */\nexport default a"), 'Faz aquilo')
    assert.throws(() => rota('export default 1'), ErroDeFonte)
  })

  it('job sem comentário e métrica sem descrição são erro', () => {
    assert.deepEqual(jobsDoCi('jobs:\n  # Confere. Sempre.\n  a:\n    steps: []\n'), [['`a`', 'Confere']])
    assert.throws(() => jobsDoCi('jobs:\n  a:\n    steps: []\n'), ErroDeFonte)
    assert.deepEqual(metricasDe(fonte('a.ts', "meter.createCounter('x', { description: 'y' })")), [['`x`', 'counter', 'y']])
    assert.throws(() => metricasDe(fonte('a.ts', "meter.createCounter('x', {})")), ErroDeFonte)
  })

  it('acha as variáveis lidas e recusa nome calculado', () => {
    assert.deepEqual([...variaveisLidas([fonte('a.ts', 'process.env.A; process.env.A; env.B')])], [['A', new Set(['a.ts'])]])
    assert.throws(() => variaveisLidas([fonte('a.ts', 'process.env[x]')]), ErroDeFonte)
  })

  it('comandos e tabelas', () => {
    assert.match(comandos('.PHONY: a\na: b ## Faz | isto\nsem:\n'), /\| `make a` \| Faz \\\| isto \|$/)
    assert.equal(tabela(['A'], [['x<T> `y<T>`']]), '| A |\n| --- |\n| x&lt;T> `y<T>` |')
  })

  it('modelo de dados: chave, valores aceitos, relação e nota de coluna que não existe', () => {
    const modelo: Modelo = {
      colunas: [
        { tabela: 'a', coluna: 'id', tipo: 'integer', obrigatoria: true, padrao: "nextval('a_id_seq'::regclass)" },
        { tabela: 'a', coluna: 'b_id', tipo: 'integer', obrigatoria: false, padrao: null },
        { tabela: 'a', coluna: 'status', tipo: 'text', obrigatoria: true, padrao: "'x'::text" },
      ],
      restricoes: [
        { tabela: 'a', tipo: 'p', colunas: ['id'], regra: 'PRIMARY KEY (id)', destino: null, aoApagar: ' ' },
        { tabela: 'a', tipo: 'f', colunas: ['b_id'], regra: '', destino: 'b', aoApagar: 'c' },
        { tabela: 'a', tipo: 'c', colunas: ['status'], regra: "CHECK (status = ANY (ARRAY['x'::text, 'y'::text]))", destino: null, aoApagar: ' ' },
      ],
      unicos: [],
    }
    const texto = modeloDeDados(modelo, { 'a.b_id': 'vazia = nenhum' })
    for (const linha of ['b ||--o{ a : b_id', '| `id` | integer | sim | chave |', '| `b_id` | integer | não | → `b` (some junto); vazia = nenhum |', "| `status` | text | sim | `x`, `y`; padrão `'x'` |"])
      assert.ok(texto.includes(linha), `faltou: ${linha}\n${texto}`)
    assert.throws(() => modeloDeDados(modelo, { 'a.sumiu': 'x' }), ErroDeFonte)
  })
})
