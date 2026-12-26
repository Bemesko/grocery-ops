// A própria régua: exceções com motivo, sem sobras, e regra que não confere nada falha.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { excecoes } from './excecoes.ts'
import { aplicarExcecoes, conferir, fonte, quebra, REGRAS } from './regras.ts'

describe('exceções', () => {
  it('cada uma é de uma regra que existe, com assunto único e motivo', () => {
    for (const [regra, lista] of Object.entries(excecoes)) {
      assert.ok(regra in REGRAS, `${regra}: regra desconhecida`)
      assert.equal(new Set(lista.map((e) => e.assunto)).size, lista.length, `${regra}: assunto repetido`)
      assert.ok(lista.every((e) => e.assunto.trim() && e.motivo.trim()), `${regra}: falta assunto ou motivo`)
    }
  })

  it('só cobre o próprio assunto', () => {
    quebra(aplicarExcecoes([{ assunto: 'a', problema: 'x' }, { assunto: 'b', problema: 'x' }], [{ assunto: 'a', motivo: 'm' }]), 'b')
  })

  it('a que não casa com nada falha', () => {
    quebra(aplicarExcecoes([], [{ assunto: 'sumiu', motivo: 'm' }]), 'sumiu')
  })
})

describe('conferir', () => {
  it('nada para conferir é falha', () => {
    assert.throws(() => conferir('camadas', [], []), /nada para conferir/)
  })

  it('a mensagem diz o problema, o conserto e que a exceção não é o atalho', () => {
    assert.throws(() => conferir('camadas', [1], [{ assunto: 'x.ts', problema: 'ruim' }]), (e: Error) => {
      assert.match(e.message, /x\.ts: ruim/)
      assert.ok(e.message.includes(REGRAS.camadas))
      assert.match(e.message, /aprovação explícita/)
      return true
    })
  })

  it('arquivo com erro de sintaxe falha com o caminho', () => {
    assert.throws(() => fonte('shared/x.ts', 'interface A {}\n}'), /shared\/x\.ts/)
  })
})
