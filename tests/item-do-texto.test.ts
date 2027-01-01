// Item dito para a Alexa → item do app (docs/produto-v1.md, "Lista da Alexa").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { itemParaTexto } from '../shared/utils/itemDoTexto.ts'

const achar = (texto: string, ...itens: (string | [string, ...string[]])[]) =>
  itemParaTexto(texto, itens.map((i) => (typeof i === 'string' ? { nome: i } : { nome: i[0], aliases: i.slice(1) })))?.nome ?? null

describe('itemParaTexto', () => {
  it('nome igual vence plural; sem ele, vale o alias', () => {
    assert.equal(achar('tomates', 'Tomate', 'Tomates'), 'Tomates')
    assert.equal(achar('MANDIOCA', 'Tomate', ['Aipim', 'Macaxeira', 'Mandioca']), 'Aipim')
  })
  it('plural de cada palavra; em palavra de até 3 letras o "s" fica', () => {
    assert.equal(achar('ovos caipiras', 'Leite', 'Ovo caipira'), 'Ovo caipira')
    assert.equal(achar('gás', 'Gá'), null)
    assert.equal(achar('uvas', 'Uva'), 'Uva')
  })
  it('entre parecidos, o mais parecido, em qualquer ordem', () => {
    for (const itens of [['Mussarella', 'Mussarelas'], ['Mussarelas', 'Mussarella']]) assert.equal(achar('mussarela', ...itens), 'Mussarelas')
  })
  it('abaixo de 85% de semelhança, ou sem texto, é item novo', () => {
    assert.equal(achar('detergemte', 'Detergente'), 'Detergente')
    assert.equal(achar('bola', 'Bolo'), null)
    assert.equal(achar(' ', 'Leite'), null)
  })
})
