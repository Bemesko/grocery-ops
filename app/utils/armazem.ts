// O que fica no celular (#22): a última foto do servidor, as operações por enviar e as recusadas.
// IndexedDB, e não localStorage: a gravação é atômica e o espaço é maior.
import type { Foto, Operacao } from '../../shared/utils/offline'

export interface Recusada {
  id: string
  op: Operacao
  mensagem: string
}

export interface Guardado {
  foto: Foto | null
  fila: Operacao[]
  recusadas: Recusada[]
  /** Operação já aplicada → id do que ela criou, para as que ainda apontam para ela. */
  ids: Record<string, number>
}

export interface Mudanca {
  guardar?: Operacao[]
  tirar?: string[]
  recusar?: Recusada[]
  tirarRecusadas?: string[]
  foto?: Foto
  ids?: Record<string, number>
}

let banco: Promise<IDBDatabase> | null = null

function conectar(): Promise<IDBDatabase> {
  banco ??= new Promise<IDBDatabase>((ok, falha) => {
    const pedido = indexedDB.open('grocery-ops', 1)
    pedido.onupgradeneeded = () => {
      pedido.result.createObjectStore('fila', { keyPath: 'id' })
      pedido.result.createObjectStore('recusadas', { keyPath: 'id' })
      pedido.result.createObjectStore('geral')
    }
    pedido.onsuccess = () => {
      // O iOS pode fechar a conexão com o app em segundo plano: abre outra na próxima vez.
      pedido.result.onclose = () => (banco = null)
      ok(pedido.result)
    }
    pedido.onerror = () => falha(pedido.error)
  }).catch((e) => {
    banco = null
    throw e
  })
  return banco
}

async function transacao(modo: IDBTransactionMode, acao: (loja: (nome: string) => IDBObjectStore) => void) {
  const db = await conectar()
  try {
    await new Promise<void>((ok, falha) => {
      const t = db.transaction(['fila', 'recusadas', 'geral'], modo)
      t.oncomplete = () => ok()
      t.onerror = () => falha(t.error)
      t.onabort = () => falha(t.error)
      acao((nome) => t.objectStore(nome))
    })
  } catch (e) {
    banco = null
    throw e
  }
}

export async function lerGuardado(): Promise<Guardado> {
  const r: Guardado = { foto: null, fila: [], recusadas: [], ids: {} }
  const ler = <T>(pedido: IDBRequest<T>, usar: (valor: T) => void) => (pedido.onsuccess = () => usar(pedido.result))
  await transacao('readonly', (loja) => {
    ler<Operacao[]>(loja('fila').getAll(), (v) => (r.fila = v))
    ler<Recusada[]>(loja('recusadas').getAll(), (v) => (r.recusadas = v))
    ler<Foto | undefined>(loja('geral').get('foto'), (v) => (r.foto = v ?? null))
    ler<Record<string, number> | undefined>(loja('geral').get('ids'), (v) => (r.ids = v ?? {}))
  })
  // `local` só diminui: é a ordem dos toques.
  r.fila.sort((a, b) => b.local - a.local)
  r.recusadas.sort((a, b) => b.op.local - a.op.local)
  return r
}

/** Tudo numa transação: a fila nunca perde uma operação sem que a foto nova já a contenha. */
export function gravar(m: Mudanca): Promise<void> {
  // Cópia simples: o IndexedDB não aceita os proxies reativos do Vue.
  const puro = JSON.parse(JSON.stringify(m)) as Mudanca
  return transacao('readwrite', (loja) => {
    for (const op of puro.guardar ?? []) loja('fila').put(op)
    for (const id of puro.tirar ?? []) loja('fila').delete(id)
    for (const r of puro.recusar ?? []) loja('recusadas').put(r)
    for (const id of puro.tirarRecusadas ?? []) loja('recusadas').delete(id)
    if (puro.foto) loja('geral').put(puro.foto, 'foto')
    if (puro.ids) loja('geral').put(puro.ids, 'ids')
  })
}
