// Geradores do fast-check para itens, embalagens, notas, lista e carrinho. Os valores são do tipo que
// aparece no mercado: um contraexemplo daqui é um caso que pode acontecer.
import * as fc from 'fast-check'
import type { DadosLinha, ItemResumo, ListaItem, PorUnidade, PrecoReferencia } from '../../shared/types/api.ts'
import type { ItemAnotado } from '../../shared/utils/casamento.ts'
import { somarDias } from '../../shared/utils/datas.ts'
import type { Embalagem } from '../../shared/utils/embalagem.ts'
import type { LinhaNotaLida } from '../../shared/utils/notaFiscal.ts'
import type { Foto, Operacao, TipoOperacao } from '../../shared/utils/offline.ts'
import { centavos } from './geradores.ts'

export const dia = fc.integer({ min: 0, max: 1095 }).map((n) => somarDias('2026-01-01', n))
export const instante = fc.integer({ min: Date.UTC(2026, 0, 1), max: Date.UTC(2028, 11, 31) }).map((ms) => new Date(ms).toISOString())
/** Objeto comum, como os que vêm do JSON (o fast-check às vezes cria sem protótipo). */
const registro = <T>(campos: { [K in keyof T]: fc.Arbitrary<T[K]> }) => fc.record<T>(campos, { noNullPrototype: true })
const talvez = <T>(a: fc.Arbitrary<T>) => fc.option(a, { nil: null })

const PRODUTOS = ['Leite', 'Pão', 'Água', 'Café', 'Chá', 'Tomate', 'Tomates', 'Arroz', 'Maçã', 'Queijo', 'Coca']
const COMPLEMENTOS = ['integral', 'de forma', 'sem gás', 'com gás', 'fatiado', 'zero', 'de coco']
export const nome = fc
  .tuple(fc.constantFrom(...PRODUTOS), fc.array(fc.constantFrom(...COMPLEMENTOS), { maxLength: 2 }))
  .map(([p, c]) => [p, ...c].join(' '))
/** Nome como a pessoa digita: espaços a mais, maiúsculas, sem acento, uma letra errada. */
export const nomeDigitado = fc.oneof(
  nome,
  nome.map((n) => `  ${n.toUpperCase()} `),
  nome.map((n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(' ', '  ')),
  nome.map((n) => n.slice(0, -1)),
)

/** Tamanhos vendidos: g e ml inteiros; kg, L e un com até 3 casas. */
export const embalagem: fc.Arbitrary<Embalagem> = fc.oneof(
  registro({ qtd: fc.oneof(fc.integer({ min: 1, max: 5000 }), fc.constantFrom(500, 800, 900, 1000, 1500)), unidade: fc.constantFrom('g' as const, 'ml' as const) }),
  registro({ qtd: fc.integer({ min: 1, max: 20_000 }).map((n) => n / 1000), unidade: fc.constantFrom('kg' as const, 'l' as const) }),
  registro({ qtd: fc.integer({ min: 1, max: 60 }), unidade: fc.constant('un' as const) }),
)
export const unidade = fc.constantFrom('un' as const, 'kg' as const)
/** Preço: qualquer um, ou múltiplo de R$ 5,00, que com peso de 3 casas cai muito em meio centavo exato. */
export const preco = fc.oneof(centavos(20_000), fc.integer({ min: 1, max: 40 }).map((n) => n * 500))
/** Peso com 3 casas ou número inteiro de unidades. */
export const quantidade = fc.oneof(fc.integer({ min: 1, max: 24 }), fc.integer({ min: 1, max: 15_000 }).map((n) => n / 1000))
/** O que se escreve no campo de quantidade ou de dinheiro. */
export const textoDeNumero = fc.oneof(
  fc.constantFrom('', '2', '1,5 kg', '3 pacotes', '300 g', '1.500 g', '2 un', '1 L', 'R$ 10', '1.234,56', '4.59', '4,59', 'um', '0', '-3', '0,001'),
  fc.integer({ min: 0, max: 2_000_000 }).map((c) => (c / 100).toFixed(2).replace('.', ',')),
)
export const textoDeEmbalagem = fc.oneof(
  embalagem.map((e) => `${String(e.qtd).replace('.', ',')} ${e.unidade}`),
  embalagem.map((e) => `${e.qtd}${e.unidade.toUpperCase()}`),
  fc.constantFrom('', '12', '2 dúzias', '500 gramas', '1 litro', '12 unidades', 'pacote', '1.500 ml', '0 g'),
)

const descricao = fc.oneof(
  nome.map((n) => n.toUpperCase()),
  fc.constantFrom('LEITE INTEG TIROL 1L', 'AGUA MIN S/GAS 500ML', 'QJO MUSS FAT KG', 'PAO FORMA 500G', 'CAFE TRAD 250 G', 'REFRIG COCA ZERO 2L', 'TOMATE KG'),
)
/** Linhas de uma nota, na ordem dela. `desconto` desconhecido (null) vem da página simples. */
export const linhasDaNota: fc.Arbitrary<LinhaNotaLida[]> = fc
  .array(
    registro({
      codigo: talvez(fc.integer({ min: 1, max: 12 }).map(String)),
      descricao,
      quantidade,
      unidade: fc.constantFrom('UN', 'KG', 'PCT', 'kg'),
      unitario: centavos(10_000),
      parte: talvez(fc.integer({ min: 0, max: 100 })),
      ean: fc.constant(null),
    }),
    { minLength: 1, maxLength: 6 },
  )
  .map((ls) =>
    ls.map(({ parte, ...l }, i) => {
      const total = Math.round(l.quantidade * l.unitario)
      return { ...l, ordem: i + 1, total, desconto: parte === null ? null : Math.floor((total * parte) / 100) }
    }),
  )
export const anotados: fc.Arbitrary<ItemAnotado[]> = fc
  .array(
    registro({ nome, variante: talvez(nome), quantidade, precoUnitario: centavos(10_000), embalagem: talvez(embalagem) }),
    { maxLength: 6 },
  )
  .map((as) => as.map((a, i) => ({ ...a, id: 100 + i, itemId: i + 1 })))

export const precoReferencia: fc.Arbitrary<PrecoReferencia> = registro({
  preco, quantidade, variante: talvez(nome), data: dia, embalagem: talvez(embalagem),
})
export const MERCADOS = [{ id: 7, nome: 'Atacado' }, { id: 8, nome: 'Bairro' }, { id: 9, nome: 'Feira' }]
export const mercadoId = fc.constantFrom(...MERCADOS.map((m) => m.id))
/** Um valor em `un`, em `kg` ou nas duas. */
const porUnidade = <T>(a: fc.Arbitrary<T>): fc.Arbitrary<PorUnidade<T>> =>
  fc.oneof(a.map((un) => ({ un })), a.map((kg) => ({ kg })), fc.tuple(a, a).map(([un, kg]) => ({ un, kg })))
export const precos = fc.dictionary(mercadoId.map(String), porUnidade(precoReferencia), { maxKeys: 3, noNullPrototype: true })

/** Itens com ids 1, 2, 3… e nomes diferentes, como o banco exige. */
export const itens: fc.Arbitrary<ItemResumo[]> = fc
  .uniqueArray(
    registro({
      nome, unidade, precos, usos: fc.nat(20), compras: fc.nat(20), categoriaId: fc.integer({ min: 1, max: 3 }),
      aliases: fc.constant<string[]>([]), embalagem: talvez(embalagem), ultimaQuantidade: talvez(porUnidade(quantidade)),
    }),
    { minLength: 1, maxLength: 6, selector: (i) => i.nome.toLowerCase() },
  )
  .map((is) => is.map((i, n) => ({ ...i, id: n + 1 })))

export const dadosLinha: fc.Arbitrary<DadosLinha> = fc
  .record({
    unidade, quantidade, preco: talvez(preco), unidades: talvez(fc.integer({ min: 1, max: 9 })), precoCheio: talvez(centavos(30_000)),
    variante: talvez(nome), embalagem: talvez(embalagem), categoriaId: fc.integer({ min: 1, max: 3 }),
  })
  .map(({ preco: p, ...d }) => ({ ...d, precoUnitario: p, precoPendente: p === null }))

/** A foto que o servidor manda: itens, parte deles na lista, e uma compra em andamento ou não. */
export const foto: fc.Arbitrary<Foto> = fc
  .record({
    itens,
    naLista: fc.array(registro({ quantidade: talvez(textoDeNumero), prioritario: fc.boolean(), nestaIda: fc.boolean(), fora: fc.boolean() }), { minLength: 6, maxLength: 6 }),
    emCompra: fc.boolean(),
    mercado: fc.constantFrom(...MERCADOS),
    saldo: fc.nat(200_000),
  })
  .map(({ itens: is, naLista, emCompra, mercado, saldo }) => {
    const budget = {
      configurado: true, saldo, gastoPeriodo: 0, saldoInicioPeriodo: saldo, semana: '2026-12-21', inicio: '2026-12-23', fim: '2026-12-29',
      diaPreferido: '2026-12-25', proximas: [],
    }
    const lista = is.flatMap(({ id, nome: n, categoriaId, unidade: u }, i): ListaItem[] => {
      const { fora, ...l } = naLista[i]!
      if (fora) return []
      return [{ ...l, id: 50 + id, itemId: id, nome: n, categoriaId, unidade: u, variante: null, criadoEm: '2026-12-20T12:00:00Z', origem: 'app', estimativas: {}, porConteudo: [] }]
    })
    const compra = { id: 90, mercadoId: mercado.id, mercado: mercado.nome, status: 'em_andamento' as const, data: '2026-12-24', origem: 'app' as const, totalNota: null, total: 0, totalItens: 0 }
    return {
      em: '2026-12-24T12:00:00Z',
      lista: { itens: lista, mercados: MERCADOS, budget, compraAtual: emCompra ? { id: 90, mercadoId: mercado.id, mercado: mercado.nome } : null },
      atual: { compra: emCompra ? compra : null, itens: [], pendentes: [], budget },
      catalogo: { itens: is, categorias: [], proxima: [], seguinte: [] },
    }
  })

const TIPOS: TipoOperacao[] = [
  'lista.adicionar', 'lista.alterar', 'lista.remover', 'lista.comprado', 'lista.selecionar', 'compra.comecar', 'compra.registrar',
  'compra.registrar', 'compra.corrigir', 'compra.tirar', 'compra.finalizar', 'compra.cancelar',
]
/** Uma fila sobre a foto, na ordem em que uma pessoa mexeria: a compra é a da foto ou a que a fila começou. */
export const fila = (f: Foto): fc.Arbitrary<Operacao[]> =>
  fc
    .array(
      registro({
        tipo: fc.constantFrom(...TIPOS), qual: fc.nat(20), dados: dadosLinha, texto: textoDeNumero, novo: nome, criar: fc.boolean(), mercado: mercadoId,
        modo: fc.constantFrom('todos', 'nenhum', 'prioritarios'), sim: fc.boolean(), nota: talvez(centavos()),
      }),
      { maxLength: 12 },
    )
    .map((passos) => {
      let compra: Operacao['compra'] = f.atual.compra?.id
      const linhas: string[] = []
      const escolher = <T>(de: T[], n: number): T | undefined => de[n % (de.length || 1)]
      return passos.flatMap(({ tipo, ...p }, i): Operacao[] => {
        const op: Operacao = { id: `op${i}`, tipo, em: `2026-12-24T15:${String(i).padStart(2, '0')}:00.000Z`, local: -2 * (i + 1) }
        const itemId = escolher(f.catalogo.itens, p.qual)!.id
        const daLista = escolher(f.lista.itens, p.qual)?.id
        const linha = escolher(linhas, p.qual)
        const doItem = p.criar ? { nome: p.novo, categoriaId: p.dados.categoriaId } : { itemId }
        switch (tipo) {
          case 'lista.adicionar':
            return [{ ...op, corpo: { ...doItem, quantidade: p.texto, prioritario: p.sim } }]
          case 'lista.alterar':
            return daLista ? [{ ...op, alvo: daLista, corpo: p.sim ? { quantidade: p.texto } : { prioritario: true } }] : []
          case 'lista.remover':
          case 'lista.comprado':
            return daLista ? [{ ...op, alvo: daLista }] : []
          case 'lista.selecionar':
            return [{ ...op, corpo: { modo: p.modo } }]
          case 'compra.comecar':
            if (compra) return []
            compra = { op: op.id }
            return [{ ...op, corpo: { mercadoId: p.mercado, levarTudo: p.sim } }]
          case 'compra.registrar':
            if (!compra) return []
            linhas.push(op.id)
            return [{ ...op, compra, corpo: { ...p.dados, ...doItem } }]
          case 'compra.corrigir':
          case 'compra.tirar':
            return compra && linha ? [{ ...op, compra, alvo: { op: linha }, corpo: tipo === 'compra.corrigir' ? { ...p.dados } : undefined }] : []
          default: {
            if (!compra) return []
            const fim = { ...op, compra, corpo: { totalNota: p.nota } }
            compra = undefined
            linhas.length = 0
            return [fim]
          }
        }
      })
    })
export const fotoEFila = foto.chain((f) => fila(f).map((ops) => ({ foto: f, fila: ops })))
