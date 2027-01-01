# grocery-ops

PWA de lista de compras e acompanhamento do carrinho no mercado: lista compartilhada, modo mercado com o orçamento do VR, nota fiscal, gastos e sugestões de recompra. Roda no k3s do [homelab](https://github.com/Bemesko/homelab) e pode ser instalado no celular.

- [O que o app faz](docs/produto-v1.md) e [para onde ele vai](docs/produto.md)
- [Referência](docs/referencia.md): variáveis, rotas, métricas, regras e modelo de dados
- [Como trabalhar neste repositório](AGENTS.md)

É um Nuxt 4 como monolito: SPA e API (Nitro) no mesmo processo Node, com um Postgres qualquer. Lista e Mercado funcionam sem o servidor: as mudanças ficam no celular e são enviadas quando ele volta.

<!-- generated:estrutura -->
| Pasta | O que tem |
| --- | --- |
| `.github` | workflows do CI e da release |
| `app` | front (Vue): páginas, componentes e a fila das mudanças feitas sem conexão |
| `deploy/base` | o que o app entrega ao cluster: Deployment e Service |
| `docs` | especificação, direção do produto, referência gerada e modelo do CSV |
| `otel` | SDK do OpenTelemetry (pacote próprio, carregado com `node --import`) |
| `public` | estáticos; o `icon.svg` vira os ícones do PWA |
| `scripts` | ferramentas, conferências do CI e o gerador desta documentação |
| `server/api` | rotas da API |
| `server/db` | migrações do Postgres |
| `server/plugins` | o que roda na subida: migrações, telemetria e as rodadas da Alexa |
| `server/routes` | sondas `/healthz` e `/readyz` |
| `server/utils` | acesso ao banco, à SEFAZ e ao Home Assistant |
| `shared/contratos` | formato das respostas da API (`zod`) |
| `shared/types` | tipos da API |
| `shared/utils` | regras de cálculo puras, usadas no front e na API |
| `tests` | testes, um diretório por camada |
<!-- /generated -->

## Desenvolvimento (WSL)

O `npm` roda via Docker, na imagem do `Dockerfile`: não precisa instalar Node. Uma vez: `make deps && pre-commit install` e `make install`. Depois, `make dev`, com o app em `http://localhost:3000`.

O service worker só é gerado no build de produção: para testar a instalação do PWA, use `make run`.

<!-- generated:comandos -->
| Comando | O que faz |
| --- | --- |
| `make help` | Lista os targets |
| `make deps` | Instala as ferramentas (versões e sha256 fixados) em ~/.local/bin |
| `make lint` | Todos os hooks do pre-commit em todos os arquivos |
| `make docs` | Reescreve os blocos gerados da documentação (scripts/gerar-docs.ts) |
| `make validate` | kubeconform + kube-linter em deploy/base |
| `make release-anterior` | Extrai o código da última release em .cache/release/&lt;tag> |
| `make unit` | Testes das regras, da arquitetura e da comparação com a release com node --test (instala as dependências se faltarem) |
| `make tipos` | Checagem de tipos do app, do servidor e dos testes, e as regras que dependem dela |
| `make npm-fixado` | Falha quando a fixação "npm &lt;12" do renovate.json já pode sair (usa a rede) |
| `make unimport-fixado` | Falha quando a fixação do unimport na 7.1 já pode sair (usa a rede) |
| `make mutacao` | Estraga as regras de propósito e confere que algum teste percebe (BASE=origin/main: só o que mudou) |
| `make test` | Tudo que roda sem cluster (o lint já inclui o validate) |
| `make build-app` | nuxt build no container (o .output dos testes de integração e do Playwright) |
| `make integracao` | Testes de integração e de contrato (API, HA e SEFAZ falsos) |
| `make e2e-app` | Playwright no celular (375 px): lista, mercado, nota fiscal, gastos e ajustes |
| `make install` | npm ci no container Node fixado |
| `make db` | Sobe o Postgres local em background (porta 5432) |
| `make db-stop` | Para o Postgres local (os dados ficam em .data/postgres) |
| `make dev` | Nuxt em modo dev em http://localhost:3000 (rode `make install` antes) |
| `make build` | Build da imagem de produção (a mesma do release) |
| `make run` | Sobe a imagem de produção em http://localhost:8080 |
<!-- /generated -->

## Testes

| Camada | O que cobre |
| --- | --- |
| [Arquitetura](tests/arquitetura) e [tipos](tests/tipos) | as regras do repo que o código não garante sozinho |
| [Propriedades](tests/propriedades) | as leis da especificação, com entradas sorteadas; `FC_NUM_RUNS=5000` procura mais fundo |
| [Comparação com a release](tests/release) | cada função de `shared/utils` dá o mesmo resultado que na última release |
| [Mutação](tests/mutacao) | os próprios testes: estraga uma regra por vez, e algum teste tem de perceber |
| [Integração](tests/integracao) | API e Postgres de verdade, com o Home Assistant e a SEFAZ falsos; inclui pedidos sorteados e a comparação do celular com o servidor |
| [Leis do banco](tests/apoio/invariantes.ts) | conferidas por SQL independente depois de todo teste de integração e do Playwright |
| [Playwright](tests/e2e-app) | as telas num celular de 375 px |

Integração e Playwright usam o build de produção e o Postgres local: antes deles, `make db install build-app`.

<!-- generated:verificacoes -->
| Job do CI | O que confere |
| --- | --- |
| `lint` | Os hooks do pre-commit, os tipos e os testes que não precisam do app no ar |
| `fixes-release` | Um conserto diz qual release ele conserta (scripts/check-fixes-release.sh): alimenta a % de releases que dão certo no homelab |
| `npm-fixado` | O Renovate usa o npm 11 enquanto o 12 não resolver o lockfile (renovate.json) |
| `unimport-fixado` | O unimport está preso na 7.1 (package.json) enquanto a versão nova perder auto-imports |
| `app` | Integração, contrato e Playwright (tests/integracao, tests/e2e-app) com o build de produção, um Postgres de serviço e o HA e a SEFAZ falsos |
| `mutacao` | Teste de mutação só do que o PR mudou |
| `plataforma` | O workflow compartilhado do homelab (docs/adr/033 de lá): deploy/base segue o contrato da plataforma e, num k3s com um Postgres e um coletor, o app fica Available, /healthz e /readyz respondem, /readyz acompanha o banco, a API lê o seed das migrações e a telemetria chega |
| `ci-ok` | O único check pensado para ser obrigatório na main: um job pulado não pode travar o PR |

Hooks do pre-commit: `trailing-whitespace`; `end-of-file-fixer`; `mixed-line-ending`; `check-merge-conflict`; `check-executables-have-shebangs`; `check-yaml`; `check-json`; `detect-private-key`; gitleaks em todo arquivo versionado (segredos e dados pessoais); `yamllint`; `shellcheck`; `shfmt`; `actionlint`; kubeconfig não pode ser commitado; segredos do app ficam no homelab, criptografados; CSV de compras não pode ser commitado; kubeconform + kube-linter em deploy/.
<!-- /generated -->

## Deploy

Este repo segue o [contrato de plataforma](https://github.com/Bemesko/homelab/blob/main/docs/adr/033-app-platform-contract.md) do homelab: aqui ficam o código, o `Dockerfile` e `deploy/base`. O resto vem de lá. O repo e a imagem são públicos porque o ArgoCD não tem credencial para a conta pessoal.

<!-- generated:plataforma -->
| O que o app espera | Valor |
| --- | --- |
| Porta | `8080`, exposta pelo Service `grocery-ops` na 80 |
| Liveness | `GET /healthz`: O processo responde |
| Readiness | `GET /readyz`: Prontidão: 200 com o banco respondendo e migrado, 503 sem isso, sempre sem corpo |
| Usuário | uid 1000, com a raiz somente leitura; grava só em `/tmp` |
| Secret `grocery-ops-postgres-app` | o banco: qualquer Postgres serve; chave `uri` |
| ConfigMap `grocery-ops-otel` (opcional) | destino e ajustes da telemetria (`OTEL_*`) |
| Secret `grocery-ops-alexa` (opcional) | a lista da Alexa (`HA_URL`, `HA_TOKEN` e `HA_TODO_ENTITY`) |
<!-- /generated -->

Para uma versão nova, crie a tag num commit da `main`:

```bash
git switch main && git pull
git tag vX.Y.Z && git push origin vX.Y.Z
```

O [workflow](.github/workflows/release.yaml) publica a imagem, cria o GitHub Release e abre no homelab o PR com a tag e o digest.

## Lista da Alexa

O app lê a lista da Alexa pelo Home Assistant do cluster ([como funciona](docs/produto-v1.md#lista-da-alexa)). Para ligar:

1. No HA, crie um usuário só para o app (sem ser administrador) e, no perfil dele, um *long-lived access token*.
2. No repo do [homelab](https://github.com/Bemesko/homelab), edite o Secret (o `sops edit` abre descriptografado e criptografa ao salvar):

   ```bash
   sops edit kubernetes/workloads/apps/grocery-ops/alexa.sops.yaml
   ```

   - `HA_URL`: o Service do HA no cluster (`http://home-assistant.home-assistant.svc.cluster.local:8123`).
   - `HA_TOKEN`: o token do passo 1.
   - `HA_TODO_ENTITY`: o entity_id da lista (Configurações → Entidades → `todo.*`). Ele tem o e-mail da conta da Alexa: só neste arquivo criptografado.

3. Commit e merge lá. O app reinicia sozinho com os valores novos, sem release. Em Ajustes → "Lista da Alexa" aparece a última sincronização ou o erro.
