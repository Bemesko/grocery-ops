// Embalagem e reduflação (docs/produto-v1.md). Rode com `make unit`.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  baseDe,
  detectarReduflacao,
  embalagemDe,
  formatarEmbalagem,
  lerEmbalagem,
  mesmaBase,
  precoBase,
  precoNaEmbalagem,
  rotuloBase,
} from '../shared/utils/embalagem.ts'

describe('lerEmbalagem', () => {
  it('entende os formatos comuns', () => {
    assert.deepEqual(lerEmbalagem('800 g'), { qtd: 800, unidade: 'g' })
    assert.deepEqual(lerEmbalagem('1kg'), { qtd: 1, unidade: 'kg' })
    assert.deepEqual(lerEmbalagem('1,5 L'), { qtd: 1.5, unidade: 'l' })
    assert.deepEqual(lerEmbalagem('500ml'), { qtd: 500, unidade: 'ml' })
    assert.deepEqual(lerEmbalagem('12 un'), { qtd: 12, unidade: 'un' })
    assert.deepEqual(lerEmbalagem('12'), { qtd: 12, unidade: 'un' })
    assert.deepEqual(lerEmbalagem('395 gr.'), { qtd: 395, unidade: 'g' })
  })
  it('recusa o que não entende', () => {
    assert.equal(lerEmbalagem(''), null)
    assert.equal(lerEmbalagem('pacote'), null)
    assert.equal(lerEmbalagem('0 g'), null)
    assert.equal(lerEmbalagem('2 caixas'), null)
  })
})

describe('formatarEmbalagem', () => {
  it('usa vírgula e L maiúsculo', () => {
    assert.equal(formatarEmbalagem({ qtd: 1.5, unidade: 'l' }), '1,5 L')
    assert.equal(formatarEmbalagem({ qtd: 800, unidade: 'g' }), '800 g')
  })
})

describe('ponto de milhar', () => {
  it('a tela mostra com ponto e lê de volta', () => {
    assert.equal(formatarEmbalagem({ qtd: 1500, unidade: 'ml' }), '1.500 ml')
    assert.deepEqual(lerEmbalagem('1.500 ml'), { qtd: 1500, unidade: 'ml' })
    assert.deepEqual(lerEmbalagem('1.000 un'), { qtd: 1000, unidade: 'un' })
  })
  it('em kg e L também; ponto que não é de milhar é recusado', () => {
    assert.deepEqual(lerEmbalagem('1.500 kg'), { qtd: 1500, unidade: 'kg' })
    for (const texto of ['1.5 L', '0.500 L', '1.50 kg', '1,2,3 g', '0,0001 g']) assert.equal(lerEmbalagem(texto), null, texto)
  })
})

describe('precoBase', () => {
  it('frango: 1 kg a R$ 20 e 800 g a R$ 18 → R$ 20/kg e R$ 22,50/kg', () => {
    assert.equal(precoBase(20_00, { qtd: 1, unidade: 'kg' }), 20_00)
    assert.equal(precoBase(18_00, { qtd: 800, unidade: 'g' }), 22_50)
  })
  it('g e kg têm a mesma base; g e L não', () => {
    assert.ok(mesmaBase({ qtd: 1, unidade: 'kg' }, { qtd: 800, unidade: 'g' }))
    assert.ok(!mesmaBase({ qtd: 1, unidade: 'l' }, { qtd: 800, unidade: 'g' }))
  })
})

describe('detectarReduflacao', () => {
  const kg = { qtd: 1, unidade: 'kg' } as const
  const g800 = { qtd: 800, unidade: 'g' } as const

  it('pacote encolheu e o preço ficou igual', () => {
    const r = detectarReduflacao({ preco: 20_00, embalagem: kg }, { preco: 20_00, embalagem: g800 })
    assert.ok(r)
    assert.equal(Math.round(r.percentual * 100), 25)
  })
  it('pacote encolheu e o preço caiu na mesma proporção: não é reduflação', () => {
    assert.equal(detectarReduflacao({ preco: 20_00, embalagem: kg }, { preco: 16_00, embalagem: g800 }), null)
  })
  it('pacote cresceu: não é reduflação', () => {
    assert.equal(detectarReduflacao({ preco: 18_00, embalagem: g800 }, { preco: 20_00, embalagem: kg }), null)
  })
  it('sem embalagem em uma das compras: não dá para saber', () => {
    assert.equal(detectarReduflacao({ preco: 20_00, embalagem: null }, { preco: 20_00, embalagem: g800 }), null)
  })
})

describe('precoNaEmbalagem', () => {
  it('leva o preço de 800 g para a embalagem habitual de 1 kg', () => {
    assert.equal(precoNaEmbalagem(18_00, { qtd: 800, unidade: 'g' }, { qtd: 1, unidade: 'kg' }), 22_50)
  })
  it('sem embalagem comparável, mantém o preço', () => {
    assert.equal(precoNaEmbalagem(18_00, null, { qtd: 1, unidade: 'kg' }), 18_00)
    assert.equal(precoNaEmbalagem(18_00, { qtd: 1, unidade: 'l' }, { qtd: 1, unidade: 'kg' }), 18_00)
  })
})

describe('unidades escritas', () => {
  it('por extenso, abreviadas, no plural e com ponto no fim', () => {
    const casos: Record<string, string[]> = {
      g: ['g', 'gr', 'grs', 'grama', 'gramas'],
      kg: ['kg', 'kgs', 'quilo', 'quilos', 'KG'],
      ml: ['ml', 'mL'],
      l: ['l', 'lt', 'lts', 'litro', 'litros'],
      un: ['un', 'und', 'unid', 'unidade', 'unidades', 'u'],
    }
    for (const [unidade, escritas] of Object.entries(casos)) {
      for (const e of escritas) assert.deepEqual(lerEmbalagem(`2 ${e}.`), { qtd: 2, unidade }, e)
    }
  })
  it('texto a mais, vazio ou sem número não é embalagem', () => {
    for (const texto of ['pacote 800 g', '800 g cada', 'g', '', null, undefined]) assert.equal(lerEmbalagem(texto), null, String(texto))
    assert.equal(formatarEmbalagem(null), '')
  })
  it('g e kg comparam por kg; ml e L, por litro; un, por unidade', () => {
    assert.deepEqual((['g', 'kg', 'ml', 'l', 'un'] as const).map((u) => rotuloBase(baseDe(u))), ['/kg', '/kg', '/L', '/L', '/un'])
  })
  it('colunas do banco: só com quantidade e unidade há embalagem', () => {
    assert.deepEqual(embalagemDe(800, 'g'), { qtd: 800, unidade: 'g' })
    assert.deepEqual([embalagemDe(null, null), embalagemDe(800, null), embalagemDe(null, 'g')], [null, null, null])
  })
  it('sem uma das embalagens, ou de outra base, o preço não é convertido', () => {
    const [g800, l1] = [{ qtd: 800, unidade: 'g' as const }, { qtd: 1, unidade: 'l' as const }]
    assert.deepEqual([precoNaEmbalagem(500, null, g800), precoNaEmbalagem(500, g800, null), precoNaEmbalagem(500, l1, g800)], [500, 500, 500])
    assert.deepEqual([mesmaBase(null, g800), mesmaBase(g800, null), mesmaBase(null, null)], [false, false, false])
  })
  it('reduflação: 1% exato conta; mesmo tamanho, sem embalagem ou sem preço antes, não', () => {
    const e = (qtd: number) => ({ qtd, unidade: 'g' as const })
    const r = (antes: number, de: ReturnType<typeof e> | null, depois: number, para: ReturnType<typeof e> | null) =>
      detectarReduflacao({ preco: antes, embalagem: de }, { preco: depois, embalagem: para })
    assert.equal(r(1000, e(1000), 505, e(500))?.percentual, 0.01)
    assert.equal(r(1000, e(1000), 504, e(500)), null)
    assert.equal(r(1000, e(1000), 2000, e(1000)), null)
    assert.equal(r(0, e(1000), 500, e(500)), null)
    assert.deepEqual([r(1000, null, 900, e(500)), r(1000, e(1000), 900, null)], [null, null])
  })
})
