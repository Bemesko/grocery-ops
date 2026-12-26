// O que o teste de mutação escolhe rodar e quando reprova. O Stryker em si roda em `make mutacao`.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { alvosDe, ehRegra, NOTA_DE_ARQUIVO_NOVO, notasDe, reprovados, sobras, type Relatorio } from './regras.ts'

const TODAS = ['shared/utils/texto.ts', 'shared/utils/busca.ts', 'server/utils/csv.ts']
const ler = (c: string) =>
  c === 'tests/busca.test.ts' ? "import { buscarItens } from '../shared/utils/busca.ts'\nimport { x } from '../server/utils/db.ts'" : null
const mutante = (status: string) => ({ status, mutatorName: 'X', replacement: '', location: { start: { line: 3 } } })
const relatorio = (...status: string[]): Relatorio => ({ files: { 'shared/utils/texto.ts': { mutants: status.map(mutante) } } })

describe('alvos do teste de mutação', () => {
  it('a regra que mudou, e a do teste que mudou', () => {
    assert.deepEqual(alvosDe(['shared/utils/texto.ts', 'README.md'], TODAS, ler), ['shared/utils/texto.ts'])
    assert.deepEqual(alvosDe(['tests/busca.test.ts'], TODAS, ler), ['shared/utils/busca.ts'])
    assert.deepEqual(alvosDe(['app/pages/index.vue', 'server/utils/db.ts'], TODAS, ler), [])
  })
  it('tudo, quando muda algo que serve a todos os testes ou some um teste', () => {
    for (const m of ['tests/apoio/geradores.ts', 'tests/mutacao/notas.json', 'package-lock.json', 'tests/propriedades/apagado.test.ts']) {
      assert.deepEqual(alvosDe([m], TODAS, ler), TODAS, m)
    }
  })
  it('só regras puras são estragadas', () => {
    assert.deepEqual(['shared/utils/x.ts', 'server/utils/csv.ts', 'server/utils/db.ts', 'shared/types/api.ts'].filter(ehRegra), ['shared/utils/x.ts', 'server/utils/csv.ts'])
  })
})

describe('nota do teste de mutação', () => {
  it('conta o vivo e o que nenhum teste alcança; ignora o que não roda', () => {
    const [r] = notasDe(relatorio('Killed', 'Timeout', 'Survived', 'NoCoverage', 'Ignored', 'RuntimeError'), {})
    assert.deepEqual([r!.nota, r!.minima, r!.vivos.length], [50, NOTA_DE_ARQUIVO_NOVO, 2])
  })
  it('reprova abaixo da mínima do arquivo, e só abaixo', () => {
    const r = notasDe(relatorio('Killed', 'Survived'), { 'shared/utils/texto.ts': 50 })
    assert.deepEqual(reprovados(r), [])
    assert.equal(reprovados(notasDe(relatorio('Killed', 'Survived'), { 'shared/utils/texto.ts': 50.1 })).length, 1)
  })
  it('acha nota de arquivo que não existe mais', () => {
    assert.deepEqual(sobras({ 'shared/utils/velho.ts': 90, 'shared/utils/texto.ts': 90 }, TODAS), ['shared/utils/velho.ts'])
  })
})
