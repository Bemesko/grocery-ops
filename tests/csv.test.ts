// CSV da importação do histórico (docs/produto-v1.md): `;` do Excel em pt-BR ou `,`, com aspas.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lerCsv } from '../server/utils/csv.ts'

describe('lerCsv', () => {
  it('escolhe o separador pelo cabeçalho; no empate, a vírgula', () => {
    assert.deepEqual(lerCsv('data;item,x;preco\n1;2,5;3'), [['data', 'item,x', 'preco'], ['1', '2,5', '3']])
    assert.deepEqual(lerCsv('a,b\n1;5;6,2'), [['a', 'b'], ['1;5;6', '2']])
    assert.deepEqual(lerCsv('a;b,c'), [['a;b', 'c']])
  })
  it('aspas protegem separador, quebra de linha e aspas dobradas', () => {
    assert.deepEqual(lerCsv('a,b\n"x, ""y""\nz",2'), [['a', 'b'], ['x, "y"\nz', '2']])
    assert.deepEqual(lerCsv('"a"";b",c'), [['a";b', 'c']])
  })
  it('qualquer fim de linha, com ou sem um no fim, e o BOM do Excel', () => {
    for (const t of ['a,b\r\n1,2\r\n', 'a,b\r1,2', 'a,b\n1,2\n', '\uFEFFa,b\n1,2']) assert.deepEqual(lerCsv(t), [['a', 'b'], ['1', '2']])
  })
  it('linha em branco some; campo vazio fica, também no fim', () => {
    assert.deepEqual(lerCsv('a,b\n\n , \n1,\n,2\n3,'), [['a', 'b'], ['1', ''], ['', '2'], ['3', '']])
    assert.deepEqual(lerCsv(''), [])
  })
})
