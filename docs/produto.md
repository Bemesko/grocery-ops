# Direção do produto

A especificação do que existe está em [produto-v1.md](produto-v1.md). Este documento diz para onde o app vai.

## Onde estamos (v0.9, dezembro de 2026)

A v1 está entregue e é usada em toda compra: lista compartilhada (com a Alexa), preparar a ida com estimativa por mercado, modo mercado com o orçamento do VR, NFC-e, gastos e sugestões de recompra. Nenhuma dor grave no uso.

Os três critérios de sucesso da v1 (usar em toda compra, orçamento com consciência, total batendo com a nota) estão atendidos.

## Objetivos

Decididos em conjunto pelo Bernardo, pela Natalia e pelo Claude em dezembro de 2026. Cada um é uma issue-mãe, e as entregas são as sub-issues. A ordem viva está no [board](https://github.com/users/Bemesko/projects/2).

1. **Não faltar nem desperdiçar** ([#116](https://github.com/Bemesko/grocery-ops/issues/116)): a despensa, detalhada abaixo.
2. **Menos trabalho para registrar a compra** ([#117](https://github.com/Bemesko/grocery-ops/issues/117)): offline, código de barras, histórico por CPF.
3. **Comprar melhor** ([#118](https://github.com/Bemesko/grocery-ops/issues/118)): ver onde o dinheiro se concentra (exageros), acompanhar o orçamento do mês e sugerir o que vale comprar em maior quantidade. Prioridade ainda a definir.

Candidato futuro: alimentar o bernats-finances com o gasto de mercado.

## Objetivo 1: não faltar nem desperdiçar

O app sabe o que falta (a lista) e o que foi comprado, mas não o que tem em casa. A próxima fase é a **despensa**: o estoque estimado de cada item, sem contar nada.

| Problema | Resposta |
|---|---|
| Acaba antes da ida | Lembrar no Preparar ida o que acaba antes da ida seguinte (#99) |
| Esquecemos de anotar | O mesmo lembrete, e a Despensa mostrando o que já deve ter acabado (#28) |
| Compramos pouco | Quantidade sugerida para durar até a ida seguinte (#102) |
| Perecíveis estragando | Validade típica e "use primeiro" (#103) |
| Comprar o que já tem | Aviso de que o item ainda deve ter em casa (#100) |

### Princípios

- **O estoque é estimado pelas compras.** A regra da recompra (`shared/utils/recompra.ts`) já sabe quanto cada compra dura; a despensa parte dela.
- **Um toque quando acontece, nunca contagem.** "Acabou" e "joguei fora" (#101) corrigem a estimativa e ensinam o app; ninguém precisa conferir a despensa.
- **Avisa, não bloqueia.** Nenhum aviso impede adicionar ou comprar.

### Como saber se está funcionando

Em Gastos, por mês (#104): faltas (itens que acabaram antes da compra seguinte, compras fora do dia de ida) e desperdício (R$ e itens jogados fora).

## Ordem

1. #99 lembrar o que pode estar acabando: usa só o que o app já calcula.
2. #101 sinais "acabou" e "joguei fora": base para o resto.
3. #28 Despensa e #100 aviso de que ainda tem em casa.
4. #102 quantidade sugerida e #103 perecíveis.
5. #104 indicadores de faltas e desperdício.

A ordem viva está no [board](https://github.com/users/Bemesko/projects/2) (Area = grocery-ops).

## Fora do foco por enquanto

Os objetivos 2 e 3 (#117 e #118) esperam o objetivo 1 avançar. Eles não ajudam a não faltar nem desperdiçar, exceto a sugestão de quantidade (depende da #102 e da #103). O histórico por CPF pode voltar se faltar histórico para as estimativas (elas precisam de 3 compras por item).
