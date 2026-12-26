// Propriedades da previsão de recompra (docs/produto-v1.md, "Lista (anotar)": duração da última compra).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as fc from 'fast-check'
import { diasEntre, somarDias } from '../../shared/utils/datas.ts'
import { idaDoHorizonte, mediana, precisaSugerir, preverRecompra, proximaIda, quantidadesComparaveis } from '../../shared/utils/recompra.ts'
import { dia, embalagem, quantidade } from '../apoio/geradores-compras.ts'
import { diaPreferido, execucoes } from '../apoio/geradores.ts'

const HOJE = '2029-02-01'
const compras = fc.uniqueArray(fc.record({ dia, quantidade }), { minLength: 3, maxLength: 8, selector: (c) => c.dia })
const antecedencias = fc.array(fc.nat(10), { maxLength: 4 })
const perto = (a: number, b: number) => assert.ok(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)), `${a} ≠ ${b}`)

describe('previsão de recompra', () => {
  it('deslocar o calendário não muda a duração', async () => {
    await fc.assert(
      fc.property(compras, antecedencias, fc.integer({ min: -400, max: 400 }), (cs, a, n) => {
        const p = preverRecompra({ compras: cs, antecedencias: a, hoje: HOJE })
        const deslocadas = cs.map((c) => ({ ...c, dia: somarDias(c.dia, n) }))
        const q = preverRecompra({ compras: deslocadas, antecedencias: a, hoje: somarDias(HOJE, n) })
        assert.deepEqual(q && { ...q, ultimaCompra: somarDias(q.ultimaCompra, -n) }, p)
      }),
      execucoes(300),
    )
  })

  it('comprar o dobro na última vez dura o dobro', async () => {
    let previstas = 0
    await fc.assert(
      fc.property(compras, (cs) => {
        const p = preverRecompra({ compras: cs, antecedencias: [], hoje: HOJE })
        const ultima = cs.map((c) => c.dia).sort().at(-1)
        const dobro = cs.map((c) => (c.dia === ultima ? { ...c, quantidade: c.quantidade * 2 } : c))
        const q = preverRecompra({ compras: dobro, antecedencias: [], hoje: HOJE })
        if (!p || !q) return assert.equal(p, q)
        previstas++
        perto(q.duracaoDias, 2 * p.duracaoDias)
      }),
      execucoes(300),
    )
    assert.ok(previstas > 0)
  })

  it('comprar sempre o mesmo, no mesmo intervalo, dura o intervalo', async () => {
    await fc.assert(
      fc.property(dia, fc.integer({ min: 1, max: 60 }), quantidade, fc.integer({ min: 3, max: 8 }), (d, intervalo, qtd, vezes) => {
        const cs = Array.from({ length: vezes }, (_, i) => ({ dia: somarDias(d, i * intervalo), quantidade: qtd }))
        perto(preverRecompra({ compras: cs, antecedencias: [], hoje: '2031-01-01' })!.duracaoDias, intervalo)
      }),
      execucoes(300),
    )
  })

  it('a antecedência adianta a sugestão, no máximo até a metade; a ordem das compras não importa', async () => {
    await fc.assert(
      fc.property(compras, antecedencias, (cs, a) => {
        const p = preverRecompra({ compras: cs, antecedencias: a, hoje: HOJE })
        assert.deepEqual(preverRecompra({ compras: [...cs].reverse(), antecedencias: a, hoje: HOJE }), p)
        if (p) assert.ok(p.duracaoEfetivaDias <= p.duracaoDias && p.duracaoEfetivaDias >= p.duracaoDias / 2 - 1e-9)
      }),
      execucoes(300),
    )
  })

  it('quem é sugerido para a próxima ida também é para a seguinte', async () => {
    await fc.assert(
      fc.property(compras, dia, diaPreferido, (cs, hoje, d) => {
        const p = preverRecompra({ compras: cs, antecedencias: [], hoje })
        if (p && precisaSugerir(p, idaDoHorizonte(hoje, d, 'proxima'))) assert.ok(precisaSugerir(p, idaDoHorizonte(hoje, d, 'seguinte')))
        assert.ok(diasEntre(hoje, proximaIda(hoje, d)) <= 6 && diasEntre(hoje, proximaIda(hoje, d)) >= 0)
      }),
      execucoes(300),
    )
  })

  it('com a mesma base, quantidade é conteúdo: 2 × 800 g = 1 × 1,6 kg', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1, max: 5000 }), (n, g) => {
        const [a, b] = quantidadesComparaveis([
          { quantidade: n, embalagem: { qtd: g, unidade: 'g' } },
          { quantidade: 1, embalagem: { qtd: (n * g) / 1000, unidade: 'kg' } },
        ])
        perto(a!, b!)
      }),
      execucoes(200),
    )
    await fc.assert(
      fc.property(quantidade, embalagem, quantidade, (q1, e, q2) => {
        const semUma = [{ quantidade: q1, embalagem: e }, { quantidade: q2, embalagem: null }]
        assert.deepEqual(quantidadesComparaveis(semUma), [q1, q2])
      }),
      execucoes(200),
    )
  })

  it('a mediana deixa metade de cada lado', async () => {
    await fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 9 }), (v) => {
        const m = mediana(v)
        assert.ok(v.filter((x) => x <= m).length * 2 >= v.length && v.filter((x) => x >= m).length * 2 >= v.length)
      }),
      execucoes(200),
    )
  })
})
