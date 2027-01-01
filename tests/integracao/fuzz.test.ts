// Integração: qualquer pedido, em qualquer rota, em qualquer ordem. O app pode recusar (4xx), mas nunca quebrar
// (5xx), nunca responder fora do contrato e nunca deixar o banco num estado proibido (tests/apoio/invariantes.ts).
// As rotas vêm da pasta server/api: rota nova entra sozinha. Os campos conhecidos estão em CAMPOS.
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import * as fc from 'fast-check'
import { hojeSP, somarDias } from '../../shared/utils/datas.ts'
import { iniciarAmbiente, type Ambiente } from '../apoio/ambiente.ts'
import { execucoes } from '../apoio/geradores.ts'
import { LEITURAS, rotas } from '../apoio/rotas.ts'
import { LINKS } from '../apoio/sefaz-falsa.ts'

let amb: Ambiente
before(async () => {
  amb = await iniciarAmbiente()
})
after(() => amb.encerrar())

const hoje = hojeSP()
const id = fc.integer({ min: 1, max: 4 })
const nome = fc.constantFrom('Arroz', 'arroz branco', 'Leite', 'Manga', 'Pão', 'Mercado A', 'Mercado B')
const valor = fc.integer({ min: 0, max: 5_000 })
const data = fc.integer({ min: -70, max: 1 }).map((n) => somarDias(hoje, n))
const embalagem = fc.oneof(fc.constantFrom<unknown>('500 g', '1 L', null), fc.constant({ qtd: 0.5, unidade: 'kg' }))
const CSV = 'data,mercado,item,categoria,unidade,quantidade,preco_unitario\n'
const conteudo = fc
  .array(fc.tuple(data, nome, nome, fc.constantFrom('un', 'kg'), fc.integer({ min: 1, max: 9 }), valor), { maxLength: 4 })
  .map((ls) => CSV + ls.map(([d, m, i, u, q, p]) => `${d},${m},${i},Mercearia,${u},${q},"${(p / 100).toFixed(2).replace('.', ',')}"`).join('\n'))

const dadosLinha = {
  itemId: id, nome, categoriaId: id, unidade: fc.constantFrom('un', 'kg'), quantidade: fc.constantFrom<unknown>(1, 0.35, '2', '1.5', '300 g', null),
  precoUnitario: valor, precoPendente: fc.boolean(), precoCheio: valor, unidades: fc.integer({ min: 1, max: 5 }), variante: nome, embalagem,
}
const alvo = id
const operacao = fc.record(
  {
    id: fc.uuid(),
    tipo: fc.constantFrom<unknown>(
      'lista.adicionar', 'lista.alterar', 'lista.remover', 'lista.comprado', 'lista.reabrir', 'lista.selecionar', 'compra.comecar',
      'compra.registrar', 'compra.corrigir', 'compra.tirar', 'compra.finalizar', 'compra.cancelar', 'toString', 7,
    ),
    em: fc.integer({ min: 0, max: 80 }).map((d) => new Date(Date.now() - d * 86_400_000).toISOString()),
    alvo, compra: alvo, encerrada: fc.boolean(),
    corpo: fc.record({ ...dadosLinha, mercadoId: id, modo: fc.constantFrom('todos', 'nenhum'), totalNota: valor }, { requiredKeys: [] }),
  },
  { requiredKeys: ['id', 'tipo'], noNullPrototype: true },
)

/** Semente fixa: o mesmo código dá sempre o mesmo resultado no CI. Para procurar mais: FC_SEED e FC_NUM_RUNS. */
const SEMENTE = 20_261_226

/** Um valor razoável para cada campo que as rotas leem, para os pedidos passarem da validação. */
const CAMPOS: Record<string, fc.Arbitrary<unknown>> = {
  ...dadosLinha,
  alias: nome,
  arquivo: nome,
  confirmar: fc.boolean(),
  conteudo,
  data,
  decisoes: fc.array(
    fc.record({ ordem: fc.integer({ min: 1, max: 3 }), compraItemId: fc.integer({ min: 1, max: 5 }), itemId: id, nome, categoriaId: id, ignorar: fc.boolean() }, { requiredKeys: ['ordem', 'itemId'] }),
    { maxLength: 3 },
  ),
  destinoId: id,
  dia: fc.oneof(data, fc.integer({ min: 1, max: 31 }), fc.integer({ min: 1, max: 31 })),
  diaPreferido: fc.integer({ min: 0, max: 6 }),
  ids: fc.array(id, { maxLength: 3 }),
  levarTudo: fc.boolean(),
  mercadoId: id,
  mercadoNovo: nome,
  modo: fc.constantFrom('prioritarios', 'todos', 'nenhum'),
  nestaIda: fc.boolean(),
  ops: fc.array(operacao, { maxLength: 4 }),
  origemIds: fc.array(id, { maxLength: 3 }),
  prioritario: fc.boolean(),
  remover: fc.array(id, { maxLength: 3 }),
  saldo: valor,
  total: valor,
  totalNota: valor,
  url: fc.constantFrom(...Object.values(LINKS)),
  valor,
}

/** O que ninguém digita, mas chega um dia: tipo trocado, limite do banco, texto vazio ou com caractere de controle. */
const estranho = fc.oneof(
  fc.constantFrom<unknown>(null, '', ' ', '\u0000', 'a\u0000b', '\u0301', '\ud800', 0, -1, 0.0004, 1e300, 2_147_483_647, 2_147_483_648, true, [], {}, [null], '2026-02-30', '9999-12-31', '0001-01-01', "'; drop table item --"),
  fc.string({ maxLength: 100 }),
  fc.jsonValue({ maxDepth: 2 }),
)

/** Os campos com valores razoáveis e, em metade dos pedidos, um deles estranho. Raramente, nem objeto é. */
const corpo = fc.oneof(
  {
    weight: 19,
    arbitrary: fc
      .tuple(fc.record(CAMPOS, { noNullPrototype: true }), fc.option(fc.tuple(fc.constantFrom(...Object.keys(CAMPOS)), estranho), { freq: 1 }))
      .map(([campos, troca]): unknown => (troca ? { ...campos, [troca[0]]: troca[1] } : campos)),
  },
  { weight: 1, arbitrary: estranho },
)
const pedido = fc.record({
  rota: fc.constantFrom(...rotas),
  ids: fc.tuple(fc.oneof({ weight: 12, arbitrary: id.map(String) }, { weight: 1, arbitrary: fc.constantFrom('0', '-1', 'x', '1.5', '99999999999', '%00') }), id.map(String)),
  corpo,
  // Tira campos para os opcionais também faltarem.
  sem: fc.subarray(Object.keys(CAMPOS), { maxLength: 8 }),
  busca: fc.constantFrom('', '', '?limite=2', '?limite=x', '?limite=-1', '?limite=0.5', `?periodo=${hoje.slice(0, 7)}`, '?periodo=2026-T9', '?mes=0000-00', '?horizonte=seguinte', '?alias=arroz%00', '?alias=Leite', '?periodo=9999-12', '?periodo=0001'),
})

async function enviar({ rota, ids, corpo: c, sem, busca }: typeof pedido extends fc.Arbitrary<infer T> ? T : never) {
  let i = 0
  const caminho = rota.caminho.replace(/\[\w+\]/g, () => ids[i++]!) + busca
  const comCorpo = rota.metodo !== 'GET' && rota.metodo !== 'DELETE'
  const enviado = c && typeof c === 'object' && !Array.isArray(c) ? Object.fromEntries(Object.entries(c).filter(([k]) => !sem.includes(k))) : c
  const r = await fetch(`${amb.url}${caminho}`, {
    method: rota.metodo,
    headers: comCorpo ? { 'content-type': 'application/json' } : undefined,
    body: comCorpo ? JSON.stringify(rota.caminho.endsWith('/ordem') && enviado && typeof enviado === 'object' ? (enviado as { ids?: unknown }).ids : enviado) : undefined,
  })
  const texto = await r.text()
  assert.ok(r.status < 500, `${rota.metodo} ${caminho}: ${r.status} ${texto.slice(0, 300)}\n  corpo: ${JSON.stringify(enviado)}`)
  return { rota, status: r.status, texto }
}

/** Todas as leituras, como as telas fariam, com os ids que existem. */
async function lerTudo() {
  const deQuem = { '/api/compras/[id]': 'compra', '/api/compras/[id]/nfce': 'compra', '/api/itens/[id]': 'item' } as Record<string, string>
  await Promise.all(
    Object.entries(LEITURAS).map(async ([rota, schema]) => {
      const tabela = deQuem[rota]
      const ids = tabela ? (await amb.sql`select id from ${amb.sql(tabela)} order by id`).map((l) => l.id as number) : [0]
      for (const x of ids) {
        const r = await fetch(`${amb.url}${rota.replace('[id]', String(x))}`)
        const texto = await r.text()
        assert.equal(r.status, 200, `GET ${rota} (${x}): ${r.status} ${texto.slice(0, 300)}`)
        const lido = schema.safeParse(JSON.parse(texto))
        assert.ok(lido.success, `GET ${rota} (${x}) fora do contrato: ${JSON.stringify(lido.error?.issues.slice(0, 3))}`)
      }
    }),
  )
}

/** O começo comum: com o banco vazio, quase todo pedido pararia em "não encontrado". */
async function preparar() {
  await amb.limpar()
  const { sql } = amb
  // `limpar` deixa as categorias; aqui elas também mudam.
  await sql`truncate categoria restart identity cascade`
  await sql`insert into categoria (nome, ordem) values ('Hortifruti', 1), ('Mercearia', 2), ('Bebidas', 3), ('Outros', 4)`
  await sql`insert into mercado (nome) values ('Mercado A'), ('Mercado B')`
  await sql`insert into item (nome, nome_normalizado, categoria_id, unidade) values ('Arroz', 'arroz', 2, 'un'), ('Manga', 'manga', 1, 'kg'), ('Leite', 'leite', 3, 'un')`
  await sql`insert into lista_item (item_id) values (1), (2)`
  await sql`insert into compra (mercado_id, data, status, finalizada_em) values (1, ${hoje}, 'finalizada', now()), (2, ${hoje}, 'finalizada', now()), (1, ${hoje}, 'em_andamento', null)`
  await sql`
    insert into compra_item (compra_id, item_id, unidade, quantidade, preco_unitario_centavos, total_centavos)
    values (1, 1, 'un', 2, 500, 1000), (1, 2, 'kg', 0.5, 999, 500), (2, 1, 'un', 1, 480, 480)`
  await sql`
    insert into nfce_item (compra_id, ordem, codigo, descricao, quantidade, unidade, unitario_centavos, total_centavos)
    values (2, 1, '10', 'ARROZ BRANCO 5KG', 1, 'UN', 480, 480), (2, 2, '11', 'MANGA TOMMY KG', 0.35, 'KG', 999, 350)`
  await sql`insert into recarga (nome, valor_centavos, dia, desde) values ('VR', 80000, 1, ${somarDias(hoje, -40)})`
  await sql`insert into saldo_ajuste (em, saldo_centavos) values (now() - interval '45 days', 50000)`
}

describe('fuzz da API', () => {
  it('nenhuma sequência de pedidos quebra o app, foge do contrato ou estraga o banco', async () => {
    const aceitas = new Set<string>()
    await fc.assert(
      fc.asyncProperty(fc.array(pedido, { minLength: 5, maxLength: 25, size: 'max' }), async (pedidos) => {
        await preparar()
        for (const p of pedidos) {
          const { rota, status } = await enviar(p)
          if (status < 300) aceitas.add(`${rota.metodo} ${rota.caminho}`)
        }
        await lerTudo()
        // `limpar` confere as leis do banco e as contas entre telas.
        await amb.limpar()
      }),
      { seed: SEMENTE, ...execucoes(100) },
    )
    // Um fuzz que só recebe recusa não testa nada: toda rota tem de ter aceitado algum pedido.
    if (process.env.FC_SEED) return
    const nunca = rotas.map((r) => `${r.metodo} ${r.caminho}`).filter((r) => !aceitas.has(r))
    assert.deepEqual(nunca, [], 'rotas que só recusaram: falta o campo delas em CAMPOS, ou o dado em `preparar`')
  })
})
