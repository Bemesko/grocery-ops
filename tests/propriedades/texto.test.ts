// Propriedades de números, dinheiro e nomes (docs/produto-v1.md, "Valores" e "Estimativas").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as fc from 'fast-check'
import {
  dinheiroParaCampo, formatarDigitos, formatarDinheiro, limparNome, normalizarNome, parseDinheiro, quantidadeDoTexto, totalItem,
} from '../../shared/utils/texto.ts'
import { parseNumero } from '../../shared/utils/numero.ts'
import { nomeDigitado, preco, unidade } from '../apoio/geradores-compras.ts'
import { centavos, execucoes } from '../apoio/geradores.ts'

const milesimos = fc.integer({ min: 1, max: 50_000 })
const comVirgula = (mil: number) => String(mil / 1000).replace('.', ',')

describe('valores', () => {
  it('total do item é a conta exata em milésimos, com meio centavo para cima', async () => {
    // Quantidade tem 3 casas e preço é inteiro: a conta exata cabe em BigInt, sem ponto flutuante.
    let meios = 0
    await fc.assert(
      fc.property(milesimos, preco, (mil, p) => {
        const exato = BigInt(mil) * BigInt(p)
        if (exato % 1000n === 500n) meios++
        assert.equal(totalItem(mil / 1000, p), Number((exato + 500n) / 1000n))
      }),
      execucoes(2000),
    )
    assert.ok(meios > 0, 'nenhum caso de meio centavo foi gerado')
  })

  it('o dinheiro do campo e o da tela são lidos de volta iguais', async () => {
    await fc.assert(
      fc.property(fc.nat(99_999_999), (c) => {
        assert.equal(parseDinheiro(dinheiroParaCampo(c)), c)
        assert.equal(parseDinheiro(formatarDinheiro(c)), c)
      }),
      execucoes(500),
    )
  })

  it('digitar os centavos da direita para a esquerda dá o mesmo valor', async () => {
    await fc.assert(fc.property(centavos(99_999_999), (c) => assert.equal(parseDinheiro(formatarDigitos(String(c), 2)), c)), execucoes(500))
  })
})

describe('número escrito', () => {
  it('com ou sem ponto de milhar, é o mesmo número; com ponto no lugar da vírgula, é recusado', async () => {
    await fc.assert(
      fc.property(fc.nat(9_999_999), fc.integer({ min: 0, max: 99 }), (inteiro, dec) => {
        const casas = String(dec).padStart(2, '0')
        assert.equal(parseNumero(`${inteiro},${casas}`), Number(`${inteiro}.${casas}`))
        assert.equal(parseNumero(`${inteiro.toLocaleString('pt-BR')},${casas}`), Number(`${inteiro}.${casas}`))
        assert.equal(parseNumero(`${inteiro}.${casas}`), null)
      }),
      execucoes(300),
    )
  })
})

describe('quantidade anotada na lista', () => {
  it('número sem unidade vale na unidade do item', async () => {
    await fc.assert(fc.property(milesimos, unidade, (mil, u) => assert.equal(quantidadeDoTexto(comVirgula(mil), u), mil / 1000)), execucoes(300))
  })

  it('em item por kg, gramas e quilos dão o mesmo peso (#127)', async () => {
    await fc.assert(
      fc.property(milesimos, fc.constantFrom('', ' '), (mil, espaco) => {
        assert.equal(quantidadeDoTexto(`${mil}${espaco}g`, 'kg'), mil / 1000)
        assert.equal(quantidadeDoTexto(`${comVirgula(mil)}${espaco}kg`, 'kg'), mil / 1000)
      }),
      execucoes(300),
    )
  })

  it('unidade que não combina com a do item não vira quantidade (#127)', async () => {
    await fc.assert(
      fc.property(milesimos, fc.constantFrom('g', 'kg', 'ml', 'L', 'litros', 'quilos'), (mil, u) => {
        assert.equal(quantidadeDoTexto(`${comVirgula(mil)} ${u}`, 'un'), null)
      }),
      execucoes(200),
    )
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 99 }), fc.constantFrom('un', 'pacotes', 'ml', 'L', 'bandejas'), (n, u) => {
        assert.equal(quantidadeDoTexto(`${n} ${u}`, 'kg'), null)
      }),
      execucoes(200),
    )
  })
})

describe('nomes', () => {
  it('acento, maiúscula e espaço a mais não mudam a chave', async () => {
    await fc.assert(
      fc.property(nomeDigitado, (n) => {
        const chave = normalizarNome(n)
        assert.equal(normalizarNome(chave), chave)
        assert.equal(normalizarNome(`  ${n.toUpperCase().replaceAll(' ', '  ')} `), chave)
        assert.equal(normalizarNome(limparNome(n)), chave)
      }),
      execucoes(300),
    )
  })
})
