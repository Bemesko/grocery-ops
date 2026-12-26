// Leitura da NFC-e: chave de acesso e página da consulta pública (fixture fictícia).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { digitoChave, formatarChave, formatarCnpj, lerChave } from '../shared/utils/chaveNfce.ts'
import { detectarPagina, lerPaginaNfce } from '../server/utils/paginaNfce.ts'
import { ehLinkDoQr, pagoNaLinha, urlNfceDoTexto } from '../shared/utils/notaFiscal.ts'

const CHAVE = '42261111222333000181650010000012341123456788'
const ler = (nome: string) => readFileSync(new URL(`./fixtures/${nome}`, import.meta.url), 'utf8')
const detalhada = ler('nfce-detalhada-ficticia.html')
const simples = ler('nfce-ficticia.html')

describe('lerChave', () => {
  it('confere o dígito e separa os campos', () => {
    assert.equal(digitoChave(CHAVE.slice(0, 43)), 8)
    assert.deepEqual(lerChave(CHAVE), {
      chave: CHAVE,
      uf: '42',
      mes: '2026-11',
      cnpj: '11222333000181',
      modelo: '65',
      serie: 1,
      numero: 1234,
    })
  })
  it('aceita a chave impressa, com espaços, e o QR do formato nacional', () => {
    assert.equal(lerChave(formatarChave(CHAVE))?.chave, CHAVE)
    assert.equal(lerChave(`https://sat.sef.sc.gov.br/nfce/consulta?p=${CHAVE}|2|1|1|ABCDEF`)?.chave, CHAVE)
  })
  it('recusa dígito errado e texto sem chave', () => {
    assert.equal(lerChave(`${CHAVE.slice(0, 43)}1`), null)
    assert.equal(lerChave('https://sat.sef.sc.gov.br/tax.NET/x.aspx?rq=abc123'), null)
  })
})

describe('lerPaginaNfce (página simples)', () => {
  const lida = lerPaginaNfce(simples, 'https://sat.sef.sc.gov.br/tax.NET/Sat.DFe.NFCe.Web/Consultas/NFCe_Detalhes.aspx?rq=x')
  const nota = lida.tipo === 'nota' ? lida.nota : null

  it('lê emitente, chave, emissão e totais', () => {
    assert.equal(lida.tipo === 'nota' && lida.pagina, 'simples')
    assert.ok(nota)
    assert.equal(nota.emitente, 'MERCADO EXEMPLO DE TESTE LTDA')
    assert.equal(nota.cnpj, '11222333000181')
    assert.equal(nota.chave, CHAVE)
    assert.equal(nota.emitidaEm, '2026-11-06T18:05:09-03:00')
    assert.equal(nota.numero, 1234)
    assert.equal(nota.serie, 1)
    assert.deepEqual([nota.total, nota.desconto, nota.aPagar], [3831, 40, 3791])
  })

  it('lê as linhas; com desconto e várias linhas, o desconto de cada uma fica desconhecido', () => {
    const base = { desconto: null, ean: null }
    assert.deepEqual(nota?.itens, [
      { ordem: 1, codigo: '620', descricao: 'AGUA MINERAL MARCA X 500ML S GAS PET', quantidade: 2, unidade: 'UN', unitario: 169, total: 338, ...base },
      { ordem: 2, codigo: '7001', descricao: 'BANANA PRATA KG', quantidade: 1.234, unidade: 'KG', unitario: 599, total: 739, ...base },
      { ordem: 3, codigo: '88', descricao: 'LTE INTEG TIPO A 1L P&B', quantidade: 6, unidade: 'CX', unitario: 459, total: 2754, ...base },
    ])
  })

  it('nada do consumidor sai da leitura', () => {
    const texto = JSON.stringify(lida)
    for (const pessoal of ['000.000.000-00', 'FULANO', 'FICTICIA', 'NAO DEVE SER LIDO']) {
      assert.ok(!texto.includes(pessoal), pessoal)
    }
  })

  it('sem desconto na nota, cada linha tem desconto 0; com uma linha só, ela leva o desconto', () => {
    const semDesconto = simples.replace('<span class="totalNumb">0,40</span>', '<span class="totalNumb">0,00</span>')
    const r1 = lerPaginaNfce(semDesconto)
    assert.ok(r1.tipo === 'nota' && r1.nota.itens.every((l) => l.desconto === 0))
    const umaLinha = simples.replace(/<tr id="Item \+ [23]">[\s\S]*?<\/tr>/g, '')
    const r2 = lerPaginaNfce(umaLinha)
    assert.ok(r2.tipo === 'nota')
    assert.deepEqual(
      r2.nota.itens.map((l) => [l.ordem, l.desconto]),
      [[1, 40]],
    )
  })
})

describe('lerPaginaNfce (página detalhada)', () => {
  const lida = lerPaginaNfce(detalhada, 'https://sat.sef.sc.gov.br/tax.NET/Sat.NFe.Web/Consultas/Nfe_DetalheCert.aspx?rq=x')
  const nota = lida.tipo === 'nota' ? lida.nota : null

  it('é a página detalhada', () => {
    assert.equal(lida.tipo === 'nota' && lida.pagina, 'detalhada')
  })

  it('lê emitente, chave, emissão e totais', () => {
    assert.ok(nota)
    assert.equal(nota.emitente, 'MERCADO EXEMPLO DE TESTE LTDA')
    assert.equal(nota.cnpj, '11222333000181')
    assert.equal(nota.chave, CHAVE)
    assert.equal(nota.emitidaEm, '2026-11-06T18:05:09-03:00')
    assert.equal(nota.numero, 1234)
    assert.equal(nota.serie, 1)
    assert.deepEqual([nota.total, nota.desconto, nota.aPagar], [1077, 40, 1037])
  })

  it('lê cada linha com o desconto e o EAN dela', () => {
    assert.deepEqual(nota?.itens, [
      {
        ordem: 1,
        codigo: '620',
        descricao: 'AGUA MINERAL MARCA X 500ML S GAS PET',
        quantidade: 2,
        unidade: 'UN',
        unitario: 169,
        total: 338,
        desconto: 40,
        ean: '7890000000017',
      },
      {
        ordem: 2,
        codigo: '7001',
        descricao: 'BANANA PRATA KG P&B',
        quantidade: 1.234,
        unidade: 'KG',
        unitario: 599,
        total: 739,
        desconto: 0,
        ean: null,
      },
    ])
  })

  it('nada do destinatário sai da leitura', () => {
    const texto = JSON.stringify(lida)
    for (const pessoal of ['000.000.000-00', 'FULANO', 'FICTICIA', '90000-0000', 'exemplo.invalid']) {
      assert.ok(!texto.includes(pessoal), pessoal)
    }
  })
})

describe('detectarPagina', () => {
  it('separa a detalhada, a simples, a verificação e o limite', () => {
    assert.equal(detectarPagina(detalhada), 'detalhada')
    assert.equal(detectarPagina(simples), 'simples')
    assert.equal(lerPaginaNfce(simples).tipo, 'nota')
    assert.equal(detectarPagina('<div class="cf-turnstile" data-sitekey="x"></div>'), 'verificacao')
    assert.equal(detectarPagina('', 'https://sat.sef.sc.gov.br/tax.NET/SecurityVerify.aspx?rq=x'), 'verificacao')
    assert.equal(detectarPagina('O sistema detectou um número excessivo de requisições deste IP.'), 'limite')
    assert.equal(lerPaginaNfce('<html>outra coisa</html>').tipo, 'desconhecida')
  })
})

describe('links da nota', () => {
  const qr = `https://sat.sef.sc.gov.br/nfce/consulta?p=${CHAVE}|2|1|1|abcdef0123`
  const pagina = 'https://sat.sef.sc.gov.br/tax.NET/Sat.DFe.NFCe.Web/Consultas/NFCe_Detalhes.aspx?rq=abc%2Fdef%3D%3D'

  it('acha o link no texto do Compartilhar e em colagens com texto junto', () => {
    assert.equal(urlNfceDoTexto(`NFCe - Detalhes ${pagina}`), pagina)
    assert.equal(urlNfceDoTexto(`  ${pagina}
`), pagina)
    assert.equal(urlNfceDoTexto(pagina.replace('https:', 'http:')), pagina)
  })

  it('recusa outros hosts, inclusive parecidos', () => {
    assert.equal(urlNfceDoTexto('https://exemplo.com/?u=x'), null)
    assert.equal(urlNfceDoTexto('https://sat.sef.sc.gov.br.exemplo.com/nfce'), null)
    assert.equal(urlNfceDoTexto(null), null)
  })

  it('separa o link do QR (sempre pede verificação) do link da página da nota', () => {
    assert.equal(ehLinkDoQr(qr), true)
    assert.equal(ehLinkDoQr(urlNfceDoTexto(qr)!), true)
    assert.equal(ehLinkDoQr(pagina), false)
    assert.equal(lerChave(urlNfceDoTexto(qr))?.chave, CHAVE)
  })
})

describe('página com partes faltando', () => {
  const troca = (html: string, ...pares: [string | RegExp, string][]) =>
    pares.reduce((h, [de, para]) => {
      const novo = h.replace(de, para)
      assert.notEqual(novo, h, `a fixture não tem ${de}`)
      return novo
    }, html)
  const nota = (html: string) => {
    const l = lerPaginaNfce(html)
    assert.ok(l.tipo === 'nota')
    return l.nota
  }

  it('dados do consumidor não são lidos nem quando aparecem onde a leitura procura outra coisa', () => {
    const consumidor = '<div><h4>Consumidor</h4><div><div class="txtTopo">FULANO</div><div>CNPJ: 99.888.777/0001-66</div></div></div>'
    const s = nota(troca(simples, ['<div class="txtCenter">', `${consumidor}<div class="txtCenter">`]))
    assert.deepEqual([s.emitente, s.cnpj], ['MERCADO EXEMPLO DE TESTE LTDA', '11222333000181'])
    const campos = '<label>Nome / Razão Social</label><span>FULANO</span><label>CNPJ</label><span>99.888.777/0001-66</span>'
    for (const bloco of [`<fieldset><legend>Destinatário</legend>${campos}</fieldset>`, `<div id="DestRem">${campos}</div>`]) {
      const d = nota(troca(detalhada, ['<div id="Emitente" class="GeralXslt">', `<div id="Emitente" class="GeralXslt">${bloco}`]))
      assert.deepEqual([d.emitente, d.cnpj], ['MERCADO EXEMPLO DE TESTE LTDA', '11222333000181'], bloco)
    }
  })
  it('os totais da nota valem mais que a soma dos itens', () => {
    const s = nota(troca(simples, ['38,31', '40,00'], ['>0,40<', '>1,00<'], ['class="totalNumb txtMax">37,91', 'class="totalNumb txtMax">38,50']))
    assert.deepEqual([s.total, s.desconto, s.aPagar], [4000, 100, 3850])
    const d = nota(troca(detalhada, ['Produtos </label><span>10,770', 'Produtos </label><span>12,000'], ['Descontos</label><span>0,400', 'Descontos</label><span>1,000']))
    assert.deepEqual([d.total, d.desconto, d.aPagar], [1200, 100, 1037])
    // 2 × 1,69 com o total arredondado pela loja: vale o unitário impresso.
    assert.equal(nota(troca(detalhada, ['3,380', '3,500'])).itens[0]!.unitario, 169)
  })
  it('limite e verificação, pela URL ou pelo texto, valem antes de qualquer nota', () => {
    assert.equal(detectarPagina(simples, 'https://x/MaximoRequisicoesExcedidas.aspx'), 'limite')
    assert.equal(detectarPagina('Numero excessivo de requisições'), 'limite')
    for (const t of ['Verificação para prosseguimento', 'Verificacao para prosseguimento']) assert.equal(detectarPagina(t), 'verificacao')
    assert.deepEqual(lerPaginaNfce(detalhada, 'https://x/SecurityVerify.aspx'), { tipo: 'verificacao' })
  })
  it('sem chave ou sem itens não é nota', () => {
    const d = { tipo: 'desconhecida' }
    assert.deepEqual(lerPaginaNfce(simples.replace('class="chave"', '')), d)
    assert.deepEqual(lerPaginaNfce(simples.replaceAll('id="Item + ', 'id="x')), d)
    assert.deepEqual(lerPaginaNfce(detalhada.replace('<label>QR-Code</label>', '')), d)
    assert.deepEqual(lerPaginaNfce(detalhada.replaceAll('toggle box', 'box')), d)
    assert.deepEqual(lerPaginaNfce('<!-- id="Prod" -->'), d)
  })
  it('simples: sem os totais, soma os itens; o resto sai da chave', () => {
    const n = nota(troca(simples, [/<div id="totalNota"[\s\S]*?<div id="infos"/, '<div id="infos"'], [/<div id="u20"[\s\S]*?81<\/div>/, ''], [/<strong>Número: [\s\S]*?<\/li>/, '</li>']))
    assert.deepEqual([n.total, n.desconto, n.aPagar], [3831, 0, 3831])
    assert.deepEqual([n.emitente, n.cnpj, n.numero, n.serie, n.emitidaEm], ['Emitente', '11222333000181', 1234, 1, null])
  })
  it('simples: sem "valor a pagar", é o total menos o desconto', () => {
    const n = nota(troca(simples, ['Valor a pagar R$:', 'Outro:']))
    assert.deepEqual([n.total, n.desconto, n.aPagar], [3831, 40, 3791])
  })
  it('simples: os dados da página valem mais que os da chave', () => {
    const n = nota(troca(simples, ['11.222.333/0001-81', '99.888.777/0001-66'], ['</strong>1234<strong>', '</strong>77<strong>'], ['Série: </strong>1<', 'Série: </strong>12<']))
    assert.deepEqual([n.cnpj, n.numero, n.serie], ['99888777000166', 77, 12])
  })
  it('simples: linha sem código, unidade ou com casas demais; a que não dá para ler fica de fora', () => {
    const n = nota(troca(simples, ['(Código: 7001 )', ''], ['<strong>UN: </strong>KG', '<strong>UN: </strong>'], ['1,234<', '1,23456<'], ['4,59', '?']))
    assert.deepEqual(n.itens.map((l) => [l.ordem, l.codigo, l.unidade, l.quantidade]), [[1, '620', 'UN', 2], [2, null, 'UN', 1.235]])
    for (const p of [['AGUA MINERAL MARCA X 500ML S GAS PET', ''], ['<strong>Qtde.:</strong>2<', '<strong>Qtde.:</strong><'], ['3,38', '']] as [string, string][]) {
      assert.deepEqual(nota(troca(simples, p)).itens.map((l) => l.ordem), [2, 3], p[0])
    }
  })
  it('detalhada: sem os totais, soma; sem a emissão ou o fuso, não inventa hora', () => {
    const n = nota(troca(detalhada, ['id="Totais"', ''], ['id="Emitente"', ''], ['id="NFe"', '']))
    assert.deepEqual([n.total, n.desconto, n.aPagar], [1077, 40, 1037])
    assert.deepEqual([n.emitente, n.cnpj, n.numero, n.serie, n.emitidaEm], ['Emitente', '11222333000181', 1234, 1, null])
    assert.equal(nota(troca(detalhada, ['18:05:09-03:00', '18:05:09'])).emitidaEm, '2026-11-06T18:05:09-03:00')
    assert.equal(nota(troca(detalhada, ['18:05:09-03:00', '18:05:09 -02:00'])).emitidaEm, '2026-11-06T18:05:09-02:00')
  })
  it('detalhada: os dados da página valem mais que os da chave', () => {
    const n = nota(
      troca(detalhada, ['<label>CNPJ</label><span>11.222.333/0001-81</span></td><td><label>End', '<label>CNPJ</label><span>99.888.777/0001-66</span></td><td><label>End'], ['<label>Número</label><span>1234', '<label>Número</label><span>77'], ['<label>Série</label><span>1<', '<label>Série</label><span>12<'], ['<label>Valor Total da NFe</label><span>10,370', '<label>Valor Total da NFe</label><span>10,000']),
    )
    assert.deepEqual([n.cnpj, n.numero, n.serie, n.aPagar], ['99888777000166', 77, 12, 1000])
  })
  it('detalhada: linha sem número, unidade ou unitário; a que não dá para ler fica de fora', () => {
    const n = nota(troca(detalhada, ['descricao"><span>BANANA', 'descricao"><span>  BANANA'], ['numero"><span>2', 'numero"><span>'], ['uc"><span>KG', 'uc"><span>'], ['<label>Valor unitário de comercialização</label><span>5,9900000000', '<label>x</label><span>'], ['<span>7001<', '<span><']))
    assert.deepEqual(n.itens.map((l) => [l.ordem, l.codigo, l.descricao, l.unidade, l.unitario]), [[1, '620', 'AGUA MINERAL MARCA X 500ML S GAS PET', 'UN', 169], [2, null, 'BANANA PRATA KG P&B', 'UN', 599]])
    for (const p of [['AGUA MINERAL MARCA X 500ML S GAS PET', ''], ['qtd"><span>2,0000', 'qtd"><span>'], ['vb"><span>3,380', 'vb"><span>']] as [string, string][]) {
      assert.deepEqual(nota(troca(detalhada, p)).itens.map((l) => l.ordem), [2], p[0])
    }
  })
  it('detalhada: linha sem o detalhe não toma o da linha seguinte; EAN só com 8 a 14 dígitos', () => {
    const semDetalhe = nota(troca(detalhada, ['<table class="toggable box"><tr><td><table class="box"><tr class="col-4"><td colspan="4"><label>Código do Produto</label><span>620', '<table class="box"><tr><td><table class="box"><tr class="col-4"><td colspan="4"><label>Código do Produto</label><span>620']))
    assert.deepEqual(semDetalhe.itens.map((l) => [l.codigo, l.desconto, l.unitario]), [[null, 0, 169], ['7001', 0, 599]])
    const ean = (v: string) => nota(troca(detalhada, ['7890000000017', v])).itens[0]!.ean
    assert.deepEqual(['1234567', '12345678', '12345678901234', '123456789012345', 'X12345678'].map(ean), [null, '12345678', '12345678901234', null, null])
  })
})

describe('chave e links: os cantos', () => {
  it('dígito: resto 0 ou 1 vira 0', () => {
    assert.deepEqual(['0'.repeat(43), '6'.padStart(43, '0'), '1'.padStart(43, '0'), '5'.padStart(43, '0')].map(digitoChave), [0, 0, 9, 1])
  })
  it('acha a chave no meio de outros dígitos e como vem impressa', () => {
    assert.equal(lerChave(`99${CHAVE}`)?.chave, CHAVE)
    assert.equal(lerChave(`tel 4833330000, chave ${formatarChave(CHAVE)}.`)?.chave, CHAVE)
    assert.deepEqual([lerChave(''), lerChave(null), lerChave(CHAVE.slice(1))], [null, null, null])
    assert.equal(formatarChave(CHAVE), '4226 1111 2223 3300 0181 6500 1000 0012 3411 2345 6788')
  })
  it('CNPJ com pontuação; o que não é CNPJ fica como veio', () => {
    assert.deepEqual(['11222333000181', '112223330001811', '123'].map(formatarCnpj), ['11.222.333/0001-81', '112223330001811', '123'])
  })
  it('link: até 4000 caracteres, só texto, sem o que vem depois do #', () => {
    const link = 'https://sat.sef.sc.gov.br/x?rq=1'
    assert.deepEqual([urlNfceDoTexto(link.padEnd(4000)), urlNfceDoTexto(link.padEnd(4001)), urlNfceDoTexto([link]), urlNfceDoTexto(`"${link}#topo"`)], [link, null, null, link])
    assert.deepEqual([pagoNaLinha({ total: 500, desconto: 40 }), pagoNaLinha({ total: 500, desconto: null })], [460, 500])
  })
})
