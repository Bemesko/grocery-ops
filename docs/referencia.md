# Referência

Escrita por `make docs` a partir do código: mude a fonte, nunca este arquivo.

## Variáveis de ambiente

<!-- generated:variaveis -->
| Variável | Para quê | Lida em |
| --- | --- | --- |
| `ALEXA_INTERVALO_MINIMO_MS` | só nos testes: intervalo mínimo entre duas sincronizações pedidas pelo app | `server/api/alexa/sincronizar.post.ts` |
| `ALEXA_PERIODO_MS` | só nos testes: intervalo entre as rodadas automáticas da Alexa | `server/plugins/alexa.ts` |
| `DATABASE_URL` | endereço do Postgres; as migrações rodam na subida | `server/plugins/banco.ts`, `server/utils/db.ts`, `server/utils/telemetria.ts` |
| `GROCERY_TESTE` | só nos testes: aceita `NFCE_DESTINO_TESTE` | `server/utils/nfce.ts` |
| `HA_TODO_ENTITY` | entidade `todo.*` da lista da Alexa (tem um e-mail: é segredo) | `server/utils/alexa.ts` |
| `HA_TOKEN` | token de acesso ao Home Assistant | `server/utils/alexa.ts` |
| `HA_URL` | endereço do Home Assistant; sem as três `HA_*`, a sincronização fica desligada | `server/utils/alexa.ts` |
| `NFCE_DESTINO_TESTE` | só nos testes: a SEFAZ falsa | `server/utils/nfce.ts` |
| `NUXT_APP_VERSION` | versão do app, posta pelo build da imagem | `otel/instrumentation.mjs` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | destino da telemetria; sem ele, ela fica desligada | `otel/instrumentation.mjs` |
| `OTEL_METRIC_EXPORT_INTERVAL` | intervalo entre os envios de métricas | `otel/instrumentation.mjs` |
| `OTEL_SDK_DISABLED` | `true` desliga a telemetria | `otel/instrumentation.mjs` |
| `OTEL_SERVICE_NAME` | nome do serviço na telemetria | `otel/instrumentation.mjs` |
<!-- /generated -->

## Rotas da API

<!-- generated:rotas -->
| Rota | O que faz |
| --- | --- |
| `GET /api/alexa` | Estado da sincronização com a lista de compras da Alexa (tela de Ajustes) |
| `POST /api/alexa/sincronizar` | Traz o que foi pedido para a Alexa sem esperar a próxima rodada |
| `GET /api/categorias` | As categorias, na ordem dos corredores |
| `POST /api/categorias` | Cria uma categoria, no fim da ordem |
| `DELETE /api/categorias/[id]` | Apaga uma categoria sem itens |
| `PATCH /api/categorias/[id]` | Renomeia uma categoria |
| `PUT /api/categorias/ordem` | Muda a ordem das categorias |
| `GET /api/compras` | Histórico de compras finalizadas, mais recentes primeiro |
| `POST /api/compras` | Começa uma compra |
| `DELETE /api/compras/[id]` | Exclui uma compra finalizada ou cancelada, com os itens e a nota dela |
| `GET /api/compras/[id]` | Resumo de uma compra, com as linhas dela |
| `PATCH /api/compras/[id]` | Corrige uma compra (também as já finalizadas): total da nota, mercado e data |
| `POST /api/compras/[id]/cancelar` | Cancela a compra em andamento |
| `POST /api/compras/[id]/finalizar` | Fecha a compra e devolve o resumo |
| `POST /api/compras/[id]/itens` | Põe um item no carrinho |
| `DELETE /api/compras/[id]/itens/[linha]` | Tira uma linha do carrinho |
| `PATCH /api/compras/[id]/itens/[linha]` | Corrige uma linha do carrinho |
| `GET /api/compras/[id]/nfce` | Nota fiscal da compra e o casamento das linhas com os itens anotados (sem consultar a SEFAZ) |
| `POST /api/compras/[id]/nfce` | Lê a NFC-e e guarda as linhas na compra |
| `POST /api/compras/[id]/nfce/confirmar` | Confirma a conferência da nota: pares, linhas que entram na compra e anotados que saem |
| `GET /api/compras/atual` | A compra em andamento, se houver |
| `POST /api/compras/manual` | Compra registrada à mão (#65): só mercado, data e total, sem itens |
| `POST /api/compras/nfce` | Compra só pela nota (ex.: uma parada rápida num mercadinho): lê a NFC-e e cria uma compra finalizada na data da emissão, no mercado do CNPJ da nota |
| `GET /api/configuracao` | O dia preferencial de ida ao mercado |
| `PUT /api/configuracao` | Muda o dia preferencial de ida ao mercado |
| `GET /api/gastos` | Gastos de um mês (o ciclo do VR), trimestre, semestre ou ano civil |
| `GET /api/importacao` | As importações de histórico, com quantas compras e quanto cada uma trouxe |
| `POST /api/importacao` | Importa um histórico de compras em CSV, ou só mostra a prévia |
| `DELETE /api/importacao/[id]` | Desfaz uma importação inteira: as compras dela somem (cascade); os itens criados ficam |
| `GET /api/itens` | O catálogo de itens |
| `DELETE /api/itens/[id]` | Apaga um item que não está em nenhuma compra |
| `GET /api/itens/[id]` | Detalhe do item: último preço em cada mercado e as últimas compras |
| `PATCH /api/itens/[id]` | Renomear, mudar categoria, unidade ou embalagem habitual |
| `POST /api/itens/[id]/adiar-sugestao` | "Adiar" uma sugestão de recompra (#19): some por cerca de uma duração do item, ou até ele ser comprado de novo (compra depois de hoje) |
| `DELETE /api/itens/[id]/aliases` | Tira um outro nome do item (?alias=...) |
| `POST /api/itens/[id]/aliases` | Outro nome para o item (ex.: "mandioca" para "Aipim"): a busca e a lista da Alexa passam a achar o item por ele |
| `POST /api/itens/[id]/juntar` | Junta o item da rota em `destinoId`: compras e lista passam para o destino e o item some |
| `POST /api/itens/juntar` | Junta vários itens (`origemIds`) em `destinoId` de uma vez (gestão de itens) |
| `POST /api/itens/lote` | Muda a categoria de vários itens de uma vez (gestão de itens) |
| `GET /api/lista` | A lista de compras |
| `POST /api/lista` | Adiciona à lista por id ou nome (cria o item se o nome é novo) |
| `DELETE /api/lista/[id]` | Tira um item da lista sem comprar |
| `PATCH /api/lista/[id]` | Altera um item aberto na lista |
| `POST /api/lista/[id]/comprado` | Marca um item da lista como comprado sem registrar o preço |
| `POST /api/lista/[id]/reabrir` | Devolve à lista um item resolvido |
| `POST /api/lista/selecao` | Escolhe de uma vez os itens que vão nesta ida |
| `GET /api/lista/sugestoes` | Itens que costumam ser comprados de tempos em tempos e estão perto de acabar (#19) |
| `GET /api/marmitas` | Os pagamentos de marmitas e a reserva do mês |
| `POST /api/marmitas` | Pagamento de marmitas com o VR |
| `DELETE /api/marmitas/[id]` | Apaga um pagamento de marmitas |
| `PUT /api/marmitas/reserva` | Valor reservado por mês |
| `GET /api/mercados` | Os mercados, por nome |
| `POST /api/mercados` | Cria um mercado |
| `DELETE /api/mercados/[id]` | Apaga um mercado sem compras registradas |
| `PATCH /api/mercados/[id]` | Renomeia um mercado |
| `POST /api/nfce/compartilhada` | Link da nota recebido pelo Compartilhar do Android (ou colado fora de uma compra) |
| `GET /api/recargas` | As recargas mensais e as extras |
| `POST /api/recargas` | Recarga mensal nova |
| `DELETE /api/recargas/[id]` | Encerra uma recarga mensal |
| `PATCH /api/recargas/[id]` | Altera uma recarga mensal |
| `POST /api/recargas/extras` | Recarga extra: cai uma vez só (ex.: um retroativo) |
| `DELETE /api/recargas/extras/[id]` | Apaga uma recarga extra |
| `GET /api/saldo` | A base do orçamento e os últimos ajustes de saldo |
| `POST /api/saldo` | "Ajustar saldo": o saldo somado dos VRs num momento |
| `POST /api/sincronizar` | Lista e Mercado (#22): recebe as operações guardadas no celular e devolve o estado do servidor já com elas |
| `GET /api/version` | A versão do app que está no ar |
<!-- /generated -->

## Métricas

<!-- generated:metricas -->
| Métrica | Tipo | O que conta |
| --- | --- | --- |
| `grocery.purchase.completed` | counter | Compras finalizadas no app |
| `grocery.purchase.amount` | histogram | Total de cada compra finalizada, em reais |
| `grocery.cart.items` | counter | Itens registrados no carrinho (from_list: veio da lista ou não) |
| `grocery.alexa.sync_failures` | counter | Rodadas de sincronização com a Alexa (Home Assistant) que falharam |
| `grocery.alexa.items_imported` | counter | Itens da lista de compras da Alexa (via Home Assistant) que entraram na lista |
<!-- /generated -->

## Regras de arquitetura

<!-- generated:regras -->
| Regra | Como cumprir |
| --- | --- |
| `camadas` | shared/ é usado no front e na API: não depende de nenhum dos dois. app/ fala com server/ só por HTTP (/api). Mova o código comum para shared/. |
| `shared-puro` | receba o valor por parâmetro (ex.: `hoje`), como em shared/utils/recompra.ts. Uma regra que lê o relógio ou a rede não dá para testar nem para repetir no celular. |
| `gravar-pela-fila` | na Lista e no Mercado, grave com `registrar(...)` de useOffline: a mudança fica no celular e é enviada depois (docs/produto-v1.md, "Sem conexão"). |
| `operacoes-completas` | uma ação nova precisa do tipo em `TipoOperacao`, do efeito em `projetar` (shared/utils/offline.ts) e do efeito em `executar` (server/utils/sincronizacao.ts). |
| `total-oficial` | use a view `compra_total`: o total de uma compra é o da nota e, sem ela, a soma dos itens (docs/produto-v1.md, "Fechar a compra"). |
| `migracoes-publicadas` | desfaça a mudança e crie uma migração nova no fim da lista: a publicada já rodou no banco de produção e não roda de novo. |
| `tabelas-limpas` | acrescente a tabela a TABELAS (tests/apoio/ambiente.ts): sem isso, um teste herda os dados do anterior. |
| `imagens-por-digest` | escreva a imagem como `nome:tag@sha256:...`. |
| `versoes-iguais` | atualize os dois lugares juntos: uma versão só em um deles faz o teste rodar em algo diferente da produção. |
| `saude-e-porta` | a porta e as sondas são um contrato entre o código, o Dockerfile e deploy/base: mude todos juntos. |
| `logs-sem-dados-pessoais` | use `log()` com uma chave de CHAVES_DE_LOG. Nome, CPF, link da nota e itens da lista nunca vão para o log. |
| `sql-parametrizado` | use o template `sql`...``, que passa os valores como parâmetros. |
| `leituras-com-contrato` | acrescente o schema da resposta em shared/contratos/api.ts, o tipo dele em tests/tipos/contratos.ts e a rota em LEITURAS (tests/apoio/rotas.ts). |
| `promessas-esperadas` | use `await` (ou `.catch(...)`, se for de propósito em segundo plano). No driver `postgres`, a consulta sem `await` nem chega a rodar. |
| `gravar-sem-atalho` | na Lista e no Mercado, grave com `registrar(...)` de useOffline. Um `$fetch` com outro nome, ou dentro de uma função de app/utils ou app/composables, também se perde sem conexão. |
| `logs-sem-texto-livre` | registre um id, uma contagem ou um valor de lista fechada. Texto livre pode levar nome, CPF ou link da nota para o log. |
| `tipos-sem-escape` | dê o tipo certo (ex.: sql&lt;Tipo[]>`...`) ou estreite o valor com um `if`. `any`, `as unknown as` e `@ts-ignore` desligam a checagem. |
| `corpo-validado` | leia o corpo com `lerCorpo(event)` ou `lerListaDeIds(event)` (server/utils/entrada.ts): eles recusam o formato errado com 400, e sem isso o banco responde 500. |
| `dia-de-sao-paulo` | use hojeSP(), meioDiaSP() e as contas de shared/utils/datas.ts, ou `at time zone` no SQL. O container roda em UTC: à noite, o dia dele já é o seguinte (docs/produto-v1.md, "Regras de cálculo"). |
| `dinheiro-ocultavel` | mostre o valor com formatarDinheiro(): é ele que respeita o "Ocultar valores" (docs/produto-v1.md, "Configurações"). |
| `numero-brasileiro` | leia com parseNumero() ou parseDinheiro(): parseFloat entende "1.500" como 1,5 (docs/produto-v1.md, "Valores"). |
| `saida-para-fora` | o servidor só fala com a SEFAZ (server/utils/nfce.ts, por dentro de chamadaExterna) e com o Home Assistant (server/utils/alexa.ts). O link da nota abre a nota inteira e não pode ir para os traces (docs/produto-v1.md, "Nota fiscal (NFC-e)"). |
| `otel-fora-do-app` | server/ usa só a API (@opentelemetry/api e core). O SDK e as instrumentações ficam em otel/, carregados com `node --import`, e só ligam com OTEL_EXPORTER_OTLP_ENDPOINT. |
| `teste-fora-da-producao` | essas variáveis desviam o app para servidores falsos: só tests/apoio/ambiente.ts as define. |
| `ci-ok-completo` | acrescente o job ao `needs` de ci-ok (.github/workflows/ci.yaml): é o único check obrigatório, e um job fora dele pode falhar sem travar o PR. |
| `numeros-da-especificacao` | a especificação manda: conserte o código, ou mude os dois juntos se a mudança foi pedida. |
| `citacoes-da-especificacao` | cite o título da seção como ele está em docs/produto-v1.md. |
| `regua-nao-afrouxa` | escreva o teste que falta em vez de baixar a nota, e conserte o código em vez de tirar a lei ou a regra. |
| `documentos-gerados` | rode `make docs` e faça commit do resultado. Mude a fonte, nunca o bloco gerado. |
| `limite-de-palavras` | encurte o texto em vez de subir o limite: uma regra vira teste, e a descrição do código vai para scripts/gerar-docs.ts. |
| `lugar-dos-documentos` | ponha o texto num documento que já existe. Documento solto envelhece sem ninguém ver. |
| `links-que-funcionam` | aponte o link para onde o arquivo ou o título está agora. |
| `testes-de-verdade` | conserte o teste ou o código. Um teste pulado, sem `await` no fc.assert ou sem verificação fica verde sem conferir nada. |
<!-- /generated -->

## Exceções aprovadas

<!-- generated:excecoes -->
| Regra | Passa | Por quê |
| --- | --- | --- |
| `shared-puro` | shared/utils/datas.ts: new Date() | valor padrão de hojeSP(), o único lugar que lê o relógio |
| `gravar-pela-fila` | app/pages/index.vue: POST /api/alexa/sincronizar | só pede ao servidor para ler a lista da Alexa |
| `gravar-pela-fila` | app/pages/index.vue: POST /api/itens/:x/adiar-sugestao | adiar sugestão precisa do servidor |
| `gravar-pela-fila` | app/pages/index.vue: PATCH /api/itens/:x | mudar nome e categoria de um item precisa do servidor |
| `gravar-pela-fila` | app/pages/mercado.vue: POST /api/compras/:x/nfce | ler a nota precisa do servidor |
| `tabelas-limpas` | categoria | vem do seed das migrações, e os testes usam os ids dela |
| `tabelas-limpas` | configuracao | vem do seed das migrações; limpar() volta o valor padrão |
<!-- /generated -->

## Leis do banco

<!-- generated:leis -->
- compra cancelada não prende nota nem item (#131)
- a compra em andamento não tem fim; as outras têm
- o dia em que a compra terminou, em São Paulo, é a data dela (#132)
- nenhuma compra terminada no futuro
- total da linha = quantidade × preço, ou o pago na nota
- embalagem só em item por unidade, contagem de unidades só em item por kg
- a linha da nota aponta para um item da mesma compra
- nenhum item tem o nome igual ao outro nome de outro item (#136)
- todo nome tem ao menos uma letra ou número
- na lista, só o que está aberto não tem data de saída
- nenhum ajuste de saldo nem marmita no futuro
- a hora em que a marmita sai do saldo cai no dia dela, em São Paulo
- a chave da nota tem 44 dígitos
- o que veio da lista conta como item da lista
<!-- /generated -->

## Modelo de dados

<!-- generated:modelo-de-dados -->
```mermaid
erDiagram
  lista_item ||--o{ alexa_importado : lista_item_id
  importacao ||--o{ compra : importacao_id
  mercado ||--o{ compra : mercado_id
  compra ||--o{ compra_item : compra_id
  item ||--o{ compra_item : item_id
  lista_item ||--o{ compra_item : lista_item_id
  categoria ||--o{ item : categoria_id
  item ||--o{ item_alias : item_id
  item ||--o{ item_codigo : item_id
  mercado ||--o{ item_codigo : mercado_id
  item ||--o{ lista_item : item_id
  compra ||--o{ nfce_item : compra_id
  compra_item ||--o{ nfce_item : compra_item_id
```

### `alexa_importado`

Itens já trazidos da lista da Alexa.

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `uid` | text | sim | chave; id do item no Home Assistant |
| `lista_item_id` | integer | não | → `lista_item` (fica vazia) |
| `importado_em` | timestamptz | sim | padrão `now()` |
| `concluido_no_ha` | boolean | sim | padrão `false` |

### `categoria`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `nome` | text | sim | única |
| `ordem` | integer | sim | a dos corredores |

### `compra`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `mercado_id` | integer | sim | → `mercado` |
| `status` | text | sim | `em_andamento`, `finalizada`, `cancelada`; padrão `'em_andamento'` |
| `data` | date | sim | dia da compra, em São Paulo |
| `iniciada_em` | timestamptz | sim | padrão `now()` |
| `finalizada_em` | timestamptz | não |  |
| `total_nota_centavos` | integer | não |  |
| `chave_nfce` | text | não | única |
| `origem` | text | sim | `app`, `importacao`, `nfce`, `manual`; padrão `'app'` |
| `importacao_id` | integer | não | → `importacao` (some junto) |
| `nfce_url` | text | não |  |
| `nfce_emitente` | text | não |  |
| `nfce_emitida_em` | timestamptz | não |  |
| `desconto_nota_centavos` | integer | não | `desconto_nota_centavos >= 0` |
| `nfce_conferida_em` | timestamptz | não |  |

- uma linha por `status` com `status = 'em_andamento'`

### `compra_item`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `compra_id` | integer | sim | → `compra` (some junto) |
| `item_id` | integer | sim | → `item` |
| `lista_item_id` | integer | não | → `lista_item` (fica vazia); quando veio da lista |
| `variante` | text | não |  |
| `unidade` | text | sim | `un`, `kg` |
| `quantidade` | numeric(10,3) | sim | `quantidade > 0` |
| `preco_unitario_centavos` | integer | sim | `preco_unitario_centavos >= 0` |
| `preco_cheio_centavos` | integer | não | `preco_cheio_centavos >= 0` |
| `da_lista` | boolean | não | vazia = desconhecido |
| `total_centavos` | integer | sim |  |
| `criado_em` | timestamptz | sim | padrão `now()` |
| `embalagem_qtd` | numeric(10,3) | não | `embalagem_qtd > 0` |
| `embalagem_unidade` | text | não | `g`, `kg`, `ml`, `l`, `un` |
| `preco_pendente` | boolean | sim | padrão `false`; o preço será informado depois |
| `unidades` | integer | não | `unidades > 0`; quantas peças, em item por kg |

- `(embalagem_qtd IS NULL) = (embalagem_unidade IS NULL)`

### `configuracao`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `chave` | text | sim | chave |
| `valor` | jsonb | sim | `dia_preferido`: 0 = segunda … 6 = domingo |

### `importacao`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `arquivo` | text | sim |  |
| `criada_em` | timestamptz | sim | padrão `now()` |

### `item`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `nome` | text | sim |  |
| `nome_normalizado` | text | sim | única; minúsculo, sem acento, espaços colapsados |
| `categoria_id` | integer | sim | → `categoria` |
| `unidade` | text | sim | `un`, `kg`; padrão `'un'` |
| `criado_em` | timestamptz | sim | padrão `now()` |
| `embalagem_qtd` | numeric(10,3) | não | `embalagem_qtd > 0`; a habitual |
| `embalagem_unidade` | text | não | `g`, `kg`, `ml`, `l`, `un` |
| `sugestao_adiada_em` | date | não |  |
| `sugestao_adiada_ate` | date | não | até quando a sugestão de recompra fica adiada |

- `(embalagem_qtd IS NULL) = (embalagem_unidade IS NULL)`

### `item_alias`

Outros nomes do item.

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `alias_normalizado` | text | sim | chave |
| `alias` | text | sim |  |
| `item_id` | integer | sim | → `item` (some junto) |

### `item_codigo`

Pares confirmados entre o código da nota e o item, por mercado.

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `mercado_id` | integer | sim | → `mercado` (some junto) |
| `codigo` | text | sim |  |
| `item_id` | integer | sim | → `item` (some junto) |

- chave: `mercado_id` e `codigo`

### `lista_item`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `item_id` | integer | sim | → `item` (some junto) |
| `quantidade` | text | não | texto livre |
| `prioritario` | boolean | sim | padrão `false` |
| `nesta_ida` | boolean | sim | padrão `false` |
| `status` | text | sim | `aberto`, `comprado`, `removido`; padrão `'aberto'` |
| `criado_em` | timestamptz | sim | padrão `now()` |
| `resolvido_em` | timestamptz | não |  |
| `origem` | text | sim | `app`, `alexa`; padrão `'app'` |
| `variante` | text | não |  |

- uma linha por `item_id` com `status = 'aberto'`

### `marmita`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `data` | date | sim |  |
| `em` | timestamptz | sim |  |
| `valor_centavos` | integer | sim | `valor_centavos > 0` |

### `mercado`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `nome` | text | sim | única |
| `criado_em` | timestamptz | sim | padrão `now()` |
| `cnpj` | text | não | `cnpj ~ '^[0-9]{14}$'`; única; aprendido da nota |

### `nfce_item`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `compra_id` | integer | sim | → `compra` (some junto) |
| `ordem` | integer | sim |  |
| `codigo` | text | não | do produto na loja |
| `descricao` | text | sim |  |
| `quantidade` | numeric(10,3) | sim | `quantidade > 0` |
| `unidade` | text | sim |  |
| `unitario_centavos` | integer | sim | `unitario_centavos >= 0`; preço cheio |
| `total_centavos` | integer | sim | `total_centavos >= 0`; antes do desconto |
| `compra_item_id` | integer | não | → `compra_item` (fica vazia); par confirmado |
| `desconto_centavos` | integer | não | `desconto_centavos >= 0`; vazia = a nota não diz |
| `ean` | text | não |  |

- únicas juntas: `compra_id` e `ordem`

### `operacao`

Mudanças enviadas pelo celular já aplicadas: reenviar não repete.

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | uuid | sim | chave |
| `tipo` | text | sim |  |
| `entidade_id` | integer | não |  |
| `encerrada` | boolean | sim | padrão `false` |
| `aplicada_em` | timestamptz | sim | padrão `now()` |

### `recarga`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `nome` | text | sim |  |
| `valor_centavos` | integer | sim | `valor_centavos > 0` |
| `dia` | integer | sim | `dia >= 1 AND dia <= 31` |
| `desde` | date | sim |  |
| `ate` | date | não | vazia = em vigor; editar encerra a linha e abre outra |

### `recarga_extra`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `nome` | text | sim |  |
| `valor_centavos` | integer | sim | `valor_centavos > 0` |
| `em` | timestamptz | sim |  |

### `reserva_marmitas`

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `mes` | date | sim | `EXTRACT(day FROM mes) = 1`; chave; vale até a próxima linha |
| `valor_centavos` | integer | sim | `valor_centavos >= 0`; 0 = sem reserva |

### `saldo_ajuste`

O saldo informado num momento.

| Coluna | Tipo | Obrigatória | Detalhes |
| --- | --- | --- | --- |
| `id` | integer | sim | chave |
| `em` | timestamptz | sim | padrão `now()` |
| `saldo_centavos` | integer | sim |  |
<!-- /generated -->
