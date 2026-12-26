// Propriedades da busca de itens e do texto vindo da Alexa (docs/produto-v1.md, "Lista (anotar)" e
// "Lista da Alexa").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as fc from 'fast-check'
import { buscarItens, possiveisDuplicados, similaridade } from '../../shared/utils/busca.ts'
import { itemParaTexto } from '../../shared/utils/itemDoTexto.ts'
import { normalizarNome } from '../../shared/utils/texto.ts'
import { itens, nomeDigitado } from '../apoio/geradores-compras.ts'
import { execucoes } from '../apoio/geradores.ts'

/** Uma lista e um item dela. */
const comAlvo = fc.tuple(itens, fc.nat(20)).map(([is, i]) => ({ itens: is, alvo: is[i % is.length]! }))
const semAcento = (n: string) => ` ${n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()}  `

describe('busca', () => {
  it('o nome exato vem primeiro, sem ligar para acento e maiúscula', async () => {
    await fc.assert(
      fc.property(comAlvo, ({ itens: is, alvo }) => assert.equal(buscarItens(is, semAcento(alvo.nome))[0]?.id, alvo.id)),
      execucoes(500),
    )
  })

  it('o começo do nome acha o item', async () => {
    await fc.assert(
      fc.property(comAlvo, fc.integer({ min: 1, max: 6 }), ({ itens: is, alvo }, letras) => {
        assert.ok(buscarItens(is, alvo.nome.slice(0, letras)).some((i) => i.id === alvo.id))
      }),
      execucoes(500),
    )
  })

  it('a semelhança é simétrica, de 0 a 1, e 1 só para textos iguais', async () => {
    await fc.assert(
      fc.property(nomeDigitado, nomeDigitado, (a, b) => {
        const s = similaridade(a, b)
        assert.equal(similaridade(b, a), s)
        assert.ok(s >= 0 && s <= 1)
        assert.equal(s === 1, a === b)
      }),
      execucoes(500),
    )
  })

  it('cada par de possíveis duplicados aparece uma vez só', async () => {
    await fc.assert(
      fc.property(itens, (is) => {
        const pares = possiveisDuplicados(is).map(({ a, b }) => [a.id, b.id].sort().join('-'))
        assert.equal(new Set(pares).size, pares.length)
        assert.ok(possiveisDuplicados(is).every(({ a, b }) => a.id !== b.id))
      }),
      execucoes(300),
    )
  })
})

describe('item dito em texto livre', () => {
  it('acha o item pelo nome e pelo plural, e nunca inventa um', async () => {
    await fc.assert(
      fc.property(comAlvo, nomeDigitado, ({ itens: is, alvo }, outro) => {
        assert.equal(itemParaTexto(semAcento(alvo.nome), is)?.id, alvo.id)
        const achado = itemParaTexto(`${alvo.nome}s`, is)
        assert.ok(achado !== null)
        const r = itemParaTexto(outro, is)
        if (r) assert.ok(is.includes(r))
        else assert.ok(is.every((i) => normalizarNome(i.nome) !== normalizarNome(outro)))
      }),
      execucoes(500),
    )
  })
})
