#!/bin/sh
# A fixação do unimport na 7.1 (overrides no package.json) ainda é necessária? Roda na raiz do repo
# (`make unimport-fixado`). A 7.2 deixa de inserir os auto-imports depois de um tipo como
# Omit<Item, 'a' | 'b'> (unjs/unimport#602). Falha quando a versão mais nova passa a inserir.
# Se não der para saber (rede, registro, API mudou), só avisa.
set -u

grep -q '"unimport"' package.json || {
  echo "Sem fixação no package.json: nada a conferir."
  exit 0
}

versao=${UNIMPORT_VERSION:-latest}
probe=$(mktemp -d)
trap 'rm -rf "$probe"' EXIT
cd "$probe" || exit 1
echo '{"name":"probe","version":"1.0.0"}' >package.json
cat >probe.mjs <<'JS'
import { readFileSync } from 'node:fs'
import { createUnimport } from 'unimport'
const { version } = JSON.parse(readFileSync('node_modules/unimport/package.json', 'utf8'))
const u = createUnimport({ imports: [{ name: 'referencias', from: './precos' }] })
const code = `export async function f(sql) {
  const [item] = await sql<Omit<Item, 'a' | 'b'>[]>\`select 1\`
  const outros = await sql\`select 2\`
  return referencias(sql)
}
`
const inseriu = /import \{ referencias \}/.test((await u.injectImports(code)).code)
console.log(`${inseriu ? 'CORRIGIDO' : 'COM_BUG'} ${version}`)
JS

if ! log=$(npm install --ignore-scripts --no-audit --no-fund "unimport@$versao" 2>&1 && node probe.mjs 2>&1); then
  printf '::warning::Não deu para conferir a fixação do unimport:\n%s\n' "$log"
  exit 0
fi
case $log in
  *CORRIGIDO*)
    echo "::error::O unimport ${log##*CORRIGIDO } já insere o import: tire o override do package.json e o limite do renovate.json."
    exit 1
    ;;
  *COM_BUG*) echo "O unimport ${log##*COM_BUG } ainda tem o bug: a fixação continua." ;;
  *) printf '::warning::Resposta inesperada ao conferir o unimport:\n%s\n' "$log" ;;
esac
