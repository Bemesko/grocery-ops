// Integração: /readyz acompanha o banco e /healthz não (contrato de apps do homelab, ADR 033 de lá).
import assert from 'node:assert/strict'
import net from 'node:net'
import { after, before, describe, it } from 'node:test'
import postgres from 'postgres'
import { iniciarAmbiente, type Ambiente } from '../apoio/ambiente.ts'

const URL_ADMIN = process.env.TESTE_DATABASE_URL ?? 'postgres://app:app@127.0.0.1:5432/app'

/** Encaminha para o Postgres dos testes e sabe cair (recusa) ou travar (aceita e não responde). */
async function iniciarPonte() {
  const destino = new URL(URL_ADMIN)
  const abertas = new Set<net.Socket>()
  let modo: 'ok' | 'fora' | 'travado' = 'ok'
  const servidor = net.createServer((entrada) => {
    abertas.add(entrada)
    entrada.on('error', () => {})
    entrada.on('close', () => abertas.delete(entrada))
    if (modo === 'fora') return entrada.destroy()
    if (modo === 'travado') return entrada.resume()
    const saida = net.connect(Number(destino.port || 5432), destino.hostname)
    saida.on('error', () => entrada.destroy())
    saida.on('close', () => entrada.destroy())
    entrada.on('close', () => saida.destroy())
    entrada.pipe(saida).pipe(entrada)
  })
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
  return {
    porta: (servidor.address() as net.AddressInfo).port,
    mudar(novo: typeof modo) {
      modo = novo
      for (const s of abertas) s.destroy()
    },
    async fechar() {
      for (const s of abertas) s.destroy()
      await new Promise((ok) => servidor.close(ok))
    },
  }
}

let ponte: Awaited<ReturnType<typeof iniciarPonte>>
let amb: Ambiente

before(async () => {
  ponte = await iniciarPonte()
  amb = await iniciarAmbiente({}, { portaBanco: ponte.porta })
})
after(async () => {
  await amb?.encerrar()
  await ponte?.fechar()
})

async function consultar(rota: string, base = amb.url) {
  const r = await fetch(`${base}${rota}`)
  return { status: r.status, corpo: await r.text() }
}
async function esperarPronto(status: number, base = amb.url) {
  const limite = Date.now() + 30_000
  let ultimo = 0
  while (Date.now() < limite) {
    ultimo = (await consultar('/readyz', base)).status
    if (ultimo === status) return
    await new Promise((ok) => setTimeout(ok, 250))
  }
  assert.fail(`/readyz não chegou a ${status}: ${ultimo}`)
}

describe('prontidão', () => {
  it('responde 200 sem corpo com o banco no ar', async () => {
    assert.deepEqual(await consultar('/readyz'), { status: 200, corpo: '' })
  })

  it('responde 503 sem corpo com o banco fora, e o /healthz continua ok', async () => {
    ponte.mudar('fora')
    await esperarPronto(503)
    assert.deepEqual(await consultar('/readyz'), { status: 503, corpo: '' })
    assert.deepEqual(await consultar('/healthz'), { status: 200, corpo: 'ok' })
  })

  it('responde 503 dentro do tempo limite quando o banco aceita a conexão e não responde', async () => {
    ponte.mudar('travado')
    // As primeiras respostas ainda são da conexão derrubada, na hora; a que interessa é a que
    // ficou esperando a conexão nova e só terminou pelo tempo limite do app (2 s).
    const limite = Date.now() + 30_000
    let duracao = 0
    while (duracao < 1500) {
      assert.ok(Date.now() < limite, 'nenhuma consulta chegou a esperar pelo banco')
      const inicio = Date.now()
      assert.equal((await consultar('/readyz')).status, 503)
      duracao = Date.now() - inicio
      await new Promise((ok) => setTimeout(ok, 100))
    }
    assert.ok(duracao < 4000, `demorou ${duracao} ms`)
  })

  it('volta a 200 sozinho quando o banco volta', async () => {
    ponte.mudar('ok')
    await esperarPronto(200)
  })

  it('responde 503 com o banco no ar enquanto as migrações não terminam', async () => {
    // Segura a trava que o migrar() pede (server/utils/db.ts): a migração fica esperando.
    let trava!: postgres.Sql
    const outro = await iniciarAmbiente({}, {
      rotaDeSubida: '/healthz',
      antesDeSubir: async (urlBanco) => {
        trava = postgres(urlBanco, { max: 1 })
        await trava`select pg_advisory_lock(7316001)`
      },
    })
    try {
      assert.deepEqual(await consultar('/readyz', outro.url), { status: 503, corpo: '' })
      await trava`select pg_advisory_unlock(7316001)`
      await esperarPronto(200, outro.url)
    } finally {
      await trava.end()
      await outro.encerrar()
    }
  })
})
