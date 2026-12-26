// Casamento das linhas da NFC-e com os itens anotados na compra.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  casarNota,
  consolidarLinhas,
  descontosPelosAnotados,
  embalagemDaDescricao,
  nomeDaDescricao,
  palavrasDaDescricao,
  pontuar,
  precoConferido,
  unidadeDaNota,
  type ItemAnotado,
} from '../shared/utils/casamento.ts'
import type { LinhaNotaLida } from '../shared/utils/notaFiscal.ts'

const linha = (
  ordem: number,
  descricao: string,
  unitario: number,
  quantidade = 1,
  codigo: string | null = null,
  desconto = 0,
): LinhaNotaLida => ({
  ordem,
  codigo,
  descricao,
  quantidade,
  unidade: 'UN',
  unitario,
  total: Math.round(unitario * quantidade),
  desconto,
  ean: null,
})

const anotado = (id: number, nome: string, precoUnitario: number, extra: Partial<ItemAnotado> = {}): ItemAnotado => ({
  id,
  itemId: id * 10,
  nome,
  variante: null,
  quantidade: 1,
  precoUnitario,
  embalagem: null,
  ...extra,
})

describe('descrição da nota', () => {
  it('expande abreviações e tira embalagem e palavras vazias', () => {
    assert.deepEqual(palavrasDaDescricao('AGUA MINERAL MARCA X 500ML S GAS PET'), ['agua', 'mineral', 'marca', 'x', 'sem', 'gas'])
    assert.deepEqual(palavrasDaDescricao('LTE INTEG TIPO A 1L'), ['leite', 'integ', 'tipo', 'a'])
  })

  it('lê a embalagem e sugere um nome', () => {
    assert.deepEqual(embalagemDaDescricao('AGUA 500ML S GAS'), { qtd: 500, unidade: 'ml' })
    assert.deepEqual(embalagemDaDescricao('ARROZ TIPO 1 5KG'), { qtd: 5, unidade: 'kg' })
    assert.equal(embalagemDaDescricao('BANANA PRATA'), null)
    assert.equal(nomeDaDescricao('LTE INTEG TIPO A 1L'), 'Leite integ tipo a')
  })

  it('KG vira kg; o resto, un', () => {
    assert.equal(unidadeDaNota('KG'), 'kg')
    assert.equal(unidadeDaNota('PCT'), 'un')
  })
})

describe('casarNota', () => {
  it('água sem gás anotada a 1,49 (pago) casa com a linha de 1,69 − 0,20 da nota', () => {
    const c = casarNota(
      [linha(1, 'AGUA MINERAL MARCA X 500ML S GAS PET', 169, 1, null, 20)],
      [anotado(1, 'Água sem gás', 149)],
      new Map(),
    )
    assert.deepEqual(
      c.pares.map((p) => [p.ordem, p.compraItemId, p.nivel]),
      [[1, 1, 'certo']],
    )
    assert.deepEqual([c.linhasSemPar, c.anotadosSemPar], [[], []])
  })

  it('abreviação da nota casa com o nome anotado (integ → integral)', () => {
    const c = casarNota(
      [linha(1, 'LTE INTEG TIPO A 1L', 459, 6), linha(2, 'BANANA PRATA KG', 599)],
      [anotado(1, 'Banana', 599), anotado(2, 'Leite integral', 459, { quantidade: 6 })],
      new Map(),
    )
    assert.deepEqual(
      c.pares.map((p) => [p.ordem, p.compraItemId]),
      [
        [1, 2],
        [2, 1],
      ],
    )
  })

  it('código já confirmado no mercado casa direto, mesmo com nome diferente', () => {
    const c = casarNota([linha(1, 'PROD 123 XYZ', 500, 1, '620')], [anotado(1, 'Água sem gás', 149)], new Map([['620', 10]]))
    assert.deepEqual(c.pares, [{ ordem: 1, compraItemId: 1, nivel: 'certo', pontos: 2 }])
  })

  it('parecido mas incerto vira sugerido; sem nada em comum fica sem par dos dois lados', () => {
    const c = casarNota(
      [linha(1, 'QUEIJO PRATO FATIADO', 1200), linha(2, 'SACOLA PLASTICA', 10)],
      [anotado(1, 'Queijo mussarela', 1500), anotado(2, 'Detergente', 249)],
      new Map(),
    )
    assert.deepEqual(
      c.pares.map((p) => [p.ordem, p.compraItemId, p.nivel]),
      [[1, 1, 'sugerido']],
    )
    assert.deepEqual(c.linhasSemPar, [2])
    assert.deepEqual(c.anotadosSemPar, [2])
  })

  it('cada item anotado só entra num par', () => {
    const c = casarNota([linha(1, 'TOMATE KG', 699), linha(2, 'TOMATE CEREJA BDJ', 599)], [anotado(1, 'Tomate', 699)], new Map())
    assert.equal(c.pares.length, 1)
    assert.equal(c.pares[0]!.ordem, 1)
    assert.deepEqual(c.linhasSemPar, [2])
  })
})

describe('precoConferido', () => {
  it('com desconto: pago exato no total, preço pago e o cheio da nota', () => {
    assert.deepEqual(precoConferido({ unitario: 169, total: 169, desconto: 20, quantidade: 1 }), {
      preco: 149,
      precoCheio: 169,
      total: 149,
    })
    assert.deepEqual(precoConferido({ unitario: 299, total: 897, desconto: 50, quantidade: 3 }), {
      preco: 282,
      precoCheio: 299,
      total: 847,
    })
  })

  it('sem desconto, vale o unitário; um cheio anotado maior fica', () => {
    assert.deepEqual(precoConferido({ unitario: 459, total: 2754, desconto: 0, quantidade: 6 }), {
      preco: 459,
      precoCheio: null,
      total: 2754,
    })
    assert.deepEqual(precoConferido({ unitario: 459, total: 459, desconto: 0, quantidade: 1 }, 599), {
      preco: 459,
      precoCheio: 599,
      total: 459,
    })
  })
})

describe('descontosPelosAnotados', () => {
  const l = (ordem: number, total: number, desconto: number | null = null, quantidade = 1) => ({ ordem, total, quantidade, desconto })

  it('água 1,69 anotada a 1,49, nota com 0,20 de desconto: tudo explicado', () => {
    const r = descontosPelosAnotados([l(1, 169)], () => ({ precoUnitario: 149 }), 20)
    assert.deepEqual([...r.descontos], [[1, 20]])
    assert.equal(r.semItem, 0)
  })

  it('só uma linha anotada com desconto: a outra fica sem desconto e o resto sobra, sem distribuir', () => {
    const r = descontosPelosAnotados([l(1, 169), l(2, 739)], (o) => (o === 1 ? { precoUnitario: 149 } : null), 50)
    assert.deepEqual([...r.descontos], [
      [1, 20],
      [2, 0],
    ])
    assert.equal(r.semItem, 30)
  })

  it('anotado acima do preço da nota: sem desconto (vale a nota)', () => {
    const r = descontosPelosAnotados([l(1, 459, null, 2)], () => ({ precoUnitario: 499 }), 0)
    assert.deepEqual([...r.descontos], [[1, 0]])
  })

  it('desconto que veio da nota (página detalhada) não muda pelo anotado', () => {
    const r = descontosPelosAnotados([l(1, 338, 40, 2)], () => ({ precoUnitario: 100 }), 40)
    assert.deepEqual([...r.descontos], [[1, 40]])
    assert.equal(r.semItem, 0)
  })
})

describe('várias linhas do mesmo produto (#49)', () => {
  it('a linha repetida (mesmo código ou descrição) casa com o mesmo item anotado', () => {
    const c = casarNota(
      [linha(1, 'AGUA MINERAL 500ML S GAS', 169, 1, '620'), linha(2, 'AGUA MINERAL 500ML S GAS', 169, 1, '620'), linha(3, 'SACOLA', 10)],
      [anotado(1, 'Água sem gás', 169, { quantidade: 2 })],
      new Map(),
    )
    assert.deepEqual(
      c.pares.map((p) => [p.ordem, p.compraItemId]),
      [
        [1, 1],
        [2, 1],
      ],
    )
    assert.deepEqual(c.linhasSemPar, [3])
  })

  it('consolida: soma quantidade e pago; cheio é a média da nota quando teve desconto', () => {
    assert.deepEqual(
      consolidarLinhas([
        { unitario: 169, total: 169, desconto: 20, quantidade: 1 },
        { unitario: 169, total: 338, desconto: 0, quantidade: 2 },
      ]),
      { quantidade: 3, preco: 162, precoCheio: 169, total: 487 },
    )
    assert.deepEqual(consolidarLinhas([{ unitario: 459, total: 459, desconto: 0, quantidade: 1 }], 599), {
      quantidade: 1,
      preco: 459,
      precoCheio: 599,
      total: 459,
    })
  })
})

describe('abreviações das notas', () => {
  it('cada uma vira a palavra inteira', () => {
    const casos: Record<string, string> = {
      INT: 'integral', DESN: 'desnatado', SEMID: 'semidesnatado', REFRI: 'refrigerante', REFRIG: 'refrigerante', PCT: 'pacote', PC: 'pacote',
      BDJ: 'bandeja', CX: 'caixa', FRGO: 'frango', FRG: 'frango', QJO: 'queijo', QJ: 'queijo', MUS: 'mussarela', MUSS: 'mussarela', 'MUÇARELA': 'mussarela',
      PRES: 'presunto', LTE: 'leite', BISC: 'biscoito', CHOC: 'chocolate', MAC: 'macarrao', SAB: 'sabonete', DET: 'detergente', AMAC: 'amaciante',
      PAP: 'papel', HIG: 'higienico', EXT: 'extrato', REQ: 'requeijao', MARG: 'margarina', IOG: 'iogurte', CERV: 'cerveja', TRAD: 'tradicional',
      TOM: 'tomate', FJ: 'feijao', ARR: 'arroz',
    }
    for (const [abreviada, inteira] of Object.entries(casos)) assert.deepEqual(palavrasDaDescricao(`${abreviada} X`), [inteira, 'x'], abreviada)
  })
  it('sem e com: gás, lactose e açúcar, com ou sem espaço', () => {
    for (const t of ['AGUA S/GAS', 'AGUA S GAS', 'AGUA S / GAS']) assert.deepEqual(palavrasDaDescricao(t), ['agua', 'sem', 'gas'], t)
    for (const t of ['AGUA C/GAS', 'AGUA C GAS', 'AGUA C / GAS']) assert.deepEqual(palavrasDaDescricao(t), ['agua', 'gas'], t)
    for (const t of ['LEITE S/LACT', 'LEITE S / LACTOSE', 'LEITE ZERO LACTOSE', 'LEITE ZERO LACT']) assert.deepEqual(palavrasDaDescricao(t), ['leite', 'sem', 'lactose'], t)
    for (const t of ['SUCO S/ACUC', 'SUCO S / AÇÚCAR']) assert.deepEqual(palavrasDaDescricao(t), ['suco', 'sem', 'acucar'], t)
  })
  it('ligações, medidas, números e pontuação não identificam o produto', () => {
    assert.deepEqual(palavrasDaDescricao('SUCO DE DA DO DAS DOS COM E PET UN UND KG G ML L LT EMB TP UVA'), ['suco', 'uva'])
    assert.deepEqual(palavrasDaDescricao('ARROZ, (TIPO) 123 5,25KG - LONGO;FINO'), ['arroz', 'tipo', 'longo', 'fino'])
    assert.deepEqual(palavrasDaDescricao('VITAMINA B12 7BELO'), ['vitamina', 'b12', '7belo'])
  })
  it('o nome sugerido usa as 4 primeiras palavras; a embalagem aceita vírgula', () => {
    assert.equal(nomeDaDescricao('BISC RECH CHOC MORANGO GRANDE 130G'), 'Biscoito rech chocolate morango')
    assert.deepEqual(embalagemDaDescricao('AZEITE 1,25 LT'), { qtd: 1.25, unidade: 'l' })
    assert.equal(unidadeDaNota(' kg '), 'kg')
  })
})

describe('pontuar', () => {
  // Nome 0,7 + variante 0,1 + embalagem ±0,1 + preço até 0,2 + quantidade 0,05.
  const p = (descricao: string, nome: string, extra: Partial<ItemAnotado> = {}, unitario = 500, qtd = 1) => pontuar(linha(1, descricao, unitario, qtd), anotado(1, nome, 500, extra))

  it('nome, preço e quantidade iguais', () => {
    assert.equal(p('TOMATE', 'Tomate'), 0.95)
    assert.equal(p('TOMATE', 'Tomate', { quantidade: 3 }, 500, 3), 0.95)
    assert.equal(p('TOMATE', 'Tomate', { quantidade: 2 }), 0.9)
  })
  it('preço: até 2% vale tudo, até 20% vale metade', () => {
    assert.deepEqual([490, 480, 400, 390].map((u) => p('TOMATE', 'Tomate', {}, u)), [0.95, 0.85, 0.85, 0.75])
  })
  it('embalagem igual soma, diferente tira, sem uma delas não conta', () => {
    assert.equal(p('ARROZ 5KG', 'Arroz', { embalagem: { qtd: 5000, unidade: 'g' } }), 1.05)
    assert.equal(p('ARROZ 5KG', 'Arroz', { embalagem: { qtd: 1, unidade: 'kg' } }), 0.85)
    assert.deepEqual([p('ARROZ 5KG', 'Arroz'), p('ARROZ', 'Arroz', { embalagem: { qtd: 1, unidade: 'kg' } })], [0.95, 0.95])
  })
  it('variante soma na proporção das palavras achadas', () => {
    assert.equal(p('TOMATE CEREJA', 'Tomate', { variante: 'cereja' }), 1.05)
    assert.equal(p('TOMATE CEREJA', 'Tomate', { variante: 'cereja orgânico' }), 1)
    assert.equal(p('TOMATE', 'Tomate', { variante: 'cereja' }), 0.95)
  })
  it('abreviação de 3 letras, plural e erro de escrita valem menos que a palavra igual', () => {
    assert.equal(p('FEI', 'Feijão'), 0.88)
    assert.equal(p('TOMATES', 'Tomate'), 0.845)
    assert.equal(p('MUZSARELA', 'Mussarela'), 0.872)
    // 3 de 4 letras: o mínimo de semelhança.
    assert.equal(p('BOLA', 'Bolo'), 0.775)
  })
  it('palavra curta não casa por pedaço, e nome só de ligação não casa com nada', () => {
    assert.equal(p('SALGADO', 'Sal'), 0.25)
    assert.equal(p('TO', 'Tomate'), 0.25)
    assert.equal(p('DETERGENTE', 'Tomate'), 0.25)
    assert.equal(p('TOMATE', 'de'), 0)
  })
})

describe('casarNota: disputa pelo mesmo item', () => {
  it('fica com a linha que mais parece, mesmo que venha depois', () => {
    const c = casarNota([linha(1, 'TOMATE CEREJA BDJ', 599), linha(2, 'TOMATE KG', 699)], [anotado(1, 'Tomate', 699)], new Map())
    assert.deepEqual([c.pares.map((x) => x.ordem), c.linhasSemPar], [[2], [1]])
  })
  it('empate: a primeira linha da nota', () => {
    const c = casarNota([linha(2, 'TOMATE A', 699), linha(1, 'TOMATE B', 699)], [anotado(1, 'Tomate', 699)], new Map())
    assert.deepEqual(c.pares.map((x) => x.ordem), [1])
  })
  it('o código confirmado reserva o item, e a outra linha não o toma', () => {
    const c = casarNota([linha(1, 'TOMATE', 500), linha(2, 'PROD 9', 300, 1, '9')], [anotado(1, 'Tomate', 500)], new Map([['9', 10]]))
    assert.deepEqual([c.pares.map((x) => x.ordem), c.linhasSemPar], [[2], [1]])
  })
})
