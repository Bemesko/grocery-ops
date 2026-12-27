#!/usr/bin/env bash
# Um PR que parece conserto de algo publicado diz qual release ele conserta: é daí que o homelab tira a % de releases
# que dão certo e o tempo de conserto (Bemesko/homelab, docs/adr/041).
#
#   scripts/check-fixes-release.sh <número do PR>
#
# Lê o PR pela API, e não pelo evento: depois de editar a descrição, basta rodar o job de novo.
set -euo pipefail

repo="${GITHUB_REPOSITORY:?}"
pr="$(gh api "repos/${repo}/pulls/${1:?número do PR}")"
title="$(jq -r .title <<<"${pr}")"
branch="$(jq -r .head.ref <<<"${pr}")"
# Sem \r (descrição editada no navegador) e sem comentários HTML.
body="$(jq -r '(.body // "") | gsub("\r"; "") | gsub("(?s)<!--.*?-->"; "")' <<<"${pr}")"

falha() {
  echo "::error::$1"
  cat <<'AJUDA'
Ponha uma destas linhas na descrição do PR e rode só este job de novo:
  Fixes-release: #85       o PR deste repo que causou o problema
  Fixes-release: v1.2.0    ou a versão que chegou com ele
  Fixes-release: none      não conserta um release (por exemplo, o bug sempre existiu)
AJUDA
  exit 1
}

linhas="$(grep -iE '^[[:space:]]*fixes-release:' <<<"${body}" || true)"
if [[ -n "${linhas}" ]]; then
  while IFS= read -r linha; do
    grep -qiE ':[[:space:]]*none[[:space:]]*$|#[0-9]+|\bv[0-9]+\.[0-9]+\.[0-9]+\b' <<<"${linha}" || falha "não entendi '${linha}'"
  done <<<"${linhas}"
  echo "ok: ${linhas}"
  exit 0
fi

if [[ "${branch}" =~ ^(renovate|dependabot)/ ]]; then
  echo "ok: PR automático"
  exit 0
fi
if ! grep -qiE '^(fix|hotfix|revert|conserta|corrige)\b' <<<"${title}" && [[ ! "${branch}" =~ ^(fix|hotfix|revert)[/-] ]]; then
  echo "ok: não parece conserto"
  exit 0
fi
arquivos="$(gh api --paginate "repos/${repo}/pulls/$1/files?per_page=100" --jq '.[].filename')"
if ! grep -vE '\.md$' <<<"${arquivos}" | grep -qE '^(app|server|shared|public|otel|deploy)/|^(Dockerfile|package(-lock)?\.json|nuxt\.config\.ts)$'; then
  echo "ok: não muda nada publicado"
  exit 0
fi
falha "Este PR parece um conserto e não diz qual release ele conserta."
