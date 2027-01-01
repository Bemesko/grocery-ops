#!/usr/bin/env bash
# Passa o gitleaks (regras em .gitleaks.toml) em todo arquivo versionado, como está no índice. O hook padrão só lê o
# diff preparado para commit, que no CI é vazio: lá ele não conferia nada. O pre-commit põe o gitleaks fixado no PATH.
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
copia="$(mktemp -d)"
trap 'rm -rf "${copia}"' EXIT
# Só o que o git conhece: .env, .data/ e o resto do que é ignorado ficam de fora.
git checkout-index --all --prefix="${copia}/"
cd "${copia}"
# --redact: o log do CI é público.
gitleaks dir . --config .gitleaks.toml --redact --no-banner --verbose
