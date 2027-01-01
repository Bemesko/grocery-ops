# Como trabalhar neste repositório

Só o que nenhum teste diz. O que fica onde: [README.md](README.md). O que o app faz: [docs/produto-v1.md](docs/produto-v1.md). Rotas, variáveis, banco e regras: [docs/referencia.md](docs/referencia.md).

## Nunca

- **Quando um teste de arquitetura falhar, conserte a mudança, não o teste.** NUNCA acrescente uma exceção, suba um limite, nem afrouxe, pule ou apague uma regra de `tests/arquitetura` ou de `tests/tipos`, sem o dono ter aprovado aquela mudança na conversa. O mesmo vale para baixar uma nota de `tests/mutacao/notas.json`, usar `Stryker disable` e tirar ou afrouxar uma lei de `tests/apoio/invariantes.ts`. Se a regra parecer errada ou não puder ser cumprida, pare e pergunte. CI verde nunca é o motivo
- O repo é público: nenhum segredo, nem criptografado, nem hostname, usuário ou dado de compra. Os segredos do app ficam no homelab, em `kubernetes/workloads/apps/grocery-ops`
- Nota fiscal em `tests/fixtures` é sempre fictícia, nunca uma real
- `deploy/base` só tem o que é do app. Banco, endereço, login, telemetria e a imagem vêm do homelab

## Onde mudar

- **Comportamento:** a especificação manda. Mudou o que o app faz? Mude `docs/produto-v1.md` junto
- **Lista e Mercado** funcionam sem conexão: a tela é `projetar(foto, fila)` (`shared/utils/offline.ts`), e o envio é `server/utils/sincronizacao.ts`. Ação nova entra nos dois e nos toques de `tests/integracao/modelo-offline.test.ts`. Se ele achar uma diferença, decida qual lado segue a especificação e conserte o outro; não tire o campo da comparação
- **Regra de cálculo** (`shared/utils`): além dos exemplos, escreva uma propriedade em `tests/propriedades`, tirada da especificação e não do código, citando a seção. Se depende de um caso raro, conte quantas vezes ele apareceu. O menor caso de uma falha vira também um teste de exemplo
- **Resultado que muda de propósito:** declare em `tests/release/mudancas.ts` só o que foi pedido, com a issue. Se o teste acusar outra função, conserte o código
- **Campo novo no corpo de uma rota:** acrescente em `CAMPOS` (`tests/integracao/fuzz.test.ts`)
- **Lei do banco:** em `LEIS`, com um caso ruim em `tests/integracao/invariantes.test.ts`
- **Regra nova do repo** é um teste em `tests/arquitetura`, com um caso ruim que falha, ou em `tests/tipos` se depende do tipo de um valor. Nunca só uma frase aqui
- **Documentação** nunca descreve o que o código diz: gere em `scripts/gerar-docs.ts`, ou deixe de fora

## Antes do PR

- `make test`; depois `make db install build-app`, `make integracao` e `make e2e-app`. Mudou uma regra de cálculo? Também `make mutacao BASE=origin/main`, que lista o que nenhum teste percebeu
- Mudou rota, comando, migração, regra ou variável? `make docs`
- PR que conserta algo publicado leva na descrição `Fixes-release: #85` (o PR que quebrou), `v1.2.0` (a versão) ou `none`
