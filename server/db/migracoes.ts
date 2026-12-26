// Migrações do schema, aplicadas em ordem na subida (server/utils/db.ts) e registradas na
// tabela `migracao`. Nunca edite uma migração já publicada: crie a próxima.
export const migracoes: { id: string; sql: string }[] = [
  {
    id: '001_inicial',
    sql: /* sql */ `
      create table categoria (
        id serial primary key,
        nome text not null unique,
        ordem int not null
      );

      create table mercado (
        id serial primary key,
        nome text not null unique,
        tipo text not null default 'varejo' check (tipo in ('atacado', 'varejo')),
        criado_em timestamptz not null default now()
      );

      create table item (
        id serial primary key,
        nome text not null,
        nome_normalizado text not null unique,
        categoria_id int not null references categoria (id),
        unidade text not null default 'un' check (unidade in ('un', 'kg')),
        criado_em timestamptz not null default now()
      );

      -- O histórico (comprado/removido) guarda quando cada item entrou na lista; a sugestão de recompra (#19) usa a entrada como antecedência.
      create table lista_item (
        id serial primary key,
        item_id int not null references item (id) on delete cascade,
        quantidade text,
        prioritario boolean not null default false,
        nesta_ida boolean not null default false,
        status text not null default 'aberto' check (status in ('aberto', 'comprado', 'removido')),
        criado_em timestamptz not null default now(),
        resolvido_em timestamptz
      );
      create unique index lista_item_um_aberto on lista_item (item_id) where status = 'aberto';

      create table importacao (
        id serial primary key,
        arquivo text not null,
        criada_em timestamptz not null default now()
      );

      create table compra (
        id serial primary key,
        mercado_id int not null references mercado (id),
        status text not null default 'em_andamento'
          check (status in ('em_andamento', 'finalizada', 'cancelada')),
        data date not null,
        iniciada_em timestamptz not null default now(),
        finalizada_em timestamptz,
        total_nota_centavos int,
        chave_nfce text unique,
        origem text not null default 'app' check (origem in ('app', 'importacao', 'nfce')),
        importacao_id int references importacao (id) on delete cascade
      );
      create unique index compra_uma_em_andamento on compra (status) where status = 'em_andamento';
      create index compra_data on compra (data) where status = 'finalizada';

      create table compra_item (
        id serial primary key,
        compra_id int not null references compra (id) on delete cascade,
        item_id int not null references item (id),
        lista_item_id int references lista_item (id) on delete set null,
        variante text,
        unidade text not null check (unidade in ('un', 'kg')),
        quantidade numeric(10, 3) not null check (quantidade > 0),
        preco_unitario_centavos int not null check (preco_unitario_centavos >= 0),
        preco_cheio_centavos int check (preco_cheio_centavos >= 0),
        da_lista boolean,
        total_centavos int not null,
        criado_em timestamptz not null default now()
      );
      create index compra_item_compra on compra_item (compra_id);
      create index compra_item_item on compra_item (item_id);

      create table saldo_ajuste (
        id serial primary key,
        em timestamptz not null default now(),
        saldo_centavos int not null
      );

      insert into categoria (nome, ordem) values
        ('Hortifruti', 1),
        ('Padaria', 2),
        ('Frios e laticínios', 3),
        ('Congelados', 4),
        ('Açougue e peixaria', 5),
        ('Mercearia', 6),
        ('Limpeza', 7),
        ('Utilidades do lar', 8),
        ('Higiene pessoal', 9),
        ('Pet', 10),
        ('Bebidas', 11),
        ('Outros', 12);
    `,
  },
  {
    // Dia preferencial de ir ao mercado (budget semanal) e tamanho da embalagem
    // (comparação por kg/L e reduflação).
    id: '002_dia_preferido_e_embalagem',
    sql: /* sql */ `
      create table configuracao (
        chave text primary key,
        valor jsonb not null
      );
      insert into configuracao (chave, valor) values ('dia_preferido', '4');

      alter table item
        add column embalagem_qtd numeric(10, 3) check (embalagem_qtd > 0),
        add column embalagem_unidade text check (embalagem_unidade in ('g', 'kg', 'ml', 'l', 'un')),
        add constraint item_embalagem_completa check ((embalagem_qtd is null) = (embalagem_unidade is null));

      alter table compra_item
        add column embalagem_qtd numeric(10, 3) check (embalagem_qtd > 0),
        add column embalagem_unidade text check (embalagem_unidade in ('g', 'kg', 'ml', 'l', 'un')),
        add constraint compra_item_embalagem_completa
          check ((embalagem_qtd is null) = (embalagem_unidade is null));
    `,
  },
  {
    // NFC-e: leitura da nota pelo QR e conferência com o que foi anotado. Nada do bloco
    // "Consumidor" da nota (CPF, nome, endereço) é guardado.
    id: '003_nfce',
    sql: /* sql */ `
      alter table mercado add column cnpj text unique check (cnpj ~ '^[0-9]{14}$');

      alter table compra
        add column nfce_url text,
        add column nfce_emitente text,
        add column nfce_emitida_em timestamptz,
        add column desconto_nota_centavos int check (desconto_nota_centavos >= 0),
        add column nfce_conferida_em timestamptz;

      -- Linhas da nota como vieram; compra_item_id é o par confirmado na conferência.
      create table nfce_item (
        id serial primary key,
        compra_id int not null references compra (id) on delete cascade,
        ordem int not null,
        codigo text,
        descricao text not null,
        quantidade numeric(10, 3) not null check (quantidade > 0),
        unidade text not null,
        unitario_centavos int not null check (unitario_centavos >= 0),
        total_centavos int not null check (total_centavos >= 0),
        compra_item_id int references compra_item (id) on delete set null,
        unique (compra_id, ordem)
      );

      -- Código do produto na loja → item do app, aprendido nas conferências confirmadas.
      create table item_codigo (
        mercado_id int not null references mercado (id) on delete cascade,
        codigo text not null,
        item_id int not null references item (id) on delete cascade,
        primary key (mercado_id, codigo)
      );
    `,
  },
  {
    // Desconto e código de barras de cada linha da NFC-e, lidos da página detalhada. Linhas
    // lidas antes (da página simples) ficam com o desconto nulo: desconhecido.
    id: '004_nfce_desconto',
    sql: /* sql */ `
      alter table nfce_item
        add column desconto_centavos int check (desconto_centavos >= 0),
        add column ean text;
    `,
  },
  {
    // Lista de compras da Alexa, sincronizada pelo Home Assistant: o que entra na lista
    // vindo de lá (lista_item.origem) e os itens da Alexa já importados (pelo uid do HA),
    // para nunca importar duas vezes, mesmo se marcar como concluído no HA falhar.
    id: '005_alexa',
    sql: /* sql */ `
      alter table lista_item
        add column origem text not null default 'app' check (origem in ('app', 'alexa'));

      create table alexa_importado (
        uid text primary key,
        lista_item_id int references lista_item (id) on delete set null,
        importado_em timestamptz not null default now(),
        concluido_no_ha boolean not null default false
      );
    `,
  },
  {
    // Variante na lista (ex.: "integral 1 L") e outros nomes de um item (aliases), usados
    // pela busca e pela lista da Alexa; juntar dois itens guarda o nome do que sumiu.
    id: '006_variante_e_aliases',
    sql: /* sql */ `
      alter table lista_item add column variante text;

      create table item_alias (
        alias_normalizado text primary key,
        alias text not null,
        item_id int not null references item (id) on delete cascade
      );
      create index item_alias_item on item_alias (item_id);
    `,
  },
  {
    // Preço informado depois (a linha entra com a estimativa e fica marcada) e unidades de
    // um item comprado por kg (ex.: 2 mangas, 0,900 kg).
    id: '007_preco_pendente_e_unidades',
    sql: /* sql */ `
      alter table compra_item
        add column preco_pendente boolean not null default false,
        add column unidades int check (unidades > 0);
    `,
  },
  {
    // Total oficial de uma compra (#48): o da nota fiscal quando existe, senão a soma dos
    // itens. Orçamento, gastos e listas de compras usam esta view; a diferença entre a nota
    // e os itens aparece à parte, sem ser distribuída entre os itens.
    id: '008_compra_total',
    sql: /* sql */ `
      create view compra_total as
      select c.id as compra_id,
        coalesce(sum(ci.total_centavos), 0)::int8 as itens,
        coalesce(c.total_nota_centavos, sum(ci.total_centavos), 0)::int8 as total
      from compra c left join compra_item ci on ci.compra_id = c.id
      group by c.id;
    `,
  },
  {
    // #65: compra registrada à mão, só com mercado, data e total (sem itens).
    id: '010_compra_manual',
    sql: /* sql */ `
      alter table compra drop constraint compra_origem_check;
      alter table compra add constraint compra_origem_check
        check (origem in ('app', 'importacao', 'nfce', 'manual'));
    `,
  },
  {
    // #14: atacado/varejo era só um rótulo, sem regra nenhuma.
    id: '009_sem_tipo_de_mercado',
    sql: /* sql */ `
      alter table mercado drop column tipo;
    `,
  },
  {
    // #19: sugestão pelo padrão de recompra. "Adiar" esconde a sugestão do item até a data, ou
    // até ele ser comprado de novo (compra depois do dia em que foi adiada).
    id: '011_sugestoes_recompra',
    sql: /* sql */ `
      alter table item add column sugestao_adiada_em date;
      alter table item add column sugestao_adiada_ate date;
    `,
  },
  {
    // Recargas do VR em dias diferentes. As mensais não gravam cada vez que caem: `desde` e
    // `ate` dizem quando a linha vale, e editar abre outra linha, sem mudar o passado. As
    // extras caem uma vez só (ex.: um retroativo). A antiga recarga mensal caía no dia 1.
    id: '012_recargas',
    sql: /* sql */ `
      create table recarga (
        id serial primary key,
        nome text not null,
        valor_centavos int not null check (valor_centavos > 0),
        dia int not null check (dia between 1 and 31),
        desde date not null,
        ate date
      );

      create table recarga_extra (
        id serial primary key,
        nome text not null,
        valor_centavos int not null check (valor_centavos > 0),
        em timestamptz not null
      );

      insert into recarga (nome, valor_centavos, dia, desde)
        select 'VR', (valor #>> '{}')::int, 1, (now() at time zone 'America/Sao_Paulo')::date
        from configuracao where chave = 'recarga_mensal' and (valor #>> '{}')::int > 0;
      delete from configuracao where chave = 'recarga_mensal';
    `,
  },
  {
    // #22: operações feitas no celular e enviadas depois (POST /api/sincronizar). O id é gerado no
    // celular e gravado na mesma transação do efeito: reenviar nunca aplica duas vezes. entidade_id
    // é o que a operação criou (linha da lista, compra ou linha da compra): as operações seguintes
    // apontam para ela pelo id da operação, sem conhecer o id do banco.
    id: '013_operacao',
    sql: /* sql */ `
      create table operacao (
        id uuid primary key,
        tipo text not null,
        entidade_id int,
        -- Compra que entrou já encerrada porque havia outra em andamento.
        encerrada boolean not null default false,
        aplicada_em timestamptz not null default now()
      );
    `,
  },
  {
    // Parte do VR que paga marmitas. A reserva vale do mês dela até a próxima linha (0 = sem
    // reserva). `em` da marmita diz se ela sai do saldo: só se for depois do último ajuste.
    id: '014_marmitas',
    sql: /* sql */ `
      create table reserva_marmitas (
        mes date primary key check (extract(day from mes) = 1),
        valor_centavos int not null check (valor_centavos >= 0)
      );

      create table marmita (
        id serial primary key,
        data date not null,
        em timestamptz not null,
        valor_centavos int not null check (valor_centavos > 0)
      );
    `,
  },
  {
    // #131: a compra cancelada não aparece em lugar nenhum, mas prendia a nota (a chave é única) e os
    // itens. O cancelamento passou a soltar os dois; aqui, as que já estavam canceladas.
    id: '015_compra_cancelada',
    sql: /* sql */ `
      delete from nfce_item where compra_id in (select id from compra where status = 'cancelada');
      delete from compra_item where compra_id in (select id from compra where status = 'cancelada');
      update compra set chave_nfce = null, nfce_url = null, nfce_emitente = null, nfce_emitida_em = null,
        desconto_nota_centavos = null, nfce_conferida_em = null, total_nota_centavos = null
      where status = 'cancelada';
    `,
  },
]
