// Leis do banco (docs/produto-v1.md), conferidas depois de todo teste de integração e do Playwright: cada
// consulta devolve as linhas que quebram a lei. São SQL independente do código do app, de propósito.
import assert from 'node:assert/strict'
import type { ISql } from 'postgres'
import type { Gastos } from '../../shared/types/api.ts'

type Consulta = (sql: ISql) => PromiseLike<readonly object[]>

export const LEIS: Record<string, Consulta> = {
  'compra cancelada não prende nota nem item (#131)': (sql) => sql`
    select c.id from compra c
    where c.status = 'cancelada' and (
      num_nonnulls(c.chave_nfce, c.nfce_url, c.nfce_emitente, c.nfce_emitida_em, c.nfce_conferida_em, c.total_nota_centavos) > 0
      or exists (select 1 from compra_item x where x.compra_id = c.id)
      or exists (select 1 from nfce_item x where x.compra_id = c.id))`,
  'a compra em andamento não tem fim; as outras têm': (sql) => sql`
    select id, status, finalizada_em from compra where (status = 'em_andamento') <> (finalizada_em is null)`,
  'o dia em que a compra terminou, em São Paulo, é a data dela (#132)': (sql) => sql`
    select id, data::text, finalizada_em from compra
    where status = 'finalizada' and (finalizada_em at time zone 'America/Sao_Paulo')::date <> data`,
  'nenhuma compra terminada no futuro': (sql) => sql`
    select id, finalizada_em from compra where finalizada_em > now() + interval '1 minute'`,
  // `numeric` faz a conta exata. Na conferência, a linha recebe o que a nota cobrou, que pode ter desconto.
  'total da linha = quantidade × preço, ou o pago na nota': (sql) => sql`
    select ci.id, ci.quantidade, ci.preco_unitario_centavos, ci.total_centavos from compra_item ci
    where ci.total_centavos <> round(ci.quantidade * ci.preco_unitario_centavos)
      and not exists (select 1 from nfce_item n where n.compra_item_id = ci.id)`,
  'embalagem só em item por unidade, contagem de unidades só em item por kg': (sql) => sql`
    select id, unidade, embalagem_qtd, unidades from compra_item
    where (unidade = 'kg' and embalagem_qtd is not null) or (unidade = 'un' and unidades is not null)`,
  'a linha da nota aponta para um item da mesma compra': (sql) => sql`
    select n.id from nfce_item n join compra_item ci on ci.id = n.compra_item_id where ci.compra_id <> n.compra_id`,
  'nenhum item tem o nome igual ao outro nome de outro item (#136)': (sql) => sql`
    select i.id, a.item_id as outro from item i join item_alias a on a.alias_normalizado = i.nome_normalizado and a.item_id <> i.id`,
  'todo nome tem ao menos uma letra ou número': (sql) => sql`
    select 'item' as tabela, id from item where nome_normalizado = '' or nome = ''
    union all select 'mercado', id from mercado where nome = ''
    union all select 'categoria', id from categoria where nome = ''
    union all select 'item_alias', item_id from item_alias where alias_normalizado = ''`,
  'na lista, só o que está aberto não tem data de saída': (sql) => sql`
    select id, status from lista_item where (status = 'aberto') <> (resolvido_em is null)`,
  'nenhum ajuste de saldo nem marmita no futuro': (sql) => sql`
    select 'saldo_ajuste' as tabela, id, em from saldo_ajuste where em > now() + interval '1 minute'
    union all select 'marmita', id, em from marmita where em > now() + interval '1 minute'`,
  'a hora em que a marmita sai do saldo cai no dia dela, em São Paulo': (sql) => sql`
    select id, data::text, em from marmita where (em at time zone 'America/Sao_Paulo')::date <> data`,
  'a chave da nota tem 44 dígitos': (sql) => sql`
    select id, chave_nfce from compra where chave_nfce !~ '^[0-9]{44}$'`,
  'o que veio da lista conta como item da lista': (sql) => sql`
    select id, lista_item_id, da_lista from compra_item where lista_item_id is not null and da_lista is not true`,
}

export async function conferirInvariantes(sql: ISql, leis = LEIS) {
  const quebradas: string[] = []
  for (const [lei, consulta] of Object.entries(leis)) {
    const linhas = await consulta(sql)
    if (linhas.length) quebradas.push(`- ${lei}:\n  ${linhas.slice(0, 5).map((l) => JSON.stringify(l)).join('\n  ')}`)
  }
  assert.equal(quebradas.length, 0, `O teste deixou o banco num estado que o app não permite:\n${quebradas.join('\n')}`)
}

/** O saldo do VR de hoje, refeito em SQL: último ajuste + recargas − compras − marmitas depois dele. */
const saldoDeHoje = (sql: ISql) => sql<{ saldo: number }[]>`
  with hoje as (select (now() at time zone 'America/Sao_Paulo')::date as dia),
    ajuste as (select em, saldo_centavos from saldo_ajuste order by em desc, id desc limit 1),
    mensais as (
      select r.valor_centavos as valor, d::date as dia from recarga r, hoje,
        generate_series(r.desde, least(coalesce(r.ate, hoje.dia), hoje.dia), interval '1 day') d
      where extract(day from d) = least(r.dia, extract(day from date_trunc('month', d) + interval '1 month - 1 day'))
    )
  select (saldo_centavos
    + coalesce((select sum(valor) from mensais m where m.dia::timestamp at time zone 'America/Sao_Paulo' > a.em), 0)
    + coalesce((select sum(valor_centavos) from recarga_extra x, hoje where x.em > a.em and (x.em at time zone 'America/Sao_Paulo')::date <= hoje.dia), 0)
    - coalesce((select sum(coalesce(c.total_nota_centavos, (select sum(total_centavos) from compra_item where compra_id = c.id), 0))
        from compra c where c.status = 'finalizada' and c.finalizada_em > a.em), 0)
    - coalesce((select sum(valor_centavos) from marmita m, hoje where m.em > a.em and m.data <= hoje.dia), 0))::float8 as saldo
  from ajuste a`

const soma = (xs: { total: number }[]) => xs.reduce((t, x) => t + x.total, 0)

/** As telas contam a mesma história: Gastos fecha por categoria, mês e mercado, e com Compras; o saldo, com o SQL. */
export async function conferirTelas(url: string, sql: ISql) {
  const ler = async <T>(caminho: string): Promise<T> => {
    const r = await fetch(`${url}${caminho}`)
    assert.equal(r.status, 200, `GET ${caminho}: ${r.status}`)
    return (await r.json()) as T
  }
  const [ajuste] = await saldoDeHoje(sql)
  if (ajuste) {
    const { budget } = await ler<{ budget: { saldo: number } }>('/api/saldo')
    assert.equal(budget.saldo, ajuste.saldo, 'O saldo do VR não é o ajuste mais o que entrou menos o que saiu depois dele')
  }
  const meses = await sql<{ mes: string; compras: number }[]>`
    select to_char(data, 'YYYY-MM') as mes, count(*)::int as compras from compra where status = 'finalizada'
    group by 1 order by 1 desc limit 3`
  if (!meses.length) return
  const compras = await ler<{ data: string; total: number }[]>('/api/compras?limite=200')
  for (const { mes, compras: n } of meses) {
    const g = await ler<Gastos>(`/api/gastos?periodo=${mes}`)
    const doMes = compras.filter((c) => c.data.startsWith(mes))
    assert.deepEqual(
      { categorias: soma(g.porCategoria), meses: soma(g.porMes), mercados: soma(g.porMercado), compras: soma(doMes), quantas: g.compras },
      { categorias: g.total, meses: g.total, mercados: g.total, compras: g.total, quantas: n },
      `Gastos de ${mes} não fecha com ele mesmo ou com a tela Compras`,
    )
    if (g.semanas) assert.equal(g.semanas.reduce((t, s) => t + s.gasto, 0), g.total, `as semanas de ${mes} não somam o gasto do mês`)
  }
}
