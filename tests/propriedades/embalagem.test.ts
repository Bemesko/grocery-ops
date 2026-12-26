// Propriedades do tamanho da embalagem (docs/produto-v1.md, "Embalagem e reduflação").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as fc from 'fast-check'
import {
  baseDe, conteudoBase, detectarReduflacao, formatarEmbalagem, lerEmbalagem, mesmoConteudo, precoBase, precoNaEmbalagem, type Embalagem,
} from '../../shared/utils/embalagem.ts'
import { embalagem } from '../apoio/geradores-compras.ts'
import { centavos, execucoes } from '../apoio/geradores.ts'

/** A mesma embalagem na outra unidade da base: 800 g = 0,8 kg. */
const equivalente = ({ qtd, unidade }: Embalagem): Embalagem => {
  if (unidade === 'g' || unidade === 'ml') return { qtd: qtd / 1000, unidade: unidade === 'g' ? 'kg' : 'l' }
  if (unidade === 'kg' || unidade === 'l') return { qtd: Math.round(qtd * 1000), unidade: unidade === 'kg' ? 'g' : 'ml' }
  return { qtd, unidade }
}

describe('embalagem', () => {
  it('ler o que a tela mostra dá a mesma embalagem', async () => {
    // "Na folha do mercado o campo vem preenchido": o texto mostrado é lido de volta ao salvar.
    await fc.assert(fc.property(embalagem, (e) => assert.deepEqual(lerEmbalagem(formatarEmbalagem(e)), e)), execucoes(500))
  })

  it('g e kg, ml e L: o mesmo conteúdo dá o mesmo preço por kg ou litro', async () => {
    await fc.assert(
      fc.property(embalagem, centavos(20_000), (e, preco) => {
        const outra = equivalente(e)
        assert.ok(mesmoConteudo(e, outra))
        assert.equal(baseDe(outra.unidade), baseDe(e.unidade))
        assert.equal(precoBase(preco, outra), precoBase(preco, e))
      }),
      execucoes(500),
    )
  })

  it('levar o preço para outra embalagem mantém o preço por conteúdo', async () => {
    // Contas inteiras: preço × conteúdo da outra ÷ conteúdo desta, a menos do arredondamento.
    await fc.assert(
      fc.property(embalagem, embalagem, centavos(20_000), (de, para, preco) => {
        const levado = precoNaEmbalagem(preco, de, para)
        if (baseDe(de.unidade) !== baseDe(para.unidade)) return assert.equal(levado, preco)
        assert.ok(Math.abs(levado * conteudoBase(de) - preco * conteudoBase(para)) <= conteudoBase(de) * 0.5 + 1e-6)
      }),
      execucoes(500),
    )
  })

  it('reduflação só quando a embalagem encolheu e o preço por conteúdo subiu 1% ou mais', async () => {
    let achadas = 0
    await fc.assert(
      fc.property(embalagem, embalagem, centavos(20_000), centavos(20_000), (de, para, antes, depois) => {
        const r = detectarReduflacao({ preco: antes, embalagem: de }, { preco: depois, embalagem: para })
        const comparaveis = baseDe(de.unidade) === baseDe(para.unidade)
        const [a, d] = [precoBase(antes, de), precoBase(depois, para)]
        // Um preço por conteúdo que arredonda para zero não tem porcentagem.
        assert.equal(r !== null, comparaveis && a > 0 && conteudoBase(para) < conteudoBase(de) && (d - a) / a >= 0.01)
        assert.ok(!r || Number.isFinite(r.percentual))
        if (r) achadas++
      }),
      execucoes(500),
    )
    assert.ok(achadas > 0, 'nenhum caso de reduflação foi gerado')
  })

  it('o preço que cai na mesma proporção do conteúdo não é reduflação', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 2, max: 20 }), fc.integer({ min: 100, max: 5000 }), fc.constantFrom('g' as const, 'ml' as const), (partes, porParte, unidade) => {
        const de = { preco: porParte * partes, embalagem: { qtd: 100 * partes, unidade } }
        const para = { preco: porParte, embalagem: { qtd: 100, unidade } }
        assert.equal(detectarReduflacao(de, para), null)
      }),
      execucoes(200),
    )
  })
})
