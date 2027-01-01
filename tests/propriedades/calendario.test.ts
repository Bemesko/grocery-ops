// Propriedades das datas, das semanas e dos períodos (docs/produto-v1.md, "Orçamento" e "Gastos (analisar)").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as fc from 'fast-check'
import {
  diaDaSemana, diasDaIdaAtrasada, diasEntre, hojeSP, inicioDoDiaSP, meioDiaSP, semanaDaCompra, semanaEfetiva, semanasDoCiclo, somarDias, ultimoDiaDoMes, validarDia,
} from '../../shared/utils/datas.ts'
import { limitesDoPeriodo, mesesDoPeriodo, periodoDoMes, somarMeses, somarPeriodos, tipoDoPeriodo } from '../../shared/utils/periodos.ts'
import { dia } from '../apoio/geradores-compras.ts'
import { diaPreferido, execucoes, mes } from '../apoio/geradores.ts'

const n = fc.integer({ min: -900, max: 900 })
const tipo = fc.constantFrom('mes' as const, 'trimestre' as const, 'semestre' as const, 'ano' as const)

describe('datas', () => {
  it('somar e contar dias são inversos, e o dia da semana anda junto', async () => {
    await fc.assert(
      fc.property(dia, n, (d, x) => {
        const e = somarDias(d, x)
        assert.equal(diasEntre(d, e), x)
        assert.equal(somarDias(e, -x), d)
        assert.equal(diaDaSemana(e), (((diaDaSemana(d) + x) % 7) + 7) % 7)
        assert.equal(validarDia(e), e)
      }),
      execucoes(300),
    )
  })

  it('o dia em São Paulo vai da meia-noite até um instante antes da próxima', async () => {
    await fc.assert(
      fc.property(dia, (d) => {
        const inicio = inicioDoDiaSP(d)
        assert.equal(hojeSP(inicio), d)
        assert.equal(hojeSP(meioDiaSP(d)), d)
        assert.equal(hojeSP(new Date(inicio.getTime() - 1)), somarDias(d, -1))
        assert.equal(inicioDoDiaSP(somarDias(d, 1)).getTime() - inicio.getTime(), 86_400_000)
      }),
      execucoes(200),
    )
  })
})

describe('semanas do mês', () => {
  it('cobrem o mês inteiro, sem buraco nem sobreposição, com ou sem ida atrasada', async () => {
    await fc.assert(
      fc.property(mes, diaPreferido, fc.boolean(), (m, p, atrasada) => {
        const semanas = semanasDoCiclo(m, p, atrasada)
        assert.equal(semanas[0]!.inicio, `${m}-01`)
        assert.equal(semanas.at(-1)!.fim, ultimoDiaDoMes(`${m}-01`))
        semanas.slice(1).forEach((s, i) => assert.equal(s.inicio, somarDias(semanas[i]!.fim, 1)))
        for (const s of semanas) {
          assert.ok(s.inicio <= s.fim)
          assert.equal(diaDaSemana(s.segunda), 0)
          assert.equal(diaDaSemana(s.diaPreferido), p)
        }
        assert.equal(semanas.some((s) => s.atrasada), atrasada && diasDaIdaAtrasada(m, p) !== null)
      }),
      execucoes(300),
    )
  })

  it('segunda e terça são da semana corrente; de quarta a domingo, da seguinte', async () => {
    await fc.assert(
      fc.property(dia, diaPreferido, (d, p) => {
        const distancia = diasEntre(d, semanaDaCompra(d))
        assert.ok(distancia >= -1 && distancia <= 5)
        const s = semanaEfetiva(d, p)
        assert.ok(s.inicio <= d && d <= s.fim)
      }),
      execucoes(300),
    )
  })
})

describe('períodos', () => {
  it('avançar e voltar dá no mesmo, e períodos vizinhos se encostam', async () => {
    await fc.assert(
      fc.property(mes, tipo, fc.integer({ min: -20, max: 20 }), (m, t, x) => {
        const p = periodoDoMes(m, t)
        assert.equal(tipoDoPeriodo(p), t)
        assert.ok(mesesDoPeriodo(p).includes(m))
        assert.equal(somarPeriodos(somarPeriodos(p, x), -x), p)
        assert.equal(limitesDoPeriodo(somarPeriodos(p, 1)).inicio, somarDias(limitesDoPeriodo(p).fim, 1))
        assert.equal(somarMeses(somarMeses(m, x), -x), m)
      }),
      execucoes(300),
    )
  })
})
