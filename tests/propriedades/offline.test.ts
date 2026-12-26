// Propriedades da projeção sem conexão (docs/produto-v1.md, "Sem conexão").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as fc from 'fast-check'
import { projetar, type Operacao, type Visao } from '../../shared/utils/offline.ts'
import { fotoEFila } from '../apoio/geradores-compras.ts'
import { execucoes } from '../apoio/geradores.ts'

/** A tela sem os ids: os provisórios (negativos) mudam quando o servidor responde. */
const semIds = (v: Visao) =>
  JSON.parse(JSON.stringify(v, (k, x) => (['id', 'itemId', 'listaItemId'].includes(k) && typeof x === 'number' ? undefined : x)))

describe('projeção da fila', () => {
  it('não muda a foto nem a fila, e projetar de novo dá o mesmo', async () => {
    await fc.assert(
      fc.property(fotoEFila, ({ foto, fila }) => {
        const copia = structuredClone({ foto, fila })
        const v = projetar(foto, fila)
        assert.deepEqual({ foto, fila }, copia)
        assert.deepEqual(projetar(foto, fila), v)
      }),
      execucoes(300),
    )
  })

  it('com o id do servidor no lugar do provisório, a tela é a mesma', async () => {
    let comecou = 0
    await fc.assert(
      fc.property(fotoEFila, ({ foto, fila }) => {
        const ids = Object.fromEntries(fila.filter((o) => o.tipo === 'compra.comecar').map((o, i) => [o.id, 1000 + i]))
        comecou += Object.keys(ids).length
        assert.deepEqual(semIds(projetar(foto, fila, ids)), semIds(projetar(foto, fila)))
      }),
      execucoes(300),
    )
    assert.ok(comecou > 0)
  })

  it('nenhum item aparece duas vezes na lista, nem na lista e nas sugestões', async () => {
    await fc.assert(
      fc.property(fotoEFila, ({ foto, fila }) => {
        const v = projetar(foto, fila)
        const naLista = v.lista.itens.map((l) => l.itemId)
        assert.equal(new Set(naLista).size, naLista.length)
        for (const p of v.atual.pendentes) assert.ok(naLista.includes(p.itemId))
      }),
      execucoes(300),
    )
  })

  it('cada compra fechada sai do saldo pelo total dela', async () => {
    let fechadas = 0
    await fc.assert(
      fc.property(fotoEFila, ({ foto, fila }) => {
        const v = projetar(foto, fila)
        fechadas += v.fechadas.length
        const gasto = v.fechadas.reduce((t, c) => t + c.total, 0)
        assert.equal((v.lista.budget as { saldo: number }).saldo, (foto.lista.budget as { saldo: number }).saldo - gasto)
      }),
      execucoes(300),
    )
    assert.ok(fechadas > 0)
  })

  it('começar e cancelar uma compra não mexe no catálogo', async () => {
    await fc.assert(
      fc.property(fotoEFila, ({ foto }) => {
        if (foto.atual.compra) return
        const op = (id: string, tipo: Operacao['tipo'], local: number, x: Partial<Operacao>): Operacao => ({ id, tipo, local, em: '2026-12-24T15:00:00Z', ...x })
        const v = projetar(foto, [op('a', 'compra.comecar', -2, { corpo: { mercadoId: 7 } }), op('b', 'compra.cancelar', -4, { compra: { op: 'a' } })])
        assert.deepEqual([v.atual.compra, v.atual.itens, v.fechadas, v.itens], [null, [], [], foto.catalogo.itens])
      }),
      execucoes(200),
    )
  })
})
