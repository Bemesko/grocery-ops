// Propriedades dos textos de fora: a chave da nota e o CSV importado (docs/produto-v1.md, "Nota
// fiscal (NFC-e)" e "Importação de histórico (CSV)").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import * as fc from 'fast-check'
import { lerCsv } from '../../server/utils/csv.ts'
import { digitoChave, formatarChave, lerChave } from '../../shared/utils/chaveNfce.ts'
import { execucoes } from '../apoio/geradores.ts'

const digitos = (tamanho: number) => fc.array(fc.integer({ min: 0, max: 9 }), { minLength: tamanho, maxLength: tamanho }).map((d) => d.join(''))
const chave = digitos(43).map((c) => `${c}${digitoChave(c)}`)

describe('chave da nota', () => {
  it('é lida do QR e do papel, com ou sem espaços', async () => {
    await fc.assert(
      fc.property(chave, (c) => {
        for (const texto of [c, formatarChave(c), `https://sat.sef.sc.gov.br/nfce/consulta?p=${c}|2|1|1|AB`]) {
          assert.equal(lerChave(texto)?.chave, c)
        }
      }),
      execucoes(300),
    )
  })

  it('um dígito trocado antes do verificador é recusado', async () => {
    // Módulo 11 pega a troca de um dígito, a não ser quando o resto 0 e o 1 dão o mesmo verificador.
    let recusadas = 0
    await fc.assert(
      fc.property(chave, fc.nat(42), fc.integer({ min: 1, max: 9 }), (c, i, soma) => {
        const errada = c.slice(0, i) + ((Number(c[i]) + soma) % 10) + c.slice(i + 1)
        if (c.endsWith('0')) return
        recusadas++
        assert.equal(lerChave(errada), null)
      }),
      execucoes(500),
    )
    assert.ok(recusadas > 0)
  })
})

const campo = fc.oneof(fc.constantFrom('Leite', '4,59', 'com "aspas"', 'a;b', 'a,b', 'duas\nlinhas', '"', ' x '), fc.string({ minLength: 1, maxLength: 8 }))
const tabela = fc.integer({ min: 2, max: 5 }).chain((c) =>
  fc.array(fc.array(campo.filter((x) => x.trim() !== '' && !x.includes('\ufeff')), { minLength: c, maxLength: c }), { minLength: 1, maxLength: 5 }),
)

describe('CSV', () => {
  it('o que foi escrito entre aspas é lido igual, com ; ou , e qualquer fim de linha', async () => {
    await fc.assert(
      fc.property(tabela, fc.constantFrom(';', ','), fc.constantFrom('\n', '\r\n'), fc.boolean(), (linhas, sep, fim, bom) => {
        // Cabeçalho simples, como no modelo: é nele que o separador é descoberto.
        const todas = [linhas[0]!.map((_, i) => `coluna${i}`), ...linhas]
        const csv = todas.map((l) => l.map((c) => `"${c.replaceAll('"', '""')}"`).join(sep)).join(fim)
        assert.deepEqual(lerCsv((bom ? '\ufeff' : '') + csv), todas)
      }),
      execucoes(500),
    )
  })
})
