// Propriedades das estimativas e da comparação de mercados (docs/produto-v1.md, "Estimativas" e
// "↑↓ do preço").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as fc from 'fast-check'
import { compararMercados } from '../../shared/utils/comparacao.ts'
import type { Embalagem } from '../../shared/utils/embalagem.ts'
import { estimarNoMercado, estimarPorMercado, referenciasDoItem, variacaoDePreco } from '../../shared/utils/estimativas.ts'
import { embalagem, mercadoId, MERCADOS, precos, quantidade, unidade } from '../apoio/geradores-compras.ts'
import { centavos, execucoes } from '../apoio/geradores.ts'

const NOMES = new Map(MERCADOS.map((m) => [m.id, m.nome]))
const habitual = fc.option(embalagem, { nil: null })
/** Itens com estimativa em parte dos mercados. */
const estimados = fc.array(
  fc.dictionary(mercadoId.map(String), centavos(20_000), { maxKeys: 3 }).map((estimativas) => ({ estimativas })),
  { maxLength: 8 },
)
const emGramas = (e: Embalagem | null): Embalagem | null =>
  e?.unidade === 'kg' ? { qtd: Math.round(e.qtd * 1000), unidade: 'g' } : e?.unidade === 'l' ? { qtd: Math.round(e.qtd * 1000), unidade: 'ml' } : e

describe('estimativas', () => {
  it('só há estimativa nos mercados com referência, e em todos eles', async () => {
    await fc.assert(
      fc.property(precos, unidade, quantidade, habitual, (p, u, qtd, h) => {
        const { estimativas, porConteudo } = estimarPorMercado(referenciasDoItem(p, u), qtd, h)
        assert.deepEqual(Object.keys(estimativas).sort(), Object.keys(p).filter((m) => p[m]![u]).sort())
        for (const m of porConteudo) assert.ok(p[m]![u])
      }),
      execucoes(300),
    )
  })

  it('#134: os preços por kg não mudam nada numa conta por unidade, nem o contrário', async () => {
    await fc.assert(
      fc.property(precos, unidade, mercadoId, quantidade, habitual, (p, u, m, qtd, h) => {
        const so = Object.fromEntries(Object.entries(p).map(([k, x]) => [k, { [u]: x[u] }]))
        const contas = (x: typeof p) => {
          const refs = referenciasDoItem(x, u)
          return [estimarPorMercado(refs, qtd, h), estimarNoMercado(refs, m, qtd, h), variacaoDePreco(refs, NOMES, m, 500, h)]
        }
        assert.deepEqual(contas(p), contas(so))
      }),
      execucoes(300),
    )
  })

  it('escrever a embalagem em g ou em kg não muda a estimativa', async () => {
    await fc.assert(
      fc.property(precos, quantidade, embalagem, (p, qtd, h) => {
        const outros = Object.fromEntries(Object.entries(p).map(([m, r]) => [m, r.un ? { un: { ...r.un, embalagem: emGramas(r.un.embalagem) } } : {}]))
        assert.deepEqual(estimarPorMercado(referenciasDoItem(outros, 'un'), qtd, emGramas(h)), estimarPorMercado(referenciasDoItem(p, 'un'), qtd, h))
      }),
      execucoes(300),
    )
  })

  it('no mercado com referência, "Faltam" usa o mesmo número do Preparar ida', async () => {
    await fc.assert(
      fc.property(precos, unidade, mercadoId, quantidade, embalagem, (p, u, m, qtd, h) => {
        const refs = referenciasDoItem(p, u)
        const r = estimarNoMercado(refs, m, qtd, h)
        if (p[m]?.[u]) assert.deepEqual(r, { estimativa: estimarPorMercado(refs, qtd, h).estimativas[m], estimativaOutroMercado: false })
        else assert.deepEqual([r.estimativa === null, r.estimativaOutroMercado], [refs.length === 0, refs.length > 0])
      }),
      execucoes(300),
    )
  })

  it('pagar o mesmo de novo não é variação nem reduflação', async () => {
    await fc.assert(
      fc.property(precos, unidade, mercadoId, (p, u, m) => {
        const r = p[m]?.[u]
        if (!r) return
        const v = variacaoDePreco(referenciasDoItem(p, u), NOMES, m, r.preco, r.embalagem, r.variante)!
        assert.deepEqual([v.percentual, v.outroMercado, v.reduflacao], [0, null, null])
      }),
      execucoes(300),
    )
  })
})

describe('comparação de mercados', () => {
  it('a ordem dos itens e dos mercados não muda o resultado', async () => {
    await fc.assert(
      fc.property(estimados, (itens) => {
        const a = compararMercados(itens, MERCADOS)
        const b = compararMercados([...itens].reverse(), [...MERCADOS].reverse())
        const pares = (c: typeof a) => c && [...c.pares].sort((x, y) => x.mercado.id - y.mercado.id)
        assert.deepEqual([b?.maisBarato, pares(b)], [a?.maisBarato, pares(a)])
      }),
      execucoes(500),
    )
  })

  it('cada par soma só os itens que os dois mercados têm', async () => {
    let pares = 0
    await fc.assert(
      fc.property(estimados, (itens) => {
        const c = compararMercados(itens, MERCADOS)
        for (const p of c?.pares ?? []) {
          pares++
          const comuns = itens.filter((i) => i.estimativas[p.mercado.id] !== undefined && i.estimativas[c!.maisBarato.id] !== undefined)
          const total = (id: number) => comuns.reduce((t, i) => t + i.estimativas[id]!, 0)
          assert.deepEqual([p.itens, p.total, p.totalMaisBarato], [comuns.length, total(p.mercado.id), total(c!.maisBarato.id)])
        }
      }),
      execucoes(500),
    )
    assert.ok(pares > 0)
  })

  it('um mercado mais barato em todos os itens é o mais barato', async () => {
    await fc.assert(
      fc.property(fc.array(fc.tuple(centavos(10_000), centavos(10_000)), { minLength: 1, maxLength: 8 }), (itens) => {
        const c = compararMercados(itens.map(([preco, mais]) => ({ estimativas: { 7: preco + mais, 8: preco, 9: preco + mais } })), MERCADOS)
        assert.equal(c!.maisBarato.id, 8)
      }),
      execucoes(200),
    )
  })
})
