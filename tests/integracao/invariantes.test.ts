// As próprias leis do banco: cada uma acusa um estado proibido, escrito por SQL (caso ruim).
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import type { ISql } from 'postgres'
import { iniciarAmbiente, type Ambiente } from '../apoio/ambiente.ts'
import { conferirInvariantes, conferirTelas, LEIS } from '../apoio/invariantes.ts'

let amb: Ambiente
before(async () => {
  amb = await iniciarAmbiente()
})
after(() => amb.encerrar())

const CHAVE = '1'.repeat(44)
/** Uma mudança que quebra só aquela lei, sobre as compras 1 (finalizada, com arroz e manga) e 2 (em andamento). */
const RUINS: Record<string, (sql: ISql) => PromiseLike<unknown>> = {
  'compra cancelada não prende nota nem item (#131)': (sql) => sql`update compra set status = 'cancelada' where id = 1`,
  'a compra em andamento não tem fim; as outras têm': (sql) => sql`update compra set finalizada_em = now() where id = 2`,
  'o dia em que a compra terminou, em São Paulo, é a data dela (#132)': (sql) => sql`update compra set data = data - 20 where id = 1`,
  'nenhuma compra terminada no futuro': (sql) => sql`update compra set data = data + 2, finalizada_em = finalizada_em + interval '2 days' where id = 1`,
  'total da linha = quantidade × preço, ou o pago na nota': (sql) => sql`update compra_item set total_centavos = total_centavos + 1 where id = 2`,
  'embalagem só em item por unidade, contagem de unidades só em item por kg': (sql) => sql`update compra_item set unidades = 3 where id = 1`,
  'a linha da nota aponta para um item da mesma compra': (sql) => sql`
    insert into nfce_item (compra_id, ordem, descricao, quantidade, unidade, unitario_centavos, total_centavos, compra_item_id)
    values (2, 1, 'ARROZ', 1, 'UN', 1, 1, 1)`,
  'nenhum item tem o nome igual ao outro nome de outro item (#136)': (sql) => sql`
    insert into item_alias (alias_normalizado, alias, item_id) values ('arroz', 'Arroz', 2)`,
  'todo nome tem ao menos uma letra ou número': (sql) => sql`update mercado set nome = '' where id = 1`,
  'na lista, só o que está aberto não tem data de saída': (sql) => sql`insert into lista_item (item_id, status) values (1, 'comprado')`,
  'nenhum ajuste de saldo nem marmita no futuro': (sql) => sql`insert into saldo_ajuste (em, saldo_centavos) values (now() + interval '2 days', 1)`,
  'a hora em que a marmita sai do saldo cai no dia dela, em São Paulo': (sql) => sql`insert into marmita (data, em, valor_centavos) values (current_date - 9, now() - interval '3 days', 1)`,
  'a chave da nota tem 44 dígitos': (sql) => sql`update compra set chave_nfce = '123' where id = 1`,
  'o que veio da lista conta como item da lista': (sql) => sql`
    with l as (insert into lista_item (item_id) values (1) returning id)
    update compra_item set lista_item_id = (select id from l), da_lista = false where id = 1`,
}

class Desfazer extends Error {}
/** Roda numa transação que nunca é gravada. */
async function semGravar(acao: (sql: ISql) => Promise<void>) {
  await amb.sql.begin(async (sql) => {
    await sql`insert into mercado (nome) values ('A')`
    await sql`insert into item (nome, nome_normalizado, categoria_id, unidade) values ('Arroz', 'arroz', 6, 'un'), ('Manga', 'manga', 1, 'kg')`
    await sql`
      insert into compra (mercado_id, data, status, finalizada_em, chave_nfce)
      values (1, (now() at time zone 'America/Sao_Paulo')::date, 'finalizada', now(), ${CHAVE}), (1, current_date, 'em_andamento', null, null)`
    await sql`
      insert into compra_item (compra_id, item_id, unidade, quantidade, preco_unitario_centavos, total_centavos)
      values (1, 1, 'un', 2, 500, 1000), (1, 2, 'kg', 0.35, 999, 350)`
    await acao(sql)
    throw new Desfazer()
  }).catch((e) => {
    if (!(e instanceof Desfazer)) throw e
  })
  await amb.sql`truncate mercado, item, compra, lista_item restart identity cascade`
}

describe('leis do banco', () => {
  it('toda lei tem um caso ruim', () => {
    assert.deepEqual(Object.keys(RUINS).sort(), Object.keys(LEIS).sort())
  })

  it('o estado normal passa', () => semGravar((sql) => conferirInvariantes(sql)))

  for (const [lei, estragar] of Object.entries(RUINS)) {
    it(`caso ruim: ${lei}`, () =>
      semGravar(async (sql) => {
        await estragar(sql)
        const erro = await conferirInvariantes(sql).then(() => '', (e: Error) => e.message)
        assert.deepEqual(erro.match(/(?<=^- ).*(?=:$)/gm), [lei])
      }))
  }

  it('caso ruim: o saldo que o app mostra não bate com as compras', async () => {
    await amb.sql`insert into saldo_ajuste (saldo_centavos) values (1000)`
    await conferirTelas(amb.url, amb.sql)
    // Em outro banco (aqui, outra transação), o saldo é outro.
    await amb.sql.begin(async (tx) => {
      await tx`update saldo_ajuste set saldo_centavos = 2000`
      await assert.rejects(conferirTelas(amb.url, tx), /saldo do VR/)
      throw new Desfazer()
    }).catch((e) => assert.ok(e instanceof Desfazer, e as Error))
  })
})
