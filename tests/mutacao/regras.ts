// O que o teste de mutação roda num PR e a nota que cada arquivo precisa ter (`make mutacao`).
// O Stryker só tem nota mínima global, que deixaria um arquivo bem testado esconder outro.

/** Nota (0 a 100) de arquivo que ainda não está em notas.json. */
export const NOTA_DE_ARQUIVO_NOVO = 80

/** O que interessa do relatório do Stryker (mutation-testing-report-schema). */
export interface Relatorio {
  files: Record<string, { mutants: { status: string; mutatorName: string; replacement?: string; location: { start: { line: number } } }[] }>
}

export interface Resultado {
  arquivo: string
  nota: number
  minima: number
  /** Trechos estragados que nenhum teste percebeu. */
  vivos: string[]
}

/** Arquivos em que o teste de mutação mexe. */
export const ehRegra = (caminho: string) =>
  /^shared\/utils\/[^/]+\.ts$/.test(caminho) || ['server/utils/csv.ts', 'server/utils/paginaNfce.ts'].includes(caminho)
const ehTeste = (caminho: string) => /^tests\/(propriedades\/)?[^/]+\.test\.ts$/.test(caminho)
/** Mudou aqui, pode ter mudado o resultado de qualquer teste. */
const valeParaTodos = (caminho: string) => /^(tests\/(apoio|fixtures|mutacao)\/|package-lock\.json$)/.test(caminho)

/** Regras que um teste importa direto. */
const importadas = (texto: string) =>
  [...texto.matchAll(/from '(?:\.\.\/)+((?:shared|server)\/[^']+)'/g)].map((m) => m[1]!).filter(ehRegra)

/**
 * O que rodar para um conjunto de arquivos mudados: a regra que mudou e as regras do teste que mudou,
 * porque afrouxar um teste também baixa a nota. `ler` devolve o texto do arquivo, ou null se foi apagado.
 */
export function alvosDe(mudados: string[], todas: string[], ler: (caminho: string) => string | null): string[] {
  if (mudados.some(valeParaTodos)) return todas
  // De um teste apagado não dá para saber as regras.
  if (mudados.some((m) => ehTeste(m) && ler(m) === null)) return todas
  const alvos = new Set(mudados.flatMap((m) => (ehTeste(m) ? importadas(ler(m)!) : [m])))
  return todas.filter((t) => alvos.has(t))
}

const PEGOS = ['Killed', 'Timeout']
const VIVOS = ['Survived', 'NoCoverage']

/** Nota de cada arquivo do relatório: mutantes pegos ÷ mutantes válidos. */
export function notasDe(relatorio: Relatorio, minimas: Record<string, number>): Resultado[] {
  return Object.entries(relatorio.files).map(([arquivo, { mutants }]) => {
    const pegos = mutants.filter((m) => PEGOS.includes(m.status)).length
    const vivos = mutants.filter((m) => VIVOS.includes(m.status))
    const total = pegos + vivos.length
    return {
      arquivo,
      nota: total ? Math.floor((pegos / total) * 1000) / 10 : 100,
      minima: minimas[arquivo] ?? NOTA_DE_ARQUIVO_NOVO,
      vivos: vivos.map((m) => `${arquivo}:${m.location.start.line} ${m.mutatorName} → ${(m.replacement ?? '').replace(/\s+/g, ' ').slice(0, 80)}`),
    }
  })
}

export const reprovados = (resultados: Resultado[]) => resultados.filter((r) => r.nota < r.minima)
/** Entradas de notas.json sem arquivo: sobra de uma regra apagada ou renomeada. */
export const sobras = (minimas: Record<string, number>, todas: string[]) => Object.keys(minimas).filter((a) => !todas.includes(a))
