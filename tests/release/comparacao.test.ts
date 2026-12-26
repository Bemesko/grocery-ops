// As regras de shared/utils dão o mesmo resultado que na última release, com entradas sorteadas. Pega a
// refatoração que muda uma conta sem querer, mesmo que os testes dela tenham mudado junto.
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import * as fc from 'fast-check'
import type { ItemResumo } from '../../shared/types/api.ts'
import * as g from '../apoio/geradores-compras.ts'
import { centavos, cenario, diaPreferido, mes, montar } from '../apoio/geradores.ts'
import { mudancas, type Mudanca } from './mudancas.ts'
import { regrasDaRelease, regrasDeAgora, tagDaRelease, type Regras } from './versoes.ts'

/** Semente fixa: o mesmo código dá sempre o mesmo resultado no CI. */
const SEMENTE = 20_261_226
const EXECUCOES = Number(process.env.FC_NUM_RUNS) || 300

interface Caso {
  entrada: fc.Arbitrary<unknown>
  rodar: (r: Regras, entrada: never) => unknown
}
const caso = <T>(entrada: fc.Arbitrary<T>, rodar: (r: Regras, entrada: T) => unknown): Caso => ({ entrada, rodar })

const periodo = fc.oneof(mes, fc.constantFrom('2026-T1', '2026-T4', '2027-S1', '2027-S2', '2028'))
const n = fc.integer({ min: -30, max: 30 })
const doisDias = fc.tuple(g.dia, g.dia)
const embalagens = fc.tuple(g.embalagem, g.embalagem)
const comPreco = fc.record({ preco: centavos(20_000), embalagem: fc.option(g.embalagem, { nil: null }) })
const recarga = cenario.filter((c) => c.mensais.length > 0).map((c) => ({ ...c, r: c.mensais[0]! }))
const plano = cenario.map((c) => ({ saldo: c.saldo, ...montar(c) }))
const chave = fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 44, maxLength: 44 }).map((d) => d.join(''))
const nota = fc.record({ linhas: g.linhasDaNota, anotados: g.anotados, desconto: fc.nat(5_000), cheio: fc.option(centavos(20_000), { nil: null }) })
const refs = fc.record({ precos: g.precos, mercado: g.mercadoId, qtd: g.quantidade, preco: centavos(20_000), emb: fc.option(g.embalagem, { nil: null }), variante: fc.option(g.nome, { nil: null }) })
/** Os preços por unidade no formato de agora e, junto, no da v1.0.0 (um preço por mercado, sem dizer a unidade). */
const porMercado = (precos: ItemResumo['precos']) =>
  Object.fromEntries(Object.entries(precos).flatMap(([m, { un }]) => (un ? [[m, { ...un, un }]] : [])))
const historico = fc.record({
  compras: fc.array(fc.record({ dia: g.dia, quantidade: g.quantidade }), { maxLength: 8 }),
  antecedencias: fc.array(fc.integer({ min: -2, max: 20 }), { maxLength: 4 }),
  hoje: fc.constant('2029-01-10'),
})
const NOMES_DOS_MERCADOS = new Map(g.MERCADOS.map((m) => [m.id, m.nome]))

/** Como chamar cada função exportada por shared/utils. Função nova entra aqui. */
const casos: Record<string, Caso> = {
  // datas e periodos
  hojeSP: caso(g.instante, (r, i) => r.hojeSP(new Date(i))),
  somarDias: caso(fc.tuple(g.dia, n), (r, [d, x]) => r.somarDias(d, x)),
  diasEntre: caso(doisDias, (r, [a, b]) => r.diasEntre(a, b)),
  ultimoDiaDoMes: caso(g.dia, (r, d) => r.ultimoDiaDoMes(d)),
  diaDaSemana: caso(g.dia, (r, d) => r.diaDaSemana(d)),
  meioDiaSP: caso(g.dia, (r, d) => r.meioDiaSP(d)),
  inicioDoDiaSP: caso(g.dia, (r, d) => r.inicioDoDiaSP(d)),
  validarDia: caso(fc.oneof(g.dia, fc.constantFrom('2026-02-30', '2026-13-01', '', 'x', null, 3)), (r, d) => r.validarDia(d)),
  semanaDaCompra: caso(g.dia, (r, d) => r.semanaDaCompra(d)),
  diaPreferidoDa: caso(fc.tuple(g.dia, diaPreferido), (r, [d, p]) => r.diaPreferidoDa(r.semanaDaCompra(d), p)),
  diasDaIdaAtrasada: caso(fc.tuple(mes, diaPreferido), (r, [m, p]) => r.diasDaIdaAtrasada(m, p)),
  semanasDoCiclo: caso(fc.tuple(mes, diaPreferido, fc.boolean()), (r, [m, p, a]) => r.semanasDoCiclo(m, p, a)),
  semanaEfetiva: caso(fc.tuple(g.dia, diaPreferido, fc.boolean()), (r, [d, p, a]) => r.semanaEfetiva(d, p, a)),
  tipoDoPeriodo: caso(fc.oneof(periodo, fc.constantFrom('2026-T5', '2026-00', 'x')), (r, p) => r.tipoDoPeriodo(p)),
  somarMeses: caso(fc.tuple(mes, n), (r, [m, x]) => r.somarMeses(m, x)),
  primeiroMes: caso(periodo, (r, p) => r.primeiroMes(p)),
  mesesDoPeriodo: caso(periodo, (r, p) => r.mesesDoPeriodo(p)),
  limitesDoPeriodo: caso(periodo, (r, p) => r.limitesDoPeriodo(p)),
  somarPeriodos: caso(fc.tuple(periodo, n), (r, [p, x]) => r.somarPeriodos(p, x)),
  periodoDoMes: caso(fc.tuple(mes, fc.constantFrom('mes', 'trimestre', 'semestre', 'ano')), (r, [m, t]) => r.periodoDoMes(m, t)),

  // recargas, reserva e budget
  diaNoMes: caso(fc.tuple(mes, fc.integer({ min: 1, max: 31 })), (r, [m, d]) => r.diaNoMes(m, d)),
  ocorrencias: caso(fc.tuple(recarga, fc.boolean()), (r, [c, semFim]) => r.ocorrencias({ ...c.r, ate: c.hoje }, `${c.mes}-01`, '2029-03-31', semFim)),
  proximaRecarga: caso(recarga, (r, c) => r.proximaRecarga(c.r, c.hoje)),
  idaDa: caso(fc.tuple(mes, diaPreferido), (r, [m, p]) => r.semanasDoCiclo(m, p, true).map(r.idaDa)),
  semanaDaEntrada: caso(cenario, (r, c) => r.planoDoMes(c.mes, c.p, c).entradas.map((e) => r.semanaDaEntrada(r.semanasDoCiclo(c.mes, c.p), e, c.hoje))),
  somarEntradas: caso(cenario, (r, c) => r.somarEntradas(c.extras)),
  semanasNoHorizonte: caso(plano, (r, p) => r.semanasNoHorizonte(p.plano[0]!.ida, p.plano.slice(1))),
  orcamentoDaSemana: caso(fc.tuple(centavos(), fc.array(fc.integer({ min: -50_000, max: 100_000 }), { maxLength: 6 })), (r, [s, e]) => r.orcamentoDaSemana(s, e)),
  orcamentoNoPlano: caso(plano, (r, p) => r.orcamentoNoPlano(p.saldo, p.plano[0]!.ida, p.plano.slice(1))),
  simularSemanas: caso(plano, (r, p) => r.simularSemanas(p.saldo, p.plano)),
  entradaDaExtra: caso(fc.tuple(g.instante, centavos()), (r, [em, valor]) => r.entradaDaExtra({ id: 1, nome: 'Extra', valor, em: new Date(em) })),
  reservaDoMes: caso(cenario, (r, c) => r.reservaDoMes(c.reservas, c.mes)),
  restanteDaReserva: caso(fc.tuple(centavos(), centavos()), (r, [a, b]) => r.restanteDaReserva(a, b)),
  entradasDaReserva: caso(cenario, (r, c) => r.entradasDaReserva(c.reservas, c.hoje, '2029-03-31')),
  resumoRecente: caso(fc.tuple(fc.array(fc.record({ mes, total: fc.nat(90_000) }), { maxLength: 12 }), mes), (r, [p, m]) => r.resumoRecente(p, m)),
  projetarBudget: caso(fc.tuple(plano, fc.nat(300_000)), (r, [p, compra]) => r.projetarBudget(p.base, compra)),
  planoDoMes: caso(cenario, (r, c) => r.planoDoMes(c.mes, c.p, c)),
  planoDasSemanas: caso(cenario, (r, c) => r.planoDasSemanas(r.semanasDoCiclo(c.mes, c.p, c.idaAtrasada), r.planoDoMes(c.mes, c.p, c).entradas, c.hoje)),
  saldoDaSemana: caso(cenario, (r, c) => {
    const { entradas } = r.planoDoMes(c.mes, c.p, c)
    return r.saldoDaSemana(c.saldo, c.pago, r.planoDasSemanas(r.semanasDoCiclo(c.mes, c.p), entradas, c.hoje), entradas, 1, c.hoje)
  }),
  evolucaoSemanas: caso(cenario, (r, c) => {
    const semanas = r.semanasDoCiclo(c.mes, c.p, c.idaAtrasada)
    return r.evolucaoSemanas(semanas, new Map(semanas.map((s, i) => [s.segunda, c.gastos[i] ?? 0])), c.saldo, c.hoje, r.planoDoMes(c.mes, c.p, c))
  }),

  // texto, busca e nomes
  normalizarNome: caso(g.nomeDigitado, (r, x) => r.normalizarNome(x)),
  limparNome: caso(g.nomeDigitado, (r, x) => r.limparNome(x)),
  parseNumero: caso(g.textoDeNumero, (r, x) => r.parseNumero(x)),
  parseDinheiro: caso(g.textoDeNumero, (r, x) => r.parseDinheiro(x)),
  quantidadeDoTexto: caso(fc.tuple(g.textoDeNumero, g.unidade), (r, [x, u]) => r.quantidadeDoTexto(x, u)),
  definirOcultarDinheiro: caso(centavos(), (r, x) => {
    r.definirOcultarDinheiro(() => true)
    const oculto = r.formatarDinheiro(x)
    r.definirOcultarDinheiro(() => false)
    return [oculto, r.formatarDinheiro(x)]
  }),
  formatarDinheiro: caso(fc.option(fc.integer({ min: -300_000, max: 300_000 })), (r, x) => r.formatarDinheiro(x)),
  dinheiroParaCampo: caso(fc.option(centavos()), (r, x) => r.dinheiroParaCampo(x)),
  formatarQuantidade: caso(fc.tuple(g.quantidade, g.unidade), (r, [q, u]) => r.formatarQuantidade(q, u)),
  formatarDesde: caso(fc.tuple(g.instante, fc.integer({ min: -2, max: 60 })), (r, [i, d]) => r.formatarDesde(i, r.somarDias(r.hojeSP(new Date(i)), d))),
  formatarConteudo: caso(fc.record({ qtd: g.quantidade, base: fc.constantFrom('kg' as const, 'l' as const) }), (r, c) => r.formatarConteudo(c)),
  formatarPercentual: caso(fc.tuple(fc.integer({ min: -2000, max: 2000 }), fc.nat(2)), (r, [x, casas]) => r.formatarPercentual(x / 1000, casas)),
  totalItem: caso(fc.tuple(g.quantidade, g.preco), (r, [q, p]) => r.totalItem(q, p)),
  formatarDigitos: caso(fc.tuple(g.textoDeNumero, fc.constantFrom(2, 3)), (r, [x, casas]) => r.formatarDigitos(x, casas)),
  similaridade: caso(fc.tuple(g.nomeDigitado, g.nomeDigitado), (r, [a, b]) => r.similaridade(a, b)),
  buscarItens: caso(fc.tuple(g.itens, g.nomeDigitado), (r, [is, q]) => r.buscarItens(is, q)),
  possiveisDuplicados: caso(g.itens, (r, is) => r.possiveisDuplicados(is)),
  itemParaTexto: caso(fc.tuple(g.itens, g.nomeDigitado), (r, [is, q]) => r.itemParaTexto(q, is)),

  // embalagem, estimativas e comparação
  lerEmbalagem: caso(g.textoDeEmbalagem, (r, x) => r.lerEmbalagem(x)),
  formatarEmbalagem: caso(g.embalagem, (r, e) => r.formatarEmbalagem(e)),
  lerUnidade: caso(g.textoDeEmbalagem, (r, x) => r.lerUnidade(x.replace(/[^a-z]/gi, ''))),
  baseDe: caso(g.embalagem, (r, e) => r.baseDe(e.unidade)),
  conteudoBase: caso(g.embalagem, (r, e) => r.conteudoBase(e)),
  precoBase: caso(fc.tuple(centavos(20_000), g.embalagem), (r, [p, e]) => r.precoBase(p, e)),
  rotuloBase: caso(g.embalagem, (r, e) => r.rotuloBase(r.baseDe(e.unidade))),
  mesmaBase: caso(embalagens, (r, [a, b]) => r.mesmaBase(a, b)),
  mesmoConteudo: caso(embalagens, (r, [a, b]) => r.mesmoConteudo(a, b)),
  detectarReduflacao: caso(fc.tuple(comPreco, comPreco), (r, [a, b]) => r.detectarReduflacao(a, b)),
  embalagemDe: caso(fc.option(g.embalagem), (r, e) => r.embalagemDe(e?.qtd, e?.unidade)),
  precoNaEmbalagem: caso(fc.tuple(comPreco, fc.option(g.embalagem)), (r, [a, b]) => r.precoNaEmbalagem(a.preco, a.embalagem, b)),
  referenciasDoItem: caso(refs, (r, x) => r.referenciasDoItem(porMercado(x.precos), 'un')),
  naUnidade: caso(refs, (r, x) => r.naUnidade(r.referenciasDoItem(x.precos, 'kg'), 'un')),
  quantidadeEstimada: caso(fc.tuple(fc.option(g.textoDeNumero), fc.option(g.quantidade), g.unidade), (r, [t, ultima, u]) => r.quantidadeEstimada(t, ultima, u)),
  referenciaPara: caso(refs, (r, x) => r.referenciaPara(r.referenciasDoItem(porMercado(x.precos), 'un'), x.mercado)?.mercadoId),
  estimarPorMercado: caso(refs, (r, x) => r.estimarPorMercado(r.referenciasDoItem(porMercado(x.precos), 'un'), x.qtd, x.emb)),
  estimarNoMercado: caso(refs, (r, x) => r.estimarNoMercado(r.referenciasDoItem(porMercado(x.precos), 'un'), x.mercado, x.qtd, x.emb)),
  variacaoDePreco: caso(refs, (r, x) => r.variacaoDePreco(r.referenciasDoItem(porMercado(x.precos), 'un'), NOMES_DOS_MERCADOS, x.mercado, x.preco, x.emb, x.variante)),
  compararMercados: caso(g.itens, (r, is) => r.compararMercados(is.map((i) => r.estimarPorMercado(r.referenciasDoItem(porMercado(i.precos), 'un'), 1, i.embalagem)), g.MERCADOS)),

  // nota fiscal
  digitoChave: caso(chave, (r, c) => r.digitoChave(c.slice(0, 43))),
  lerChave: caso(chave, (r, c) => {
    const valida = `42${c.slice(2, 4)}0${c.slice(5, 20)}65${c.slice(22, 43)}`
    return [r.lerChave(c), r.lerChave(`${valida}${r.digitoChave(valida)}`)]
  }),
  formatarChave: caso(chave, (r, c) => r.formatarChave(c)),
  formatarCnpj: caso(chave, (r, c) => r.formatarCnpj(c.slice(0, 14))),
  urlNfceDoTexto: caso(fc.tuple(chave, fc.constantFrom('sat.sef.sc.gov.br', 'exemplo.com'), fc.constantFrom('', 'Nota ')), (r, [c, host, antes]) => r.urlNfceDoTexto(`${antes}http://${host}/nfce/consulta?p=${c}|2|1#x fim`)),
  ehLinkDoQr: caso(fc.tuple(chave, fc.constantFrom('p', 'rq')), (r, [c, q]) => r.ehLinkDoQr(`https://sat.sef.sc.gov.br/nfce/consulta?${q}=${c}`)),
  pagoNaLinha: caso(nota, (r, x) => x.linhas.map(r.pagoNaLinha)),
  palavrasDaDescricao: caso(nota, (r, x) => x.linhas.map((l) => r.palavrasDaDescricao(l.descricao))),
  embalagemDaDescricao: caso(nota, (r, x) => x.linhas.map((l) => r.embalagemDaDescricao(l.descricao))),
  nomeDaDescricao: caso(nota, (r, x) => x.linhas.map((l) => r.nomeDaDescricao(l.descricao))),
  unidadeDaNota: caso(nota, (r, x) => x.linhas.map((l) => r.unidadeDaNota(l.unidade))),
  pontuar: caso(nota, (r, x) => x.linhas.flatMap((l) => x.anotados.map((a) => r.pontuar(l, a)))),
  casarNota: caso(nota, (r, x) => r.casarNota(x.linhas, x.anotados, new Map([['1', 1], ['2', 2]]))),
  precoConferido: caso(nota, (r, x) => x.linhas.map((l) => r.precoConferido(l, x.cheio))),
  descontosPelosAnotados: caso(nota, (r, x) => r.descontosPelosAnotados(x.linhas, (ordem) => x.anotados[ordem - 1] ?? null, x.desconto)),
  consolidarLinhas: caso(nota, (r, x) => r.consolidarLinhas(x.linhas, x.cheio)),

  // recompra
  mediana: caso(fc.array(g.quantidade, { minLength: 1, maxLength: 8 }), (r, v) => r.mediana(v)),
  quantidadesComparaveis: caso(fc.array(fc.record({ quantidade: g.quantidade, embalagem: fc.option(g.embalagem, { nil: null }) }), { maxLength: 4 }), (r, l) => r.quantidadesComparaveis(l)),
  comprasComparaveis: caso(fc.array(fc.record({ dia: g.dia, unidade: g.unidade, quantidade: g.quantidade, embalagem: fc.option(g.embalagem, { nil: null }) }), { maxLength: 6 }), (r, l) => r.comprasComparaveis(l)),
  preverRecompra: caso(historico, (r, h) => r.preverRecompra(h)),
  precisaSugerir: caso(fc.tuple(historico, n), (r, [h, x]) => {
    const p = r.preverRecompra(h)
    return p && r.precisaSugerir({ ...p, diasDesde: Math.abs(x) }, r.somarDias(p.ultimaCompra, Math.abs(x) + 3))
  }),
  urgencia: caso(historico, (r, h) => {
    const p = r.preverRecompra(h)
    return p && r.urgencia(p)
  }),
  adiarAte: caso(fc.tuple(g.dia, g.quantidade), (r, [d, q]) => r.adiarAte(d, q * 3)),
  proximaIda: caso(fc.tuple(g.dia, diaPreferido), (r, [d, p]) => r.proximaIda(d, p)),
  idaDoHorizonte: caso(fc.tuple(g.dia, diaPreferido, fc.constantFrom('proxima' as const, 'seguinte' as const)), (r, [d, p, h]) => r.idaDoHorizonte(d, p, h)),

  // celular sem conexão
  aoRecusar: caso(fc.tuple(g.fotoEFila, fc.constantFrom(400, 404, 409, 422)), (r, [x, status]) => x.fila.map((op) => r.aoRecusar(op, { status }))),
  comEncerradas: caso(g.fotoEFila, (r, x) => r.comEncerradas(x.fila)),
  mudamItens: caso(g.fotoEFila, (r, x) => r.mudamItens(x.foto, x.fila)),
  projetar: caso(g.fotoEFila, (r, x) => r.projetar(x.foto, x.fila)),
}

interface Diferenca {
  entrada: unknown
  agora: unknown
  antes: unknown
}

/** Erro também é resultado: as duas versões têm de falhar igual. */
function resultado(c: Caso, r: Regras, entrada: unknown): unknown {
  try {
    return c.rodar(r, structuredClone(entrada) as never)
  } catch (e) {
    return { erro: (e as Error).message }
  }
}

/** A menor entrada em que as duas versões discordam. */
async function diferenca(c: Caso, agora: Regras, antes: Regras): Promise<Diferenca | null> {
  // O fast-check vai diminuindo a entrada enquanto ela falha: a última que falhou é a menor.
  const falhas: unknown[] = []
  const iguais = fc.property(c.entrada, (x) => {
    const ok = isDeepStrictEqual(resultado(c, agora, x), resultado(c, antes, x))
    if (!ok) falhas.push(x)
    return ok
  })
  try {
    await fc.assert(iguais, { seed: SEMENTE, numRuns: EXECUCOES })
  } catch (e) {
    if (!falhas.length) throw e
  }
  if (!falhas.length) return null
  const entrada = falhas.at(-1)
  return { entrada, agora: resultado(c, agora, entrada), antes: resultado(c, antes, entrada) }
}

const COMO = `Conserte o código, ou declare em tests/release/mudancas.ts a mudança que foi pedida.`

/** null = tudo certo; senão, o que dizer. */
function conferirMudanca(funcao: string, d: Diferenca | null, tag: string, declaradas: Mudanca[]): string | null {
  const declarada = declaradas.find((m) => m.funcao === funcao)
  if (declarada && declarada.tag !== tag) return `${funcao}: a mudança declarada é da ${declarada.tag}, e a última release é a ${tag}. Tire a entrada.`
  if (declarada && !d) return `${funcao}: está em mudancas.ts, mas dá o mesmo resultado que na ${tag}. Tire a entrada.`
  if (declarada || !d) return null
  const ver = (v: unknown) => JSON.stringify(v, (_, x) => (x instanceof Map ? [...x] : x))
  return `${funcao}: o resultado mudou desde a ${tag}.\n  entrada: ${ver(d.entrada)}\n  antes: ${ver(d.antes)}\n  agora: ${ver(d.agora)}\n${COMO}`
}

let agora: Regras
let antes: Regras
before(async () => {
  agora = await regrasDeAgora()
  antes = await regrasDaRelease()
})
const funcoes = (r: Regras) => Object.entries(r).filter(([, v]) => typeof v === 'function').map(([k]) => k)

describe('comparação com a última release', () => {
  it('toda função de shared/utils tem um caso, e todo caso tem uma função', () => {
    assert.deepEqual(Object.keys(casos).sort(), funcoes(agora).sort())
  })

  it('nenhuma constante mudou', () => {
    const constantes = (r: Regras) => Object.fromEntries(Object.entries(r).filter(([k, v]) => typeof v !== 'function' && k in antes))
    const mudou = Object.entries(constantes(agora)).filter(([k, v]) => !isDeepStrictEqual(v, (antes as Record<string, unknown>)[k]))
    for (const [k, v] of mudou) {
      const erro = conferirMudanca(k, { entrada: k, agora: v, antes: (antes as Record<string, unknown>)[k] }, tagDaRelease(), mudancas)
      if (erro) assert.fail(erro)
    }
  })

  it('as mudanças declaradas são de algo que existe', () => {
    const nomes = Object.keys(agora)
    assert.deepEqual(mudancas.filter((m) => !nomes.includes(m.funcao) || !m.motivo.trim() || !m.pedido.trim()), [])
  })

  for (const [funcao, c] of Object.entries(casos)) {
    it(funcao, async () => {
      const nova = !(funcao in antes)
      const erro = conferirMudanca(funcao, nova ? null : await diferenca(c, agora, antes), tagDaRelease(), mudancas)
      if (erro) assert.fail(erro)
    })
  }
})

describe('a própria comparação', () => {
  const m: Mudanca = { funcao: 'f', motivo: 'x', pedido: '#1', tag: 'v1' }
  const d: Diferenca = { entrada: 1, agora: 2, antes: 3 }

  it('acha uma diferença rara e mostra a menor entrada', async () => {
    const c = caso(fc.tuple(g.quantidade, centavos(20_000)), (r, [q, p]) => r.totalItem(q, p))
    const errada = { ...agora, totalItem: (q: number, p: number) => agora.totalItem(q, p) + (p > 15_000 ? 1 : 0) }
    const achada = await diferenca(c, errada, agora)
    assert.equal((achada!.entrada as [number, number])[1], 15_001)
    assert.equal(await diferenca(c, agora, agora), null)
  })

  it('caso ruim: não declarada, declarada para outra release e declarada à toa', () => {
    assert.match(conferirMudanca('f', d, 'v1', [])!, /mudou desde a v1/)
    assert.match(conferirMudanca('f', d, 'v2', [m])!, /Tire a entrada/)
    assert.match(conferirMudanca('f', null, 'v1', [m])!, /mesmo resultado/)
    assert.equal(conferirMudanca('f', d, 'v1', [m]), null)
    assert.equal(conferirMudanca('f', null, 'v1', []), null)
  })
})
