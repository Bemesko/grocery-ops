// `make mutacao`: estraga as regras de propósito, uma mudança por vez, e confere que algum teste
// percebe. Com .cache/mutacao/mudados (BASE=...), só as regras que aquele diff alcança.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { alvosDe, ehRegra, notasDe, reprovados, sobras, type Relatorio } from './regras.ts'

const [listaDeMudados] = process.argv.slice(2)
const minimas: Record<string, number> = JSON.parse(readFileSync('tests/mutacao/notas.json', 'utf8'))
const todas = ['shared/utils', 'server/utils'].flatMap((d) => readdirSync(d).map((a) => `${d}/${a}`)).filter(ehRegra)

const sobrando = sobras(minimas, todas)
if (sobrando.length) {
  console.error(`tests/mutacao/notas.json cita arquivos que não existem: ${sobrando.join(', ')}. Tire as entradas.`)
  process.exit(1)
}

const ler = (caminho: string) => (existsSync(caminho) ? readFileSync(caminho, 'utf8') : null)
const alvos = listaDeMudados ? alvosDe(readFileSync(listaDeMudados, 'utf8').split('\n').filter(Boolean), todas, ler) : todas
if (!alvos.length) {
  console.log('Nenhuma regra nem teste de regra mudou: nada a conferir.')
  process.exit(0)
}

console.log(`Mutação em ${alvos.length} de ${todas.length} arquivos: ${alvos.join(', ')}`)
// Sorteios fixos: a nota só muda se o código ou os testes mudarem.
const env = { ...process.env, FC_SEED: '20261226', FC_NUM_RUNS: '100' }
const stryker = spawnSync('npx', ['stryker', 'run', 'tests/mutacao/stryker.json', '--mutate', alvos.join(',')], { stdio: 'inherit', env })
if (stryker.status !== 0) process.exit(stryker.status ?? 1)

const relatorio: Relatorio = JSON.parse(readFileSync('.cache/mutacao/relatorio.json', 'utf8'))
const resultados = notasDe(relatorio, minimas)
if (resultados.length !== alvos.length) {
  console.error(`O Stryker conferiu ${resultados.length} arquivos, e eram ${alvos.length}.`)
  process.exit(1)
}
for (const r of resultados) console.log(`${r.nota < r.minima ? '✖' : '✔'} ${r.arquivo}: ${r.nota} (mínima ${r.minima})`)
const ruins = reprovados(resultados)
if (ruins.length) {
  for (const r of ruins) console.error(`\n${r.arquivo}: ${r.nota}, abaixo de ${r.minima}. Nenhum teste percebeu:\n  ${r.vivos.join('\n  ')}`)
  console.error('\nEscreva ou conserte o teste que deveria perceber. Não baixe a nota em tests/mutacao/notas.json sem a aprovação do dono.')
  process.exit(1)
}
