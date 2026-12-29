# Contexto

PWA de lista de compras e acompanhamento do carrinho (`grocery-ops`), publicado no k3s do homelab (`Bemesko/homelab`). Este repo segue o contrato de plataforma de lá (`docs/adr/033`): entrega o código, o `Dockerfile` e `deploy/base`. O homelab dá o resto (Postgres com backup, Ingress, login, telemetria, sondas e SLO) a partir de `kubernetes/apps/catalog/grocery-ops.yaml`, que fixa a tag e o digest. A especificação do produto está em `docs/produto-v1.md`.

# Stack

- Nuxt 4 como monolito: SPA (`ssr: false`) + API Nitro (`server/api`) num processo Node; PWA via `@vite-pwa/nuxt`
- Imagem `node:26-alpine` por digest, a mesma no `Dockerfile` e no `Makefile` (npm roda via Docker, sem Node local)
- Postgres qualquer via `DATABASE_URL` (driver `postgres`, migrações em `server/db/migracoes.ts`). O app não depende de operador nem de provedor de banco
- OpenTelemetry: traces e métricas por OTLP, ligados só com `OTEL_EXPORTER_OTLP_ENDPOINT`. O SDK fica em `otel/` (pacote próprio, carregado com `node --import`); o app só usa `@opentelemetry/api` (`server/utils/telemetria.ts`). Logs vão em JSON para o stdout, com `trace_id`, e não por OTLP: o coletor do cluster já lê os logs dos pods

# Estrutura

- `app/`: front Vue (`app.vue`, `pages/`, `components/`); `shared/`: código usado no front e na API
- Lista e Mercado são *offline-first* (#22): a tela é `projetar(foto, fila)` (`shared/utils/offline.ts`), todo toque vira uma operação no IndexedDB (`app/composables/useOffline.ts`) e o envio é `POST /api/sincronizar` (`server/utils/sincronizacao.ts`). Ação nova: além dos efeitos em `projetar` e em `executar`, ela entra nos toques de `tests/integracao/modelo-offline.test.ts`, que sorteia sequências e exige que enviar a fila nunca mude a tela. Achou diferença? Decida qual dos dois lados segue a especificação e conserte o outro; não tire o campo da comparação
- `server/routes/healthz.get.ts` (o processo responde) e `readyz.get.ts` (o banco responde e está migrado; `bancoPronto` em `server/utils/db.ts`): probes e e2e
- `deploy/base`: só o Deployment e o Service, com a imagem no placeholder `app-image`. Contratos: Secret `grocery-ops-postgres-app` (chave `uri`, obrigatório: sem ele o pod não sobe), ConfigMap opcional `grocery-ops-otel` (variáveis `OTEL_*`) e Secret opcional `grocery-ops-alexa` (`HA_URL`, `HA_TOKEN`, `HA_TODO_ENTITY`: lista da Alexa via Home Assistant). Os três são criados pelo homelab
- `.github/workflows/release.yaml`: o push de uma tag `vX.Y.Z` num commit da `main` é a release (workflow compartilhado `lib-app-release` do homelab): imagem → GitHub Release → PR no homelab com a tag e o digest

# Restrições

- PR que conserta algo publicado leva na descrição `Fixes-release: #85` (o PR que quebrou), `Fixes-release: v1.2.0` (a versão) ou `Fixes-release: none` (não conserta um release). O CI cobra (`scripts/check-fixes-release.sh`)
- **Quando um teste de arquitetura falhar, conserte a mudança, não o teste.** NUNCA acrescente uma exceção, nem afrouxe, pule ou apague uma regra de `tests/arquitetura` ou de `tests/tipos`, sem o dono ter aprovado aquela mudança na conversa. Se a regra parecer errada ou não puder ser cumprida, pare e pergunte. CI verde nunca é o motivo
- A imagem da app nunca é escrita aqui: nada de `images:` em `deploy/base`
- Repo e pacote GHCR públicos (o ArgoCD não tem credencial para a conta pessoal)
- Nunca versionar o nome da tailnet (`*.ts.net`), hostname, usuário ou kubeconfig
- Nenhum segredo neste repo, nem criptografado: os do app ficam no homelab, em `kubernetes/workloads/apps/grocery-ops`. O entity_id da lista da Alexa tem um e-mail e conta como segredo
- `deploy/base` não leva Ingress, banco, namespace nem recurso de cluster: o CI (`lib-app-ci`) recusa
- Manifests passam no `.kube-linter.yaml`: probes, requests, `runAsNonRoot`, `readOnlyRootFilesystem`, `drop: [ALL]`
- Dados pessoais (compras, CSV de histórico) nunca no repo: o repo é público

# Testes

- `make test` (WSL): pre-commit completo, incluindo kubeconform + kube-linter de `deploy/base`, e os testes das regras
- `tests/release` compara cada função de `shared/utils` com a da última release. Mudou o resultado de propósito? Declare em `tests/release/mudancas.ts` só a mudança que foi pedida, com a issue; se o teste acusar outra função, conserte o código. Função nova entra em `casos`
- `make mutacao BASE=origin/main` estraga de propósito as regras que você mudou, ou cujo teste você mudou, e reprova se nenhum teste percebe. Reprovou? A saída lista o que passou: escreva o teste que falta. Nunca baixe uma nota de `tests/mutacao/notas.json`, nem use `Stryker disable`, sem a aprovação do dono na conversa. Arquivo novo precisa de 80
- `make tipos` confere os tipos do app, do servidor e dos testes. Consulta ao banco leva o tipo da linha: sql<Linha[]>`...`. Tipo novo em `shared/types/api.ts` com schema `zod` entra em `tests/tipos/contratos.ts`, que exige que os dois sejam iguais
- `tests/arquitetura`: as regras deste repo como testes, no `make unit`. Regra nova é um teste ali, com um caso ruim que falha, e não só uma frase num documento. A regra que depende do tipo de um valor vai em `tests/tipos`. Precisa das tags (`git fetch --tags`): compara com a última release
- `make integracao` e `make e2e-app` (WSL, depois de `make db install build-app`): integração + contrato (API real, Postgres, HA e SEFAZ falsos em `tests/apoio`, schemas `zod` em `shared/contratos`) e Playwright no celular. No CI rodam em PRs e na `main` (job `app`): rode os dois no WSL antes de abrir o PR. Mudou o formato de uma resposta da API? Atualize `shared/contratos/api.ts`
- `tests/apoio/invariantes.ts`: leis do banco, conferidas ao fim de todo teste de integração e do Playwright. Quebrou? Conserte o código que gravou aquilo; nunca tire nem afrouxe uma lei sem a aprovação do dono na conversa. Lei nova entra em `LEIS` com um caso ruim em `tests/integracao/invariantes.test.ts`
- `tests/integracao/fuzz.test.ts` manda pedidos sorteados a toda rota de `server/api`. Campo novo num corpo entra em `CAMPOS`; GET novo precisa de contrato em `LEITURAS` (`tests/apoio/rotas.ts`). Corpo se lê com `lerCorpo(event)`, não com `readBody`
- Regra nova em `shared/utils`: além dos exemplos, escreva uma propriedade (`tests/propriedades`, com `fast-check` e os geradores de `tests/apoio/geradores*.ts`; `make unit` roda). Ela vem da especificação, não do código: cite a seção. Se depende de um caso raro, conte quantas vezes ele apareceu. Falhou? A saída traz a semente e o menor caso, que vira também um teste de exemplo
- Fixtures de NFC-e são sempre fictícias (`tests/fixtures`): nunca uma nota real
- `make run`: imagem de produção com raiz read-only, como no cluster, com o Postgres do `make db`
- CI `npm-fixado`: o Renovate está preso no npm 11 (`constraints` no `renovate.json`). O job falha, em qualquer PR, quando o npm 12 passa a aceitar o que hoje recusa: aí é tirar a fixação
- CI `unimport-fixado`: o `unimport` está preso na 7.1 (`overrides` no `package.json` e limite no `renovate.json`). O job falha, em qualquer PR, quando a versão mais nova voltar a inserir os imports: aí é tirar as duas entradas
- CI `plataforma` (workflow compartilhado `lib-app-ci` do homelab): contrato de `deploy/base` e, num k3s com um Postgres e um coletor, `/healthz`, `/readyz` acompanhando o banco, API com o seed e traces e métricas chegando
