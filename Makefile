# Rode no WSL. O CI chama os mesmos scripts.
# Node não precisa estar instalado: npm roda na mesma imagem (por digest) do Dockerfile.
SHELL := /usr/bin/env bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help

export PATH := $(HOME)/.local/bin:$(PATH)

NODE_IMAGE := node:26.13.0-alpine@sha256:8996bb5821d62a8fd9bb27c1cb07462f3fdce6e47d640c6a881ead0b064ce216
# Navegadores do Playwright: a imagem oficial na mesma versão do @playwright/test do package.json.
PLAYWRIGHT_IMAGE := mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199
NODE_RUN := docker run --rm -v $(CURDIR):/app -w /app -e npm_config_cache=/tmp/.npm -e npm_config_update_notifier=false

# Postgres local (a mesma major do banco da plataforma do homelab), dados em .data/postgres.
POSTGRES_IMAGE := postgres:18.1-alpine@sha256:aa6eb304ddb6dd26df23d05db4e5cb05af8951cda3e0dc57731b771e0ef4ab29
DB_CONTAINER := grocery-ops-db
# App e banco na mesma rede Docker, conexão pelo nome do container (não depende de host.docker.internal).
DB_NETWORK := grocery-ops
DB_URL := postgres://app:app@$(DB_CONTAINER):5432/app
DB_ENV := --network $(DB_NETWORK) -e DATABASE_URL=$(DB_URL)

.PHONY: help deps lint validate docs release-anterior unit tipos mutacao test install dev build run db db-stop build-app integracao e2e-app npm-fixado unimport-fixado

help: ## Lista os targets
	@grep -hE '^[a-z0-9-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}'

deps: ## Instala as ferramentas (versões e sha256 fixados) em ~/.local/bin
	./scripts/setup-tools.sh

lint: ## Todos os hooks do pre-commit em todos os arquivos
	pre-commit run --all-files

docs: ## Reescreve os blocos gerados da documentação (scripts/gerar-docs.ts)
	@test -d node_modules || $(NODE_RUN) $(NODE_IMAGE) npm ci --ignore-scripts
	$(NODE_RUN) $(NODE_IMAGE) node scripts/gerar-docs.ts

validate: ## kubeconform + kube-linter em deploy/base
	./scripts/validate-manifests.sh

# O que já está em produção, para os testes que comparam com ele (tests/release e migração publicada).
RELEASE_ANTERIOR = $(shell git describe --tags --abbrev=0 --match 'v*.*.*')
release-anterior: ## Extrai o código da última release em .cache/release/<tag>
	@test -n "$(RELEASE_ANTERIOR)" || { echo 'Sem tag de release: rode git fetch --tags' >&2; exit 1; }
	@mkdir -p .cache/release/$(RELEASE_ANTERIOR)
	@git archive $(RELEASE_ANTERIOR) shared server/db tests/mutacao tests/apoio tests/arquitetura | tar -x -C .cache/release/$(RELEASE_ANTERIOR)
	@echo $(RELEASE_ANTERIOR) > .cache/release/TAG

unit: release-anterior ## Testes das regras, da arquitetura e da comparação com a release com node --test (instala as dependências se faltarem)
	@test -d node_modules || $(NODE_RUN) $(NODE_IMAGE) npm ci --ignore-scripts
	$(NODE_RUN) $(NODE_IMAGE) node --test 'tests/*.test.ts' 'tests/propriedades/*.test.ts' 'tests/arquitetura/*.test.ts' 'tests/release/*.test.ts' 'tests/mutacao/*.test.ts'

tipos: ## Checagem de tipos do app, do servidor e dos testes, e as regras que dependem dela
	@test -d node_modules || $(NODE_RUN) $(NODE_IMAGE) npm ci --ignore-scripts
	$(NODE_RUN) $(NODE_IMAGE) sh -c 'npx nuxt prepare && npx vue-tsc --noEmit -p .nuxt/tsconfig.app.json && npx vue-tsc --noEmit -p .nuxt/tsconfig.server.json && npx tsc -p tests/tsconfig.json && node --test "tests/tipos/*.test.ts"'

npm-fixado: ## Falha quando a fixação "npm <12" do renovate.json já pode sair (usa a rede)
	$(NODE_RUN) $(NODE_IMAGE) ./scripts/check-npm-pin.sh

unimport-fixado: ## Falha quando a fixação do unimport na 7.1 já pode sair (usa a rede)
	$(NODE_RUN) $(NODE_IMAGE) ./scripts/check-unimport-pin.sh

# Demora minutos: fora do `make test`. Com BASE=origin/main, só o que o diff alcança (o que o CI faz no PR).
mutacao: ## Estraga as regras de propósito e confere que algum teste percebe (BASE=origin/main: só o que mudou)
	@test -d node_modules || $(NODE_RUN) $(NODE_IMAGE) npm ci --ignore-scripts
	@mkdir -p .cache/mutacao
	$(if $(BASE),git diff --name-only --merge-base '$(BASE)' > .cache/mutacao/mudados)
	$(NODE_RUN) $(NODE_IMAGE) node tests/mutacao/rodar.ts $(if $(BASE),.cache/mutacao/mudados)

test: lint unit tipos ## Tudo que roda sem cluster (o lint já inclui o validate)

# Testes de integração (API + Postgres + HA e SEFAZ falsos) e Playwright: sobem o build de
# produção (.output) com um banco novo por arquivo de teste. Precisam de `make install`, de
# `make build-app` e de um Postgres em TESTE_DATABASE_URL (localmente, o do `make db`).
TESTE_DATABASE_URL ?= postgres://app:app@127.0.0.1:5432/app
TESTE_RUN := $(NODE_RUN) --network host -e TESTE_DATABASE_URL=$(TESTE_DATABASE_URL)

build-app: ## nuxt build no container (o .output dos testes de integração e do Playwright)
	$(NODE_RUN) $(NODE_IMAGE) npx nuxt build

integracao: ## Testes de integração e de contrato (API, HA e SEFAZ falsos)
	$(TESTE_RUN) $(NODE_IMAGE) node --test --test-concurrency=2 'tests/integracao/*.test.ts'

e2e-app: ## Playwright no celular (375 px): lista, mercado, nota fiscal, gastos e ajustes
	$(TESTE_RUN) -e HOME=/tmp $(PLAYWRIGHT_IMAGE) npx playwright test -c tests/e2e-app

install: ## npm ci no container Node fixado
	$(NODE_RUN) $(NODE_IMAGE) npm ci

db: ## Sobe o Postgres local em background (porta 5432)
	@docker network inspect $(DB_NETWORK) >/dev/null 2>&1 || docker network create $(DB_NETWORK) >/dev/null
	@docker start $(DB_CONTAINER) >/dev/null 2>&1 || docker run -d --name $(DB_CONTAINER) -p 5432:5432 \
		--network $(DB_NETWORK) \
		-e POSTGRES_USER=app -e POSTGRES_PASSWORD=app -e POSTGRES_DB=app \
		-v $(CURDIR)/.data/postgres:/var/lib/postgresql $(POSTGRES_IMAGE) >/dev/null
	@docker network connect $(DB_NETWORK) $(DB_CONTAINER) >/dev/null 2>&1 || true
	@echo "Postgres em localhost:5432 (app/app)"

db-stop: ## Para o Postgres local (os dados ficam em .data/postgres)
	docker stop $(DB_CONTAINER)

dev: db ## Nuxt em modo dev em http://localhost:3000 (rode `make install` antes)
	$(NODE_RUN) -it -p 3000:3000 $(DB_ENV) $(NODE_IMAGE) npx nuxt dev --host 0.0.0.0

build: ## Build da imagem de produção (a mesma do release)
	docker build -t grocery-ops:local .

run: build db ## Sobe a imagem de produção em http://localhost:8080
	docker run --rm -it -p 8080:8080 --read-only --tmpfs /tmp $(DB_ENV) grocery-ops:local
