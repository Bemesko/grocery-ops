# grocery-ops

PWA de lista de compras e acompanhamento do carrinho no mercado. Roda no cluster k3s do homelab, em `https://grocery-ops.<sua-tailnet>`, e pode ser instalado no celular.

**Estado:** v1 conforme [docs/produto-v1.md](docs/produto-v1.md); próxima fase (despensa: não faltar nem desperdiçar) em [docs/produto.md](docs/produto.md): lista compartilhada, preparar a ida, modo mercado com orçamento do VR, resumo da compra, gastos do mês e importação de histórico por CSV.

## Stack

- **Nuxt 4 como monolito:** SPA (`ssr: false`) e API (Nitro, `server/api`) no mesmo processo Node e na mesma imagem.
- **PWA** com [`@vite-pwa/nuxt`](https://vite-pwa-org.netlify.app/frameworks/nuxt):
  - manifest e service worker com precache da casca (abre sem sinal no mercado);
  - Lista e Mercado funcionam sem o servidor: os dados ficam no celular e as mudanças são enviadas quando ele volta ([docs/produto-v1.md](docs/produto-v1.md), "Sem conexão");
  - ícones gerados no build a partir de [`public/icon.svg`](public/icon.svg).
- **Postgres** qualquer, via `DATABASE_URL`; o schema é migrado pelo app na subida ([server/db/migracoes.ts](server/db/migracoes.ts)). No cluster ele vem da plataforma do homelab.
- **OpenTelemetry**: traces (HTTP da API e cada consulta ao Postgres) e métricas (HTTP, runtime do Node e de negócio: compras, valor, itens do carrinho) por OTLP. O SDK fica em [otel/](otel/instrumentation.mjs) e só liga com `OTEL_EXPORTER_OTLP_ENDPOINT`. Logs saem em JSON no stdout com `trace_id`.

```
app/            front (Vue): app.vue, pages/
server/routes/  /healthz (o processo responde) e /readyz (o banco responde e está migrado)
server/api/     API (lista, itens, compras, saldo, gastos, importação)
server/db/      migrações do Postgres
shared/         código usado no front e na API (texto, busca, orçamento, tipos)
docs/           especificação da v1 e modelo de CSV
public/         estáticos (icon.svg → ícones do PWA)
otel/           SDK do OpenTelemetry (pacote próprio, carregado com node --import)
deploy/base/    o que o app entrega ao cluster: Deployment e Service (o resto é da plataforma do homelab)
```

## Desenvolvimento (WSL)

Não precisa instalar Node: o `npm` roda via Docker na mesma imagem do `Dockerfile`, fixada por digest.

```bash
make deps && pre-commit install   # uma vez: ferramentas de validação
make install                      # npm ci
make db                           # Postgres local em container (dados em .data/postgres)
make dev                          # http://localhost:3000 (sobe o make db)
make run                          # imagem de produção em http://localhost:8080 (raiz read-only, como no cluster)
make test                         # pre-commit (com kubeconform/kube-linter de deploy/base) e testes das regras
```

O service worker só é gerado no build de produção. Para testar a instalação do PWA, use `make run` ou o próprio cluster, que serve via HTTPS da tailnet.

## Testes

| Camada | Comando (WSL) | Onde roda | O que cobre |
| --- | --- | --- | --- |
| Unitários | `make unit` (dentro do `make test`) | todo PR (`lint`) | regras puras: orçamento, embalagem, NFC-e, casamento, Alexa |
| Arquitetura | `make unit` | todo PR (`lint`) | regras do repo que o código não garante sozinho: camadas, `shared/utils` puro, gravação pela fila, migração publicada, versões iguais, logs e testes que não verificam nada ([tests/arquitetura](tests/arquitetura)) |
| Tipos | `make tipos` | todo PR (`lint`) | tipos do app, do servidor e dos testes; contrato `zod` igual aos tipos do front; e regras que dependem de tipo: promessa sem `await`, `$fetch` com outro nome e texto livre no log ([tests/tipos](tests/tipos)) |
| Propriedades | `make unit` | todo PR (`lint`) | leis da especificação valem para entradas sorteadas, em todos os módulos de `shared/utils`; `FC_NUM_RUNS=5000` procura mais fundo |
| Comparação com a release | `make unit` | todo PR (`lint`) | cada função de `shared/utils` dá o mesmo resultado que na última release, com entradas sorteadas; mudança de propósito é declarada em [tests/release/mudancas.ts](tests/release/mudancas.ts) |
| Mutação | `make mutacao` (`BASE=origin/main`: só o que mudou) | todo PR (`mutacao`) e completa toda segunda | os próprios testes: estraga uma regra por vez e cobra que algum teste falhe; nota mínima por arquivo em [tests/mutacao/notas.json](tests/mutacao/notas.json) |
| Integração e contrato | `make integracao` | PRs e `main` (job `app`) | API real + Postgres; contrato das respostas com o front ([shared/contratos/api.ts](shared/contratos/api.ts), `zod`) e com o Home Assistant e a SEFAZ falsos |
| Leis do banco | `make integracao` e `make e2e-app` | PRs e `main` (job `app`) | depois de **todo** teste, SQL independente confere o que nunca pode acontecer (ex.: compra cancelada prendendo uma nota) e se Gastos, Compras e saldo contam a mesma história ([tests/apoio/invariantes.ts](tests/apoio/invariantes.ts)) |
| Fuzz da API | `make integracao` | PRs e `main` (job `app`) | pedidos sorteados em todas as rotas: nunca erro 500, resposta fora do contrato nem lei do banco quebrada; `FC_SEED=1 FC_NUM_RUNS=500` procura mais fundo |
| Modelo celular × servidor | `make integracao` | PRs e `main` (job `app`) | toques sorteados na Lista e no Mercado, enviados em lotes de qualquer tamanho: o que o celular mostra sem conexão é o que o servidor grava ([tests/integracao/modelo-offline.test.ts](tests/integracao/modelo-offline.test.ts)) |
| Playwright | `make e2e-app` | PRs e `main` (job `app`) | celular (375 px): lista, mercado, sem conexão, nota fiscal, gastos e ajustes |
| Cluster | job `plataforma` do CI | PRs e `main` | contrato de `deploy/base` e, num k3s, `/healthz`, `/readyz`, banco e telemetria |

Integração e Playwright sobem o build de produção (`.output`) com um banco novo e o HA e a SEFAZ falsos ([tests/apoio](tests/apoio)). Eles precisam do Postgres do `make db`:

```bash
make db install build-app
make integracao
make e2e-app                      # na imagem oficial do Playwright (por digest); relatório em tests/e2e-app/relatorio
```

Eles rodam no CI (job `app`) em PRs e na `main`; rode também no WSL antes de abrir o PR, para não descobrir a falha só no CI.

## Deploy

O cluster é o do [Bemesko/homelab](https://github.com/Bemesko/homelab), e este repo segue o [contrato de plataforma](https://github.com/Bemesko/homelab/blob/main/docs/adr/033-app-platform-contract.md) dele: aqui ficam o código, o `Dockerfile` e `deploy/base`. O namespace, o Postgres com backup, o endereço na tailnet, o login, a telemetria e as sondas vêm de lá, de um arquivo só (`kubernetes/apps/catalog/grocery-ops.yaml`).

Para uma versão nova, crie a tag num commit da `main`:

```bash
git switch main && git pull
git tag vX.Y.Z && git push origin vX.Y.Z
```

O workflow [release](.github/workflows/release.yaml) publica `ghcr.io/bemesko/grocery-ops:vX.Y.Z`, cria o GitHub Release e avisa o homelab, que abre o PR com a tag e o digest. Nada é commitado neste repo.

O CI ([ci.yaml](.github/workflows/ci.yaml)) roda o pre-commit, os testes e o workflow compartilhado do homelab, que confere o contrato e sobe o app num k3s.

### O que o app espera do cluster

| | |
|---|---|
| Porta | `8080`, exposta pelo Service `grocery-ops` na 80 |
| Saúde | `GET /healthz`: o processo responde. `GET /readyz`: o banco responde e as migrações foram aplicadas (503 sem isso) |
| Usuário | não-root (`node`, uid 1000); raiz somente leitura, `/tmp` em `emptyDir` |
| Banco | Secret `grocery-ops-postgres-app`, chave `uri`: qualquer Postgres serve |
| Telemetria | ConfigMap opcional `grocery-ops-otel` com variáveis `OTEL_*` |
| Lista da Alexa | Secret opcional `grocery-ops-alexa` com `HA_URL`, `HA_TOKEN` e `HA_TODO_ENTITY` |
| Repo e imagem | públicos: o ArgoCD não tem credencial para a conta pessoal |

## Lista da Alexa

A lista de compras da Alexa sincroniza com o Home Assistant do cluster, que a expõe como uma entidade `todo.*`. O app consulta essa lista a cada minuto (e quando é aberto), põe os itens pendentes na lista do app e os marca como concluídos no HA (detalhes em [docs/produto-v1.md](docs/produto-v1.md), "Lista da Alexa").

1. No HA, crie um usuário só para o app (sem ser administrador) e, no perfil dele, um *long-lived access token*.
2. No repo do [homelab](https://github.com/Bemesko/homelab), edite o Secret (o `sops edit` abre descriptografado e criptografa ao salvar):

   ```bash
   sops edit kubernetes/workloads/apps/grocery-ops/alexa.sops.yaml
   ```

   - `HA_URL`: o Service do HA no cluster (`http://home-assistant.home-assistant.svc.cluster.local:8123`).
   - `HA_TOKEN`: o token do passo 1.
   - `HA_TODO_ENTITY`: o entity_id da lista (Configurações → Entidades → `todo.*`). Ele tem o e-mail da conta da Alexa: só neste arquivo criptografado.

3. Commit e merge lá. O app reinicia sozinho com os valores novos, sem release. Em Ajustes → "Lista da Alexa" aparece a última sincronização ou o erro.
