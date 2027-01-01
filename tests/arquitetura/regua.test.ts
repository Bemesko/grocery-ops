// A régua não afrouxa: nota de mutação, lei do banco e regra que já estavam na última release continuam valendo.
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { tagDaRelease } from '../release/versoes.ts'
import { chavesDe, conferir, fonte, ler, percorrer, quebra, type Violacao } from './regras.ts'

/** O que cobra o código: a nota mínima de cada arquivo, as leis do banco e as regras de arquitetura. */
interface Regua {
  notas: Record<string, number>
  leis: string[]
  regras: string[]
}

const NOTAS = 'tests/mutacao/notas.json'
const LEIS = 'tests/apoio/invariantes.ts'
const REGRAS = 'tests/arquitetura/regras.ts'

/** Chaves de um objeto exportado, lidas do texto: o módulo da release importa pacotes que aqui não resolvem. */
function chaves(caminho: string, texto: string, nome: string): string[] {
  let achadas: string[] | null = null
  percorrer(fonte(caminho, texto).ast, (no) => {
    if (no.type === 'VariableDeclarator' && no.id.name === nome) achadas = chavesDe(no.init.type === 'TSAsExpression' ? no.init.expression : no.init)
  })
  if (!achadas) throw new Error(`${caminho}: não achei ${nome}`)
  return achadas
}

const reguaDe = (lerArquivo: (caminho: string) => string): Regua => ({
  notas: JSON.parse(lerArquivo(NOTAS)),
  leis: chaves(LEIS, lerArquivo(LEIS), 'LEIS'),
  regras: chaves(REGRAS, lerArquivo(REGRAS), 'REGRAS'),
})

/**
 * O que ficou mais frouxo de uma régua para a outra.
 *
 * Lei ou regra renomeada conta como apagada, e nota que some conta como baixada, mesmo se o arquivo foi dividido:
 * daqui não dá para distinguir isso de trocar uma cobrança forte por uma fraca. A mudança legítima passa com uma
 * exceção aprovada, que deixa de casar na release seguinte e então tem de sair.
 */
function afrouxou(antes: Regua, agora: Regua): Violacao[] {
  return [
    ...Object.entries(antes.notas)
      .filter(([arquivo, nota]) => (agora.notas[arquivo] ?? 0) < nota)
      .map(([arquivo, nota]) => ({ assunto: `nota: ${arquivo}`, problema: `era ${nota} e agora é ${agora.notas[arquivo] ?? 'nenhuma'}` })),
    ...antes.leis.filter((l) => !agora.leis.includes(l)).map((l) => ({ assunto: `lei: ${l}`, problema: 'sumiu' })),
    ...antes.regras.filter((r) => !agora.regras.includes(r)).map((r) => ({ assunto: `regra: ${r}`, problema: 'sumiu' })),
  ]
}

describe('régua', () => {
  it('não afrouxou desde a última release', () => {
    const pasta = new URL(`../../.cache/release/${tagDaRelease()}/`, import.meta.url)
    const antes = reguaDe((caminho) => readFileSync(new URL(caminho, pasta), 'utf8'))
    conferir('regua-nao-afrouxa', antes.leis, afrouxou(antes, reguaDe(ler)))
  })

  it('caso ruim: nota mais baixa, nota, lei e regra apagadas; subir e acrescentar pode', () => {
    const antes = { notas: { a: 90, b: 80, c: 80 }, leis: ['x', 'y'], regras: ['r', 's'] }
    quebra(afrouxou(antes, { notas: { a: 89, c: 95, d: 80 }, leis: ['x', 'z'], regras: ['s', 't'] }), 'nota: a', 'nota: b', 'lei: y', 'regra: r')
  })
})
