#!/bin/sh
# A fixação "npm": "<12" do renovate.json ainda é necessária? Roda na raiz do repo (`make npm-fixado`).
# O npm 12 recusa o @parcel/watcher-wasm (EALLOWREMOTE) ao recalcular só o lockfile, como o Renovate faz.
# Falha quando o npm 12 passa a aceitar. Se não der para saber (rede, registro), só avisa.
set -u

grep -q '"npm": "<12"' renovate.json || {
  echo "Sem fixação no renovate.json: nada a conferir."
  exit 0
}

npm12=${NPM12:-npx -y npm@12}
probe=$(mktemp -d)
trap 'rm -rf "$probe"' EXIT
cd "$probe" || exit 1
echo '{"name":"probe","version":"1.0.0","dependencies":{"@parcel/watcher-wasm":"2.6.0"}}' >package.json

# shellcheck disable=SC2086 # o comando tem mais de uma palavra
if log=$($npm12 install --package-lock-only --ignore-scripts --no-audit --no-fund 2>&1); then
  echo "::error::O npm 12 já aceita o pacote: tire \"constraints\" do renovate.json (e este job, se quiser)."
  exit 1
fi
case $log in
  *EALLOWREMOTE*) echo "O npm 12 ainda recusa o pacote: a fixação continua." ;;
  *) printf '::warning::Não deu para conferir a fixação do npm:\n%s\n' "$log" ;;
esac
