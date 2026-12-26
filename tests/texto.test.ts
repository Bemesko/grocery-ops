// Modo "ocultar valores" no formatarDinheiro. Rode com `make unit`.
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { parseNumero } from '../shared/utils/numero.ts'
import {
  DINHEIRO_OCULTO,
  definirOcultarDinheiro,
  dinheiroParaCampo,
  formatarConteudo,
  formatarDesde,
  formatarDigitos,
  formatarDinheiro,
  formatarPercentual,
  formatarQuantidade,
  limparNome,
  normalizarNome,
  parseDinheiro,
  quantidadeDoTexto,
  totalItem,
} from '../shared/utils/texto.ts'

describe('formatarDinheiro', () => {
  afterEach(() => definirOcultarDinheiro(() => false))

  it('formata em reais', () => {
    assert.equal(formatarDinheiro(66_000).replace(/\s/g, ' '), 'R$ 660,00')
  })
  it('com valores ocultos, troca por um texto de largura fixa', () => {
    definirOcultarDinheiro(() => true)
    assert.equal(formatarDinheiro(66_000), DINHEIRO_OCULTO)
    assert.equal(formatarDinheiro(5), DINHEIRO_OCULTO)
  })
  it('sem valor continua "—", oculto ou não', () => {
    assert.equal(formatarDinheiro(null), '—')
    definirOcultarDinheiro(() => true)
    assert.equal(formatarDinheiro(undefined), '—')
  })
})

describe('formatarDigitos', () => {
  it('preenche da direita para a esquerda, com casas fixas', () => {
    assert.equal(formatarDigitos('1', 2), '0,01')
    assert.equal(formatarDigitos('14', 2), '0,14')
    assert.equal(formatarDigitos('149', 2), '1,49')
    assert.equal(formatarDigitos('123456', 2), '1234,56')
    assert.equal(formatarDigitos('900', 3), '0,900')
    assert.equal(formatarDigitos('1234', 3), '1,234')
  })

  it('ignora o que não é dígito e zeros à esquerda; sem dígitos, vazio', () => {
    assert.equal(formatarDigitos('R$ 4,59', 2), '4,59')
    assert.equal(formatarDigitos('0,014', 2), '0,14')
    assert.equal(formatarDigitos('', 2), '')
    assert.equal(formatarDigitos('0,00', 2), '')
  })
})

describe('formatarDesde (#68)', () => {
  const hoje = '2026-11-20'
  const em = (dia: string, hora = '15:00') => `${dia}T${hora}:00.000Z`

  it('hoje, ontem e há N dias', () => {
    assert.equal(formatarDesde(em('2026-11-20'), hoje), 'hoje')
    assert.equal(formatarDesde(em('2026-11-19'), hoje), 'ontem')
    assert.equal(formatarDesde(em('2026-11-17'), hoje), 'há 3 dias')
  })
  it('conta o dia de São Paulo, não o do UTC', () => {
    // 21h do dia 19 em São Paulo já é 00h do dia 20 em UTC
    assert.equal(formatarDesde(em('2026-11-20', '00:30'), hoje), 'ontem')
  })
  it('a partir de 30 dias mostra a data', () => {
    assert.equal(formatarDesde(em('2026-10-12'), hoje), 'desde 12/10')
  })
})

describe('quantidadeDoTexto (#127)', () => {
  const casos: [string, number | null, number | null][] = [
    // texto, em item por kg, em item por unidade
    ['300 g', 0.3, null],
    ['1.500 g', 1.5, null],
    ['1,5 kg', 1.5, null],
    ['1.500 kg', 1500, null],
    ['1.5 kg', null, null],
    ['1.234,5 kg', 1234.5, null],
    ['2 L', null, null],
    ['500ml', null, null],
    ['2 pacotes', null, 2],
    ['2 un', null, 2],
    ['2', 2, 2],
    ['0', null, null],
    ['um pouco', null, null],
  ]
  for (const [texto, kg, un] of casos) {
    it(`"${texto}"`, () => assert.deepEqual([quantidadeDoTexto(texto, 'kg'), quantidadeDoTexto(texto, 'un')], [kg, un]))
  }
})

describe('totalItem', () => {
  it('meio centavo exato sobe, também onde o ponto flutuante erra', () => {
    assert.equal(totalItem(0.009, 1500), 14)
    assert.equal(totalItem(6.129, 66_500), 407_579)
    assert.equal(totalItem(0.3, 6_000), 1_800)
  })
})

describe('parseNumero', () => {
  const casos: [string | number | null | undefined, number | null][] = [
    ['1.234,56', 1234.56], ['1.500', 1500], ['1.234.567', 1_234_567], ['4,59', 4.59], ['R$ 10', 10], [',5', 0.5], ['-3', -3], ['0', 0],
    ['4.59', null], ['0.500', null], ['1.23,4', null], ['12.3456', null], ['1,2,3', null], ['-', null], ['', null], ['abc', null],
    [4.59, 4.59], [Number.NaN, null], [null, null], [undefined, null],
  ]
  for (const [texto, n] of casos) it(`${JSON.stringify(texto)} (${typeof texto})`, () => assert.equal(parseNumero(texto), n))
})

describe('nomes e números na tela', () => {
  const s = (texto: string) => texto.replace(/\s/g, ' ')
  it('nome: espaços a mais somem e a primeira letra sobe', () => {
    assert.equal(limparNome('  água   sem\tgás '), 'Água sem gás')
    assert.equal(normalizarNome('  ÁGUA   Sem\tGás '), 'agua sem gas')
  })
  it('dinheiro digitado e no campo; vazio continua vazio', () => {
    assert.deepEqual([parseDinheiro('4,59'), parseDinheiro(4.59), parseDinheiro('0'), parseDinheiro(''), parseDinheiro(null)], [459, 459, 0, null, null])
    assert.deepEqual([dinheiroParaCampo(459), dinheiroParaCampo(5), dinheiroParaCampo(0), dinheiroParaCampo(null), dinheiroParaCampo(undefined)], ['4,59', '0,05', '0,00', '', ''])
    assert.equal(DINHEIRO_OCULTO, 'R$ •••••')
    assert.equal(quantidadeDoTexto(null, 'un'), null)
  })
  it('quantidade, conteúdo e percentual com vírgula e até 3 casas', () => {
    assert.deepEqual([formatarQuantidade(1.2345, 'kg'), formatarQuantidade(2, 'un'), formatarQuantidade(1500, 'un'), formatarQuantidade(0.1254, 'un')], ['1,235 kg', '2 un', '1.500 un', '0,125 un'])
    assert.deepEqual([formatarConteudo({ qtd: 2.4, base: 'kg' }), formatarConteudo({ qtd: 1.2346, base: 'l' })], ['2,4 kg', '1,235 L'])
    assert.deepEqual([formatarPercentual(0.25), formatarPercentual(0.1234, 1), formatarPercentual(0.5, 1), s(formatarPercentual(12.5))], ['25%', '12,3%', '50,0%', '1.250%'])
  })
  it('29 dias ainda é "há"; 30 já é a data', () => {
    assert.deepEqual(['2026-10-22', '2026-10-21'].map((d) => formatarDesde(`${d}T15:00:00Z`, '2026-11-20')), ['há 29 dias', 'desde 21/10'])
  })
})
