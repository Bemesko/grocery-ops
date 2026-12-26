// Sugestão por padrão de recompra (shared/utils/recompra.ts, #19). Rode com `make unit`.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  comprasComparaveis,
  adiarAte,
  idaDoHorizonte,
  mediana,
  precisaSugerir,
  preverRecompra,
  proximaIda,
  quantidadesComparaveis,
  urgencia,
} from '../shared/utils/recompra.ts'

const compras = (...pares: [string, number][]) => pares.map(([dia, quantidade]) => ({ dia, quantidade }))
// Compras de 1 un a cada 14 dias: 1/10, 15/10, 29/10 (a última, com 1 un).
const quinzenal = compras(['2026-10-01', 1], ['2026-10-15', 1], ['2026-10-29', 1])

describe('previsão de recompra', () => {
  it('precisa de 3 dias de compra distintos', () => {
    assert.equal(preverRecompra({ compras: compras(['2026-10-01', 1], ['2026-10-15', 1]), antecedencias: [], hoje: '2026-11-01' }), null)
    // Duas compras no mesmo dia contam como um dia só.
    const mesmoDia = compras(['2026-10-01', 1], ['2026-10-01', 1], ['2026-10-15', 1])
    assert.equal(preverRecompra({ compras: mesmoDia, antecedencias: [], hoje: '2026-11-01' }), null)
  })

  it('mede a duração pelo consumo por dia: 1 un a cada 14 dias dura 14 dias', () => {
    const p = preverRecompra({ compras: quinzenal, antecedencias: [], hoje: '2026-11-05' })!
    assert.equal(p.duracaoDias, 14)
    assert.equal(p.diasDesde, 7)
    assert.equal(p.ultimaCompra, '2026-10-29')
    assert.equal(p.compras, 3)
  })

  it('a quantidade comprada muda a duração: o dobro dura o dobro', () => {
    const base = compras(['2026-10-01', 1], ['2026-10-15', 1], ['2026-10-29', 2])
    const p = preverRecompra({ compras: base, antecedencias: [], hoje: '2026-11-05' })!
    assert.equal(p.duracaoDias, 28)
  })

  it('usa a mediana, sem se deixar levar por um ciclo fora do padrão', () => {
    const c = compras(['2026-09-01', 1], ['2026-09-15', 1], ['2026-09-29', 1], ['2026-12-01', 1], ['2026-12-15', 1])
    const p = preverRecompra({ compras: c, antecedencias: [], hoje: '2026-12-20' })!
    assert.equal(p.duracaoDias, 14)
  })

  it('antecedência precisa de 2 amostras e adianta a sugestão, no máximo pela metade', () => {
    const um = preverRecompra({ compras: quinzenal, antecedencias: [4], hoje: '2026-11-05' })!
    assert.equal(um.antecedenciaDias, 0)
    const dois = preverRecompra({ compras: quinzenal, antecedencias: [4, 6], hoje: '2026-11-05' })!
    assert.equal(dois.antecedenciaDias, 5)
    assert.equal(dois.duracaoEfetivaDias, 9)
    const enorme = preverRecompra({ compras: quinzenal, antecedencias: [30, 40], hoje: '2026-11-05' })!
    assert.equal(enorme.antecedenciaDias, 7)
  })

  it('ignora quantidade zero ou negativa', () => {
    const c = compras(['2026-10-01', 0], ['2026-10-15', 1], ['2026-10-29', 1])
    assert.equal(preverRecompra({ compras: c, antecedencias: [], hoje: '2026-11-05' }), null)
  })
})

describe('quando sugerir', () => {
  const previsao = (hoje: string, antecedencias: number[] = []) => preverRecompra({ compras: quinzenal, antecedencias, hoje })!

  it('só quando chega a 80% da duração até a próxima ida', () => {
    // 80% de 14 dias = 11,2: a partir de 9/11 (11 dias) ainda não, de 10/11 (12 dias) sim.
    assert.equal(precisaSugerir(previsao('2026-11-05'), '2026-11-09'), false)
    assert.equal(precisaSugerir(previsao('2026-11-05'), '2026-11-10'), true)
  })

  it('a antecedência chama o item mais cedo', () => {
    // Efetiva 9 dias, 80% = 7,2: sugere já na ida de 6/11 (8 dias).
    assert.equal(precisaSugerir(previsao('2026-11-04', [4, 6]), '2026-11-06'), true)
    assert.equal(precisaSugerir(previsao('2026-11-04'), '2026-11-06'), false)
  })

  it('para de sugerir depois de 3 durações sem comprar', () => {
    assert.equal(precisaSugerir(previsao('2026-12-10'), '2026-12-11'), true) // 42 dias = 3 × 14
    assert.equal(precisaSugerir(previsao('2026-12-12'), '2026-12-12'), false)
  })
})

describe('apoio', () => {
  it('próxima ida: hoje se for o dia preferencial, senão o próximo (0 = segunda … 6 = domingo)', () => {
    // 2026-11-05 é quinta; sexta = 4.
    assert.equal(proximaIda('2026-11-05', 4), '2026-11-06')
    assert.equal(proximaIda('2026-11-06', 4), '2026-11-06')
    assert.equal(proximaIda('2026-11-07', 4), '2026-11-13')
  })

  it('horizonte: a próxima ida, ou a ida seguinte a ela (Preparar ida, #99)', () => {
    // 2026-11-05 é quinta; sexta = 4.
    assert.equal(idaDoHorizonte('2026-11-05', 4, 'proxima'), '2026-11-06')
    assert.equal(idaDoHorizonte('2026-11-05', 4, 'seguinte'), '2026-11-13')
    assert.equal(idaDoHorizonte('2026-11-06', 4, 'seguinte'), '2026-11-13')
  })

  it('no horizonte seguinte, sugere o que acaba antes da ida depois desta', () => {
    // A cada 14 dias, última em 29/10. Ida hoje (6/11, 8 dias): ainda não; a seguinte (13/11, 15 dias): sim.
    const p = preverRecompra({ compras: quinzenal, antecedencias: [], hoje: '2026-11-06' })!
    assert.equal(precisaSugerir(p, idaDoHorizonte('2026-11-06', 4, 'proxima')), false)
    assert.equal(precisaSugerir(p, idaDoHorizonte('2026-11-06', 4, 'seguinte')), true)
  })

  it('adiar vale ao menos 7 dias, ou uma duração do item', () => {
    assert.equal(adiarAte('2026-11-05', 3), '2026-11-12')
    assert.equal(adiarAte('2026-11-05', 20.4), '2026-11-25')
  })

  it('mediana', () => {
    assert.equal(mediana([3, 1, 2]), 2)
    assert.equal(mediana([4, 1, 3, 2]), 2.5)
  })

  it('quantidades por conteúdo quando toda linha tem embalagem na mesma base', () => {
    const g800 = { qtd: 800, unidade: 'g' as const }
    const kg1 = { qtd: 1, unidade: 'kg' as const }
    assert.deepEqual(
      quantidadesComparaveis([
        { quantidade: 2, embalagem: g800 },
        { quantidade: 1, embalagem: kg1 },
      ]),
      [1.6, 1],
    )
    // Uma linha sem embalagem, ou bases diferentes: vale a quantidade comprada.
    assert.deepEqual(
      quantidadesComparaveis([
        { quantidade: 2, embalagem: g800 },
        { quantidade: 1, embalagem: null },
      ]),
      [2, 1],
    )
    assert.deepEqual(
      quantidadesComparaveis([
        { quantidade: 2, embalagem: g800 },
        { quantidade: 1, embalagem: { qtd: 1, unidade: 'l' } },
      ]),
      [2, 1],
    )
  })
})

describe('recompra: os limites', () => {
  it('soma o que foi comprado no mesmo dia', () => {
    // 1 + 1 un em 1/10 duram 14 dias, como as 2 un de 15/10: 1 un dura 7.
    const c = compras(['2026-10-01', 1], ['2026-10-01', 1], ['2026-10-15', 2], ['2026-10-29', 1])
    assert.equal(preverRecompra({ compras: c, antecedencias: [], hoje: '2026-11-05' })!.duracaoDias, 7)
  })
  it('antecedência zero conta como amostra; negativa, não', () => {
    const dias = (antecedencias: number[]) => preverRecompra({ compras: quinzenal, antecedencias, hoje: '2026-11-05' })!.antecedenciaDias
    assert.deepEqual([dias([0, 4]), dias([-1, 4]), dias([-9, 4, 6])], [2, 0, 5])
  })
  it('80% exatos já sugere', () => {
    const c = compras(['2026-10-01', 1], ['2026-10-11', 1], ['2026-10-21', 1])
    const p = preverRecompra({ compras: c, antecedencias: [], hoje: '2026-10-22' })!
    assert.deepEqual(['2026-10-28', '2026-10-29'].map((ida) => precisaSugerir(p, ida)), [false, true])
  })
  it('urgência: a parte da duração que já passou', () => {
    assert.equal(urgencia(preverRecompra({ compras: quinzenal, antecedencias: [], hoje: '2026-11-05' })!), 0.5)
    assert.deepEqual(quantidadesComparaveis([]), [])
  })
})

describe('#134: histórico em unidades e em kg', () => {
  const linha = (dia: string, unidade: 'un' | 'kg', quantidade: number) => ({ dia, unidade, quantidade, embalagem: null })
  it('alternando toda semana, a última dura uma semana, e não 3 dias', () => {
    const compras = comprasComparaveis([
      linha('2026-12-01', 'un', 2), linha('2026-12-08', 'kg', 0.9), linha('2026-12-15', 'un', 2), linha('2026-12-22', 'kg', 0.9),
    ])
    assert.deepEqual(compras.map((c) => c.quantidade), [1, 1, 1, 1])
    assert.equal(preverRecompra({ compras, antecedencias: [], hoje: '2026-12-23' })!.duracaoDias, 7)
  })
  it('com compras suficientes desde a troca, vale só a unidade nova', () => {
    const novas = [linha('2026-12-08', 'kg', 1), linha('2026-12-15', 'kg', 1), linha('2026-12-22', 'kg', 2)]
    assert.deepEqual(comprasComparaveis([linha('2026-12-01', 'un', 5), ...novas]), novas.map(({ dia, quantidade }) => ({ dia, quantidade })))
    const poucas = comprasComparaveis([linha('2026-12-01', 'un', 5), ...novas.slice(1)])
    assert.deepEqual(poucas, ['2026-12-01', '2026-12-15', '2026-12-22'].map((dia) => ({ dia, quantidade: 1 })))
  })
  it('a ordem em que as linhas chegam não importa: vale a unidade do último dia', () => {
    const linhas = [
      linha('2026-12-22', 'kg', 3), linha('2026-11-24', 'un', 5), linha('2026-12-08', 'kg', 1), linha('2026-12-01', 'un', 5), linha('2026-12-15', 'kg', 2),
    ]
    assert.deepEqual(comprasComparaveis(linhas).map((c) => [c.dia, c.quantidade]), [['2026-12-22', 3], ['2026-12-08', 1], ['2026-12-15', 2]])
  })
  it('as duas no mesmo dia contam uma vez; numa unidade só, nada muda', () => {
    assert.deepEqual(comprasComparaveis([linha('2026-12-01', 'un', 2), linha('2026-12-01', 'kg', 0.9)]), [{ dia: '2026-12-01', quantidade: 1 }])
    assert.deepEqual(comprasComparaveis([linha('2026-12-01', 'un', 2)]), [{ dia: '2026-12-01', quantidade: 2 }])
    assert.deepEqual(comprasComparaveis([]), [])
  })
})
