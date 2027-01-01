// Integração: importação do histórico por CSV (docs/produto-v1.md, "Importação de histórico (CSV)").
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { after, before, beforeEach, describe, it } from 'node:test'
import { iniciarAmbiente, type Ambiente } from '../apoio/ambiente.ts'
import { clienteApi } from '../apoio/api.ts'

let amb: Ambiente
let api: ReturnType<typeof clienteApi>

before(async () => {
  amb = await iniciarAmbiente()
  api = clienteApi(amb.url)
})
after(() => amb.encerrar())
beforeEach(() => amb.limpar())

const CABECALHO = 'data,mercado,item,categoria,unidade,quantidade,preco_unitario,total_nota'

describe('importações', () => {
  it('o total é o mesmo do histórico de compras: o da nota e, sem ela, a soma dos itens', async () => {
    const conteudo = [
      CABECALHO,
      '2026-10-05,Atacado,Arroz,Mercearia,un,1,"24,90","30,00"',
      '2026-10-05,Atacado,Banana,Hortifruti,kg,"1,250","5,99","30,00"',
      '2026-10-12,Padaria,Pão,Padaria,un,2,"3,50",',
    ].join('\n')
    assert.equal((await api.post('/api/importacao', { arquivo: 'historico.csv', conteudo, confirmar: true })).status, 200)

    const { corpo: importacoes } = await api.get<{ arquivo: string; compras: number; total: number }[]>('/api/importacao')
    const { corpo: compras } = await api.get<{ total: number }[]>('/api/compras')
    // Itens da primeira: 24,90 + 7,49 = 32,39, mas a nota diz 30,00.
    assert.deepEqual(compras.map((c) => c.total).sort((a, b) => a - b), [700, 3_000])
    assert.deepEqual(importacoes.map((i) => [i.arquivo, i.compras, i.total]), [['historico.csv', 2, 3_700]])
  })

  it('o modelo de docs/ é lido sem nenhum erro', async () => {
    const conteudo = await readFile(new URL('../../docs/importacao-modelo.csv', import.meta.url), 'utf8')
    const { status, corpo } = await api.post<{ erros: unknown[]; compras: unknown[] }>('/api/importacao', { arquivo: 'modelo.csv', conteudo, confirmar: false })
    assert.deepEqual([status, corpo.erros, corpo.compras.length], [200, [], 2])
  })

  it('ponto é só de milhar: "4.59" é apontado como erro na prévia, e "1.234,56" é lido', async () => {
    const conteudo = [
      CABECALHO,
      '2026-10-05,Atacado,Arroz,Mercearia,un,1,4.59,',
      '2026-10-05,Atacado,Banana,Hortifruti,kg,1.25,"5,99",',
      '2026-10-12,Atacado,Freezer,Outros,un,1,"1.234,56",',
    ].join('\n')
    const { status, corpo } = await api.post<{ erros: { linha: number; mensagem: string }[] }>('/api/importacao', { arquivo: 'historico.csv', conteudo, confirmar: false })
    assert.equal(status, 200)
    assert.deepEqual(corpo.erros, [
      { linha: 2, mensagem: 'preco_unitario inválido (ex.: 4,59)' },
      { linha: 3, mensagem: 'quantidade inválida (ex.: 1,5)' },
    ])
  })

  it('outro nome conhecido não cria item, na prévia nem na gravação (#136)', async () => {
    const { corpo: arroz } = await api.post<{ itemId: number }>('/api/lista', { nome: 'Arroz', categoriaId: 6 })
    await api.post(`/api/itens/${arroz.itemId}/aliases`, { alias: 'Arroz branco' })
    const conteudo = [CABECALHO, '2026-10-05,Atacado,ARROZ  BRANCO,Mercearia,un,1,"24,90",', '2026-10-05,Atacado,Feijão,Mercearia,un,1,"8,90",'].join('\n')
    const previa = await api.post('/api/importacao', { conteudo })
    assert.deepEqual(previa.corpo.itensNovos, ['Feijão'])
    await api.post('/api/importacao', { conteudo, confirmar: true })
    const { corpo: itens } = await api.get<{ nome: string; compras: number }[]>('/api/itens')
    assert.deepEqual(itens.map((i) => [i.nome, i.compras]), [['Arroz', 1], ['Feijão', 1]])
  })

  it('data no futuro é apontada na prévia', async () => {
    const conteudo = [CABECALHO, '2999-01-01,Atacado,Arroz,Mercearia,un,1,"24,90",'].join('\n')
    assert.deepEqual((await api.post('/api/importacao', { conteudo })).corpo.erros, [{ linha: 2, mensagem: 'data no futuro' }])
  })
})
