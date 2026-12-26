// Propriedades da conferência da nota (docs/produto-v1.md, "Nota fiscal (NFC-e)").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as fc from 'fast-check'
import { casarNota, consolidarLinhas, descontosPelosAnotados, precoConferido } from '../../shared/utils/casamento.ts'
import { anotados, linhasDaNota } from '../apoio/geradores-compras.ts'
import { centavos, execucoes } from '../apoio/geradores.ts'

const soma = (v: Iterable<number>) => [...v].reduce((t, x) => t + x, 0)
const codigos = fc.dictionary(fc.integer({ min: 1, max: 12 }).map(String), fc.integer({ min: 1, max: 6 })).map((d) => new Map(Object.entries(d)))
const cheio = fc.option(centavos(20_000), { nil: null })

describe('casamento da nota', () => {
  it('cada linha aparece uma vez, com par ou sem par; cada anotado também', async () => {
    let comPar = 0
    await fc.assert(
      fc.property(linhasDaNota, anotados, codigos, (linhas, itens, cods) => {
        const c = casarNota(linhas, itens, cods)
        assert.deepEqual([...c.pares.map((p) => p.ordem), ...c.linhasSemPar].sort((a, b) => a - b), linhas.map((l) => l.ordem))
        const pegos = new Set(c.pares.map((p) => p.compraItemId))
        assert.deepEqual([...pegos, ...c.anotadosSemPar].sort((a, b) => a - b), itens.map((i) => i.id))
        comPar += c.pares.length
      }),
      execucoes(500),
    )
    assert.ok(comPar > 0, 'nenhum par foi formado')
  })

  it('duas linhas só dividem um anotado se forem o mesmo produto (#49)', async () => {
    let divididos = 0
    await fc.assert(
      fc.property(linhasDaNota, anotados, codigos, (linhas, itens, cods) => {
        const { pares } = casarNota(linhas, itens, cods)
        for (const id of new Set(pares.map((p) => p.compraItemId))) {
          const grupo = pares.filter((p) => p.compraItemId === id).map((p) => linhas.find((l) => l.ordem === p.ordem)!)
          if (grupo.length === 1) continue
          divididos++
          for (const l of grupo) {
            assert.ok(grupo.some((o) => o !== l && ((l.codigo && o.codigo === l.codigo) || o.descricao === l.descricao)))
          }
        }
      }),
      execucoes(500),
    )
    assert.ok(divididos > 0, 'nenhum produto apareceu em duas linhas')
  })

  it('código já confirmado neste mercado casa com o item dele', async () => {
    await fc.assert(
      fc.property(linhasDaNota, anotados, codigos, (linhas, itens, cods) => {
        const { pares } = casarNota(linhas, itens, cods)
        for (const l of linhas) {
          const item = itens.find((i) => l.codigo !== null && i.itemId === cods.get(l.codigo))
          if (item) assert.ok(pares.some((p) => p.compraItemId === item.id && p.nivel === 'certo'))
        }
      }),
      execucoes(500),
    )
  })
})

describe('descontos e preços da nota', () => {
  it('descontos das linhas mais o que sobrou dão o desconto da nota', async () => {
    await fc.assert(
      fc.property(linhasDaNota, anotados, fc.nat(20_000), (linhas, itens, desconto) => {
        const r = descontosPelosAnotados(linhas, (ordem) => itens[ordem - 1] ?? null, desconto)
        assert.equal(soma(r.descontos.values()) + r.semItem, desconto)
        for (const l of linhas) {
          const d = r.descontos.get(l.ordem)!
          assert.ok(d >= 0 && d <= l.total)
          if (l.desconto !== null) assert.equal(d, l.desconto)
          else if (!itens[l.ordem - 1]) assert.equal(d, 0)
        }
      }),
      execucoes(500),
    )
  })

  it('o total é exatamente o que a nota cobrou, em qualquer ordem das linhas', async () => {
    await fc.assert(
      fc.property(linhasDaNota, cheio, (linhas, anotado) => {
        const r = consolidarLinhas(linhas, anotado)
        assert.equal(r.total, soma(linhas.map((l) => l.total - (l.desconto ?? 0))))
        assert.deepEqual(consolidarLinhas([...linhas].reverse(), anotado), r)
        assert.ok(r.precoCheio === null || linhas.some((l) => (l.desconto ?? 0) > 0) || r.precoCheio > r.preco)
      }),
      execucoes(500),
    )
  })

  it('consolidar uma linha só é o mesmo que conferir a linha', async () => {
    await fc.assert(
      fc.property(linhasDaNota, cheio, ([linha], anotado) => {
        const { quantidade, ...r } = consolidarLinhas([linha!], anotado)
        assert.equal(quantidade, linha!.quantidade)
        assert.deepEqual(r, precoConferido(linha!, anotado))
      }),
      execucoes(500),
    )
  })
})
