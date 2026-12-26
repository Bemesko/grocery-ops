// As regras de shared/utils em duas versões: a deste código e a da última release (Makefile, `release-anterior`).
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const RAIZ = new URL('../../', import.meta.url)
const PASTA = new URL('.cache/release/', RAIZ)

/** Tag da última release. */
export function tagDaRelease(): string {
  const arquivo = new URL('TAG', PASTA)
  if (!existsSync(arquivo)) throw new Error('Sem o código da última release: rode `git fetch --tags && make release-anterior`.')
  return readFileSync(arquivo, 'utf8').trim()
}

/** Módulo do código da última release. */
export const daRelease = (caminho: string) => import(new URL(`${tagDaRelease()}/${caminho}`, PASTA).href)

export type Regras = typeof import('../../shared/utils/budget.ts') &
  typeof import('../../shared/utils/busca.ts') &
  typeof import('../../shared/utils/casamento.ts') &
  typeof import('../../shared/utils/chaveNfce.ts') &
  typeof import('../../shared/utils/comparacao.ts') &
  typeof import('../../shared/utils/datas.ts') &
  typeof import('../../shared/utils/embalagem.ts') &
  typeof import('../../shared/utils/estimativas.ts') &
  typeof import('../../shared/utils/itemDoTexto.ts') &
  typeof import('../../shared/utils/notaFiscal.ts') &
  typeof import('../../shared/utils/numero.ts') &
  typeof import('../../shared/utils/offline.ts') &
  typeof import('../../shared/utils/periodos.ts') &
  typeof import('../../shared/utils/recargas.ts') &
  typeof import('../../shared/utils/recompra.ts') &
  typeof import('../../shared/utils/reserva.ts') &
  typeof import('../../shared/utils/texto.ts')

/** Tudo o que shared/utils exporta, num objeto só (o Nuxt também junta os nomes, então não há repetidos). */
async function juntar(pasta: URL): Promise<Regras> {
  const modulos = await Promise.all(
    readdirSync(pasta).filter((a) => a.endsWith('.ts')).map((a) => import(new URL(a, pasta).href)),
  )
  return Object.assign({}, ...modulos)
}

export const regrasDeAgora = () => juntar(new URL('shared/utils/', RAIZ))
export const regrasDaRelease = () => juntar(new URL(`${tagDaRelease()}/shared/utils/`, PASTA))
