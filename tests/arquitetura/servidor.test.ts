// Regras sobre o banco e os logs do servidor.
import { describe, it } from 'node:test'
import { migracoes } from '../../server/db/migracoes.ts'
import { TABELAS } from '../apoio/ambiente.ts'
import { chavesDe, conferir, fonte, fontes, nomeDe, percorrer, quebra, type Fonte, type Violacao } from './regras.ts'

type Migracao = { id: string; sql: string }

/** O Makefile (`release-anterior`) deixa aqui o código da última release. */
async function migracoesPublicadas(): Promise<Migracao[]> {
  try {
    return (await import('../../.cache/release/server/db/migracoes.ts' as string)).migracoes
  } catch (e) {
    throw new Error('Sem o código da última release em .cache/release: rode `git fetch --tags && make release-anterior`.', { cause: e })
  }
}

function migracoesMudadas(publicadas: Migracao[], atuais: Migracao[]): Violacao[] {
  const mudadas = publicadas.flatMap((p, i) => {
    const agora = atuais[i]
    if (agora?.id !== p.id) return [{ assunto: p.id, problema: `saiu do lugar ${i + 1}, onde agora está ${agora?.id ?? 'nada'}` }]
    return agora.sql === p.sql ? [] : [{ assunto: p.id, problema: 'o SQL mudou depois de publicado' }]
  })
  const repetidas = atuais.filter((m, i) => atuais.findIndex((x) => x.id === m.id) !== i)
  return [...mudadas, ...repetidas.map((m) => ({ assunto: m.id, problema: 'id repetido: a segunda nunca roda' }))]
}

function tabelasEsquecidas(ms: Migracao[], limpas: string[]): Violacao[] {
  const existem = new Set<string>()
  for (const { sql } of ms) {
    for (const [, acao, nome] of sql.matchAll(/\b(create|drop)\s+table\s+(?:if\s+(?:not\s+)?exists\s+)?(\w+)/gi)) {
      if (acao!.toLowerCase() === 'create') existem.add(nome!)
      else existem.delete(nome!)
    }
  }
  return [
    ...[...existem].filter((t) => !limpas.includes(t)).map((t) => ({ assunto: t, problema: 'os testes não a limpam' })),
    ...limpas.filter((t) => !existem.has(t)).map((t) => ({ assunto: t, problema: 'está em TABELAS e não existe' })),
  ]
}

const totaisSomados = (fs: Fonte[]): Violacao[] =>
  fs
    .filter((f) => /\bsum\s*\(\s*(\w+\.)?total_centavos\b/i.test(f.texto))
    .map((f) => ({ assunto: f.caminho, problema: 'soma os itens e ignora o total da nota' }))

/** Tudo o que pode aparecer num log. Chave nova: só se o valor nunca for dado pessoal. */
const CHAVES_DE_LOG = [
  'compra_id', 'status', 'origem', 'itens', 'linhas', 'removidos', 'total_centavos', 'resultado', 'operacao', 'tipo', 'erro',
  'falhas_seguidas', 'importados', 'migracao', 'path', 'method',
]

function logsForaDoPadrao(fs: Fonte[]): Violacao[] {
  const violacoes: Violacao[] = []
  for (const f of fs) {
    percorrer(f.ast, (no) => {
      if (no.type !== 'CallExpression') return
      const nome = nomeDe(no.callee)
      if (nome.startsWith('console.')) violacoes.push({ assunto: `${f.caminho}: ${nome}`, problema: 'log fora do formato JSON' })
      if (nome !== 'log' || no.arguments.length < 3) return
      const chaves = chavesDe(no.arguments[2])
      if (!chaves) violacoes.push({ assunto: `${f.caminho}: log(...)`, problema: 'os atributos têm de ser um objeto escrito ali, sem spread' })
      for (const c of chaves ?? []) {
        if (!CHAVES_DE_LOG.includes(c)) violacoes.push({ assunto: `${f.caminho}: ${c}`, problema: 'chave fora de CHAVES_DE_LOG' })
      }
    })
  }
  return violacoes
}

function sqlMontado(fs: Fonte[]): Violacao[] {
  const violacoes: Violacao[] = []
  for (const f of fs) {
    percorrer(f.ast, (no) => {
      if (no.type === 'MemberExpression' && !no.computed && no.property.name === 'unsafe') {
        violacoes.push({ assunto: f.caminho, problema: '`unsafe` manda texto direto para o banco' })
      }
    })
  }
  return violacoes
}

describe('banco', () => {
  it('migração publicada não muda, não sai do lugar e não ganha outra antes dela', async () => {
    const publicadas = await migracoesPublicadas()
    conferir('migracoes-publicadas', publicadas, migracoesMudadas(publicadas, migracoes))
  })

  it('caso ruim: editada, trocada de lugar, inserida no meio e repetida', () => {
    const [a, b, c] = ['a', 'b', 'c'].map((id) => ({ id, sql: `select '${id}'` })) as [Migracao, Migracao, Migracao]
    quebra(migracoesMudadas([a, b], [a, { ...b, sql: 'outra' }]), 'b')
    quebra(migracoesMudadas([a, b], [b, a]), 'a', 'b')
    quebra(migracoesMudadas([a, b], [a, c, b]), 'b')
    quebra(migracoesMudadas([a, b], [a]), 'b')
    quebra(migracoesMudadas([a], [a, b, b]), 'b')
    quebra(migracoesMudadas([a, b], [a, b, c]))
  })

  it('os testes limpam toda tabela', () => {
    conferir('tabelas-limpas', migracoes, tabelasEsquecidas(migracoes, TABELAS))
  })

  it('caso ruim: tabela nova esquecida e tabela apagada que ficou na lista', () => {
    const ms = [{ id: '1', sql: 'create table nova (); create table velha ();' }, { id: '2', sql: 'drop table velha;' }]
    quebra(tabelasEsquecidas(ms, ['velha']), 'nova', 'velha')
  })

  it('o total de uma compra só sai da view compra_total', () => {
    const fs = fontes('server/api', 'server/utils', 'server/plugins')
    conferir('total-oficial', fs, totaisSomados(fs))
  })

  it('caso ruim: soma dos itens no SQL', () => {
    quebra(
      totaisSomados([
        fonte('server/api/a.get.ts', 'sql`select sum(ci.total_centavos) from compra_item ci`'),
        fonte('server/api/b.get.ts', 'sql`select sum(ct.total) from compra_total ct`'),
      ]),
      'server/api/a.get.ts',
    )
  })

  it('SQL sem parâmetros só nas migrações', () => {
    const fs = fontes('server').filter((f) => f.caminho !== 'server/utils/db.ts')
    conferir('sql-parametrizado', fs, sqlMontado(fs))
  })

  it('caso ruim: unsafe', () => {
    quebra(sqlMontado([fonte('server/api/a.ts', 'sql.unsafe(`select ${x}`)')]), 'server/api/a.ts')
  })
})

describe('logs', () => {
  it('só por log(), com chaves conhecidas', () => {
    const fs = fontes('server').filter((f) => f.caminho !== 'server/utils/telemetria.ts')
    conferir('logs-sem-dados-pessoais', fs, logsForaDoPadrao(fs))
  })

  it('caso ruim: console, chave desconhecida, spread e variável', () => {
    const p = 'server/a.ts'
    quebra(
      logsForaDoPadrao([fonte(p, `console.log(1); log('info', 'x', { url, status: 1 })`)]),
      `${p}: console.log`,
      `${p}: url`,
    )
    quebra(logsForaDoPadrao([fonte(p, `log('info', 'x', { ...nota })`)]), `${p}: log(...)`)
    quebra(logsForaDoPadrao([fonte(p, `log('info', 'x', nota)`)]), `${p}: log(...)`)
  })
})
