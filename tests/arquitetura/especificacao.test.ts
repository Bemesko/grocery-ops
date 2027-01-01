// A especificação (docs/produto-v1.md) e o código dizem a mesma coisa. Ela é a fonte: o teste confere os
// números, e não os gera, para um erro no código não virar especificação.
import { describe, it } from 'node:test'
import { migracoes } from '../../server/db/migracoes.ts'
import { conferir, fonte, fontes, ler, nomeDe, percorrer, quebra, textoLiteral, type Fonte, type No, type Violacao } from './regras.ts'

const ESPECIFICACAO = 'docs/produto-v1.md'

/** Valor de uma expressão de literais (`10 * 60_000`, `['a', 'b'] as const`); undefined = não dá para saber. */
function avaliar(no: No): unknown {
  if (no?.type === 'TSAsExpression') return avaliar(no.expression)
  if (no?.type === 'NumericLiteral') return no.value
  if (no?.type === 'ArrayExpression') return no.elements.map(avaliar)
  if (no?.type === 'BinaryExpression' && no.operator === '*') return (avaliar(no.left) as number) * (avaliar(no.right) as number)
  return textoLiteral(no) ?? undefined
}

function constante(f: Fonte, nome: string): unknown {
  let valor: unknown
  percorrer(f.ast, (no) => {
    if (no.type === 'VariableDeclarator' && no.id.name === nome) valor = avaliar(no.init)
  })
  return valor
}

/** Número da especificação: a frase em que ele está, e onde o código o guarda. */
interface Numero {
  frase: RegExp
  arquivo: string
  nome: string
  /** Da unidade da frase para a do código (ex.: segundos → ms). */
  vezes?: number
}

const NUMEROS: Numero[] = [
  { frase: /compras finalizadas em pelo menos (\d+) dias distintos/, arquivo: 'shared/utils/recompra.ts', nome: 'MIN_COMPRAS' },
  { frase: /o item chega a (\d+)% da duração/, arquivo: 'shared/utils/recompra.ts', nome: 'LIMIAR', vezes: 0.01 },
  { frase: /passadas (\d+) durações sem comprar/, arquivo: 'shared/utils/recompra.ts', nome: 'EXPIRA_EM_DURACOES' },
  { frase: /Mostra no máximo (\d+), os mais atrasados/, arquivo: 'shared/utils/recompra.ts', nome: 'MAX_SUGESTOES' },
  { frase: /refaz a busca a cada (\d+) s enquanto/, arquivo: 'app/composables/useApp.ts', nome: 'ATUALIZAR_A_CADA_MS', vezes: 1000 },
  { frase: /finalizadas dos últimos (\d+) dias sem nota/, arquivo: 'server/api/nfce/compartilhada.post.ts', nome: 'DIAS_SEM_NOTA' },
  { frase: /top (\d+) itens que mais pesaram/, arquivo: 'server/utils/compras.ts', nome: 'ITENS_NO_RESUMO' },
  { frase: /itens que mais pesaram: top (\d+) por valor/, arquivo: 'server/api/gastos/index.get.ts', nome: 'ITENS_EM_GASTOS' },
  { frase: /o maior mês entre os últimos (\d+) completos/, arquivo: 'shared/utils/reserva.ts', nome: 'MESES_RECENTES' },
]

function numerosDiferentes(texto: string, numeros: Numero[], fs: Fonte[]): Violacao[] {
  return numeros.flatMap(({ frase, arquivo, nome, vezes = 1 }) => {
    const assunto = `${arquivo}: ${nome}`
    const escrito = frase.exec(texto)?.[1]
    if (!escrito) return [{ assunto, problema: `não achei ${frase} na especificação: a frase mudou? Ajuste NUMEROS junto` }]
    const f = fs.find((x) => x.caminho === arquivo)
    const valor = f && constante(f, nome)
    const esperado = Number(escrito) * vezes
    return typeof valor === 'number' && Math.abs(valor - esperado) < 1e-9 ? [] : [{ assunto, problema: `a especificação diz ${esperado}, e o código, ${valor}` }]
  })
}

const iguais = (assunto: string, especificacao: unknown, codigo: unknown): Violacao[] =>
  JSON.stringify(especificacao) === JSON.stringify(codigo) && especificacao !== undefined
    ? []
    : [{ assunto, problema: `a especificação diz ${JSON.stringify(especificacao)}, e o código, ${JSON.stringify(codigo)}` }]

/** Colunas da tabela do CSV: todas e as obrigatórias. */
function colunasDoCsv(texto: string) {
  const secao = texto.split(/^## Importação de histórico \(CSV\)$/m)[1]?.split(/^## /m)[0] ?? ''
  const linhas = [...secao.matchAll(/^\| `(\w+)` \| (sim|não) \|/gm)]
  return { todas: linhas.map((l) => l[1]!), obrigatorias: linhas.filter((l) => l[2] === 'sim').map((l) => l[1]!) }
}

/** Colunas que o importador lê: `v('coluna')`. */
function colunasLidas(f: Fonte): string[] {
  const nomes = new Set<string>()
  percorrer(f.ast, (no) => {
    if (no.type === 'CallExpression' && nomeDe(no.callee) === 'v') nomes.add(textoLiteral(no.arguments[0]) ?? '?')
  })
  return [...nomes]
}

const titulosDe = (texto: string) => [...texto.matchAll(/^#+ (.+)$/gm)].map((m) => m[1]!)

/** Seções citadas num comentário: `docs/produto-v1.md, "A" e "B"` ou `docs/produto-v1.md ("A")`, também em duas linhas. */
function citacoesSemSecao(fs: { caminho: string; texto: string }[], titulos: string[]): { citadas: string[]; violacoes: Violacao[] } {
  const achadas = fs.flatMap((f) =>
    [...f.texto.replace(/\n\s*(?:\/\/|\*|#)\s*/g, ' ').matchAll(/produto-v1\.md(?:,| \()\s*("[^"]+"(?:(?:,| e) "[^"]+")*)/g)].flatMap((m) =>
      [...m[1]!.matchAll(/"([^"]+)"/g)].map((s) => ({ caminho: f.caminho, secao: s[1]! })),
    ),
  )
  return {
    citadas: achadas.map((a) => a.secao),
    violacoes: achadas.filter((a) => !titulos.includes(a.secao)).map((a) => ({ assunto: `${a.caminho}: ${a.secao}`, problema: 'a especificação não tem essa seção' })),
  }
}

describe('especificação e código', () => {
  it('os números são os mesmos', () => {
    const texto = ler(ESPECIFICACAO)
    const fs = [...new Set(NUMEROS.map((n) => n.arquivo))].map((c) => fonte(c, ler(c)))
    const csv = colunasDoCsv(texto)
    const importador = fonte('server/utils/importacao.ts', ler('server/utils/importacao.ts'))
    const alexa = fonte('server/plugins/alexa.ts', ler('server/plugins/alexa.ts'))
    const datas = fonte('shared/utils/datas.ts', ler('shared/utils/datas.ts'))
    const dias = constante(datas, 'NOMES_DIAS') as string[]
    const seed = /insert into categoria \(nome, ordem\) values([^;]+);/.exec(migracoes.map((m) => m.sql).join('\n'))?.[1] ?? ''
    conferir('numeros-da-especificacao', csv.todas, [
      ...numerosDiferentes(texto, NUMEROS, fs),
      ...iguais('server/plugins/alexa.ts: PERIODO_MS', /A cada minuto \(e quando o app abre\)/.test(texto) ? 60_000 : undefined, constante(alexa, 'PERIODO_MS')),
      ...iguais('dia preferido', /Dia preferencial\*\* `P` \(configurável, padrão (\S+)\)/.exec(texto)?.[1], dias[constante(datas, 'DIA_PREFERIDO_PADRAO') as number]),
      ...iguais(
        'categorias iniciais',
        /Seed inicial, na ordem dos corredores: ([^.]+)\./.exec(texto)?.[1]?.split(', '),
        [...seed.matchAll(/\('([^']+)', \d+\)/g)].map((m) => m[1]),
      ),
      ...iguais('colunas obrigatórias do CSV', csv.obrigatorias, constante(importador, 'OBRIGATORIAS')),
      ...iguais('colunas do CSV', [...csv.todas].sort(), colunasLidas(importador).sort()),
      ...iguais('docs/importacao-modelo.csv', csv.todas.toSorted(), ler('docs/importacao-modelo.csv').split('\n')[0]!.split(',').toSorted()),
    ])
  })

  it('caso ruim: número trocado, frase que sumiu e lista em outra ordem', () => {
    const f = fonte('a.ts', 'const A = 4\nconst B = 5 * 1_000\nconst C = 1')
    const numeros = [
      { frase: /até (\d+) dias/, arquivo: 'a.ts', nome: 'A' },
      { frase: /a cada (\d+) s/, arquivo: 'a.ts', nome: 'B', vezes: 1000 },
      { frase: /no máximo (\d+)/, arquivo: 'a.ts', nome: 'C' },
    ]
    quebra(numerosDiferentes('até 3 dias, a cada 5 s', numeros, [f]), 'a.ts: A', 'a.ts: C')
    quebra(iguais('lista', ['a', 'b'], ['b', 'a']), 'lista')
    quebra(iguais('lista', undefined, undefined), 'lista')
  })

  it('toda seção citada existe', () => {
    const citam = [...fontes('app', 'server', 'shared', 'tests', 'otel')].filter((f) => f.caminho !== 'tests/arquitetura/especificacao.test.ts')
    const { citadas, violacoes } = citacoesSemSecao(citam, titulosDe(ler(ESPECIFICACAO)))
    conferir('citacoes-da-especificacao', citadas, violacoes)
  })

  it('caso ruim: seção que não existe, a segunda de duas e uma quebrada em duas linhas', () => {
    const arquivo = { caminho: 'a.ts', texto: '// docs/produto-v1.md, "Valores" e "Budget"\n// (docs/produto-v1.md, "Lista\n// da Siri").\n// docs/produto-v1.md ("Outra")' }
    quebra(citacoesSemSecao([arquivo], ['Valores']).violacoes, 'a.ts: Budget', 'a.ts: Lista da Siri', 'a.ts: Outra')
  })
})
