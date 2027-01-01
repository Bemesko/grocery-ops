// A documentação gerada (scripts/gerar-docs.ts) diz o que o código diz.
import assert from 'node:assert/strict'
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
