// Sugestões ao digitar: nome e outros nomes (aliases).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buscarItens, possiveisDuplicados } from '../shared/utils/busca.ts'

const itens = [
  { nome: 'Aipim', aliases: ['Mandioca'] },
  { nome: 'Mamão', aliases: [] },
  { nome: 'Manteiga', aliases: [] },
]

describe('buscarItens', () => {
  it('acha pelo começo do nome, sem acento, antes dos parecidos', () => {
    assert.equal(buscarItens(itens, 'mam')[0]?.nome, 'Mamão')
  })

  it('acha pelo outro nome', () => {
    assert.equal(buscarItens(itens, 'mandi')[0]?.nome, 'Aipim')
  })

  it('o nome do item vem antes de um outro nome parecido', () => {
    const r = buscarItens([...itens, { nome: 'Mandioquinha', aliases: [] }], 'mandio').map((i) => i.nome)
    assert.equal(r[0], 'Mandioquinha')
  })
})

describe('ordem das sugestões', () => {
  const nomes = (lista: { nome: string; usos?: number; aliases?: string[] }[], consulta: string) => buscarItens(lista, consulta).map((i) => i.nome)
  const n = (...ns: string[]) => ns.map((nome) => ({ nome }))

  it('igual, começo do nome, começo de uma palavra, no meio e, por fim, parecido', () => {
    assert.deepEqual(nomes(n('Pan', 'Empanado', 'Doce de pão', 'Pão de forma', 'Pão', 'Leite'), 'pao'), ['Pão', 'Pão de forma', 'Doce de pão', 'Pan'])
    assert.deepEqual(nomes(n('Requeijão', 'Pão de queijo', 'Queijo prato'), 'queij'), ['Queijo prato', 'Pão de queijo', 'Requeijão'])
  })
  it('acha com erro de digitação, no nome inteiro, no começo e numa palavra', () => {
    assert.deepEqual(nomes(n('Leite', 'Tapioca'), 'tapioka'), ['Tapioca'])
    assert.deepEqual(nomes(n('Leite', 'Detergente neutro'), 'detergemte'), ['Detergente neutro'])
    assert.deepEqual(nomes(n('Leite', 'Queijo mussarela'), 'musarela'), ['Queijo mussarela'])
  })
  it('com menos de 3 letras não adivinha; sem texto ou sem nada parecido, nada', () => {
    assert.deepEqual(nomes(n('Alho'), 'ax'), [])
    assert.deepEqual(nomes(n('Alho'), '  '), [])
    assert.deepEqual(nomes(n('Alho', 'Leite'), 'xyzw'), [])
    // 3 de 5 letras certas é o mínimo; 2 de 4 é pouco.
    assert.deepEqual(nomes(n('Arroz'), 'arrxx'), ['Arroz'])
    assert.deepEqual(nomes(n('Alho'), 'alxx'), [])
    assert.deepEqual(nomes(n('Sal'), 'sol'), ['Sal'])
  })
  it('empate: o mais usado primeiro; no máximo 6', () => {
    assert.deepEqual(nomes([{ nome: 'Leite A' }, { nome: 'Leite B', usos: 2 }, { nome: 'Leite C', usos: 9 }], 'leite'), ['Leite C', 'Leite B', 'Leite A'])
    assert.equal(nomes(n(...'ABCDEFGH'.split('').map((l) => `Leite ${l}`)), 'leite').length, 6)
  })
})

describe('possiveisDuplicados', () => {
  const pares = (...nomes: string[]) => possiveisDuplicados(nomes.map((nome, id) => ({ id, nome }))).map(({ a, b }) => `${a.nome} × ${b.nome}`)

  it('acha acento, plural e ligação a mais, do mais parecido para o menos', () => {
    assert.deepEqual(pares('Tomate', 'Pão de forma', 'Arroz', 'Tomates', 'Pao forma'), ['Pão de forma × Pao forma', 'Tomate × Tomates'])
    for (const ligacao of ['de', 'da', 'do', 'das', 'dos', 'com', 'e']) assert.equal(pares(`Suco ${ligacao} uva`, 'Suco uva').length, 1, ligacao)
  })
  it('não junta nomes diferentes, de tamanhos distantes ou curtos demais', () => {
    assert.deepEqual(pares('Leite', 'Leite integral'), [])
    assert.deepEqual(pares('Banana', 'Tomate', 'Alho'), [])
    assert.deepEqual(pares('Pá', 'Pa'), [])
    assert.deepEqual(pares('Sal', 'Sál'), ['Sal × Sál'])
  })
  it('o mínimo de semelhança conta como parecido', () => {
    // 3 de 4 letras iguais = 0,75.
    assert.equal(pares('Bolo', 'Bola').length, 1)
  })
})
