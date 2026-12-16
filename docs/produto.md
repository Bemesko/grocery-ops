# Direção do produto

A especificação do que existe está em [produto-v1.md](produto-v1.md). Este documento diz para onde o app vai.

## Onde estamos (v0.9, dezembro de 2026)

A v1 está entregue e é usada em toda compra: lista compartilhada (com a Alexa), preparar a ida com estimativa por mercado, modo mercado com o orçamento do VR, NFC-e, gastos e sugestões de recompra. Nenhuma dor grave no uso.

Os três critérios de sucesso da v1 (usar em toda compra, orçamento com consciência, total batendo com a nota) estão atendidos.

## Próximo objetivo: não faltar nem desperdiçar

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

Ordem de corredores por mercado (#16), encaixar no orçamento (#17), inflação da cesta (#18), foto e código de barras (#20), offline (#22) e importar o histórico de notas por CPF (#34). São úteis, mas não ajudam a não faltar nem desperdiçar. O histórico por CPF pode voltar se faltar histórico para as estimativas (elas precisam de 3 compras por item).
