# Grocery Ops: especificação da v1

## Tese

A lista de compras e os preços do mercado se informam. A lista diz o que comprar e em que ordem; os preços registrados no mercado estimam quanto a lista vai custar e onde ela sai mais barata. O dado coletado é o produto: toda compra grava preço, quantidade, mercado e data de forma estruturada desde o primeiro dia, mesmo antes de existir a tela que usa esse dado.

## Contexto de uso

- Uma casa, duas pessoas. As duas anotam na lista durante a semana, cada uma no seu celular; no mercado, só uma usa o app.
- Todo o gasto de mercado é pago com VR. Cada VR recarrega no seu dia do mês. O VR também paga marmitas, alguns pedidos por mês.
- Dois mercados regulares: um atacado e um com mais variedade. Comparar preços entre eles ajuda a decidir aonde ir.
- O mercado costuma ter sinal, mas o servidor (em casa) pode cair no meio da compra: Lista e Mercado funcionam sem ele (ver "Sem conexão").
- Sem login: a tailnet já controla quem acessa, e a lista é única da casa.

## Critérios de sucesso

1. Usamos o app em toda compra.
2. Usamos o orçamento com consciência: estourar às vezes é intencional (compras que duram o mês), mas a decisão é tomada vendo o impacto.
3. O total do app bate com o da nota dentro de ±5%. Na v1 isso é medido pelo campo opcional "total da nota" ao fechar a compra.

## Story map

Etapas, na ordem do uso: **Anotar → Preparar a ida → No mercado → Fechar a compra → Analisar**.

| Etapa | v1 | v1.1 | v2 | v3 |
| --- | --- | --- | --- | --- |
| Anotar | item genérico com sugestão de nomes já usados; categoria lembrada; prioritário em 1 toque; sincronização entre celulares | | | sugestão de itens pelo padrão de recompra (feita, #19) |
| Preparar a ida | seleção "nesta ida"; estimativa por mercado lado a lado; orçamento restante | comparação por tamanho de embalagem (R$/kg, R$/L) | assistente "encaixar no orçamento" | |
| No mercado | lista por corredor; registrar preço com 1 toque se não mudou; R$/kg + peso; ↑↓; item fora da lista; total vs orçamento; transbordo | | ordem de corredores por mercado | foto da etiqueta; código de barras; offline (feito, #22) |
| Fechar a compra | total da nota; resumo da compra | leitura do QR da NFC-e (SC), conferência do total e casamento dos itens da nota com os anotados; compra só pela nota | | outros estabelecimentos pagos com VR |
| Analisar | gasto do mês; itens que mais pesaram; gasto por categoria; histórico de preço do item; importação de histórico (CSV) | | evolução de preço; inflação da cesta | |

## Telas da v1

### Lista (anotar)

- Campo único "adicionar item" no topo. Ao digitar, sugere itens já registrados (inclusive os que só aparecem em compras), com busca sem acento e sem diferenciar maiúsculas. Se o texto é parecido com um item existente, a sugestão aparece primeiro ("Tapioca" para "tapioka"), para manter os dados consistentes.
- Item novo: categoria em chips, com "Outros" já marcado (um toque em "Adicionar" confirma); depois é lembrada.
- Tocar na linha abre a edição: quantidade e variante (ex.: "integral 1 L", que vai como sugestão para o mercado) e "Editar item" (nome e categoria, que valem para o item em todo o app).
- As sugestões aparecem a cada letra, também com o teclado do Android aberto, e acham o item pelo nome ou por um dos outros nomes dele.
- Quantidade opcional ("2", "1 kg"). Item que já está na lista não duplica: o app destaca o existente.
- Um toque marca/desmarca prioritário: um "!" num círculo, laranja quando ligado, e uma barra laranja na borda esquerda da linha. Prioritários aparecem primeiro dentro de cada categoria.
- Arrastar um item para o lado: para a direita, **comprado** (sai da lista sem registrar preço, ex.: comprado na padaria); para a esquerda, **tirar da lista**. O aviso que aparece permite desfazer. Os dois também ficam como botões ao tocar no item.
- Agrupada por categoria, na ordem dos corredores.
- **Sugestões de recompra** (#19): ao tocar no campo "adicionar", ainda vazio, aparecem chips com os itens que costumam voltar e estão perto de acabar ("Café · há 13 d"). Tocar no nome adiciona o item à lista; o ✕ **adia** a sugestão (some por cerca de uma duração do item, ou até ele ser comprado de novo). Sem sugestões, nada aparece. A regra, por item:
  - Só entram itens com compras finalizadas em pelo menos 3 dias distintos (inclusive as importadas por CSV e NFC-e) que não estão abertos na lista.
  - **Duração** da última compra = quantidade comprada ÷ consumo por dia, com o consumo de cada ciclo = quantidade ÷ dias até a compra seguinte, e a mediana dos ciclos. Comprar o dobro dura o dobro. Com embalagem conhecida na mesma base (kg, L, un) em todas as compras, a quantidade é o conteúdo (2 × 800 g = 1,6 kg). Item comprado ora por unidade, ora por kg: valem as compras desde a última troca; se são menos de 3 dias, valem todas, só pelos intervalos.
  - **Antecedência**: a mediana dos dias entre o item entrar na lista e ser comprado (só com 2 amostras ou mais, no máximo metade da duração) é descontada da duração, para sugerir quando o item costuma ser anotado.
  - Aparece quando, até a **próxima ida ao mercado** (o dia preferencial, ver "Orçamento"), o item chega a 80% da duração. Deixa de aparecer passadas 3 durações sem comprar (saiu da rotina).
  - Mostra no máximo 8, os mais atrasados primeiro. As constantes ficam em `shared/utils/recompra.ts`.
- Sincronização: a tela refaz a busca a cada 5 s enquanto está visível e ao voltar o foco. Sem tempo real na v1; a última escrita vale.

### Sem conexão

Lista e Mercado funcionam com o servidor fora, o banco fora ou sem sinal (#22): consultar e mudar a lista, preparar a ida, começar a compra, registrar e corrigir preços com total e orçamento, finalizar e cancelar.

- O caminho é o mesmo com e sem conexão: cada toque é guardado no celular, aparece na hora e é enviado em seguida. Sem servidor, uma faixa diz quantas mudanças estão guardadas; elas vão sozinhas quando ele volta, com o app aberto.
- Cada mudança vale uma vez só, mesmo se a resposta se perder e ela for reenviada.
- Vale a hora do toque: uma compra feita na quinta e enviada na sexta fica na quinta, na semana certa do orçamento, e não desconta de um saldo informado depois dela.
- Compra finalizada sem conexão: um cartão com total, itens e o que resta da semana; o resumo completo abre depois do envio.
- **Outra compra em andamento** no outro celular: as duas ficam separadas. A feita sem conexão entra pronta se já terminou; senão espera no celular, com aviso, até ela ou a outra terminar.
- **Recusas** (ex.: a compra foi cancelada no outro celular): o que tem preço digitado fica em Ajustes → "Envio pendente", para tentar de novo ou descartar; o que o outro celular já resolveu na lista some. A regra é `aoRecusar`, em `shared/utils/offline.ts`.
- **Login vencido**: o app abre do cache, então não passa pelo login do cluster; a faixa mostra "Entrar de novo".
- Precisam do servidor: ler a nota (dá para ler depois, na compra), mudar nome e categoria de um item, adiar sugestão, Gastos, Compras, Itens e Ajustes.
- É preciso abrir o app uma vez com conexão em cada celular. No iPhone, instalado na Tela de Início: sem isso o iOS apaga os dados depois de 7 dias sem uso.

### Lista da Alexa

- A lista de compras da Alexa sincroniza com o Home Assistant do cluster, que a expõe como uma entidade de tarefas (`todo.*`). Só nesse sentido: o que é pedido para a Alexa entra na lista do app, que é a lista de verdade.
- A cada minuto (e quando o app abre), o servidor lê os itens pendentes da lista no HA. Cada um entra na lista do app: se o nome é igual ou quase igual a um item conhecido (sem acento, singular/plural, erro pequeno de digitação), entra esse item; senão o item é criado na categoria "Outros". Item já aberto na lista não duplica; durante uma compra em andamento, entra direto em "nesta ida".
- Depois de entrar, o item é marcado como concluído na lista da Alexa. O app guarda o identificador de cada item importado: mesmo se marcar como concluído falhar, ele não entra de novo.
- Na lista, o item vindo da Alexa tem o selo "Alexa". Em Ajustes, "Lista da Alexa" mostra a última sincronização ou o erro e tem "Sincronizar agora".
- Configuração: Secret opcional `grocery-ops-alexa` (`HA_URL`, `HA_TOKEN`, `HA_TODO_ENTITY`). Sem ele a sincronização fica desligada. O entity_id da lista tem o e-mail da conta da Alexa: fica só no Secret criptografado.

### Preparar a ida

A lista é o que a casa precisa; a ida ao mercado leva só uma parte. Preparar a ida é um **modo da tela da lista**, não uma tela nova, e é opcional.

- Botão "Preparar ida": cada item ganha um marcador "nesta ida". Os prioritários já vêm marcados.
- Rodapé fixo, atualizado a cada toque:
  - `12 itens nesta ida · orçamento restante R$ 420`
  - por mercado, a estimativa e a cobertura, com o botão "Começar": `Atacado ≈ R$ 312 (11/12)`.
- Com dois mercados ou mais, o rodapé é **recolhível**: fechado, mostra só o mercado mais barato (ver "Comparação par a par"); aberto, todos os mercados, a comparação e a nota de embalagens. Aberto ou fechado fica lembrado no aparelho.
  - Comparação, uma linha por mercado contra o mais barato, só nos itens que os dois têm: `Variedade × Atacado: 9 itens, R$ 236 × R$ 210 (+12%)`. Aparece sempre que dois mercados têm algum item em comum, mesmo que nenhum item tenha preço em todos.
  - Embalagens de tamanhos diferentes: `Estimado por kg/L (embalagem de outro tamanho): Atacado em 2 itens.`
- **Pode estar acabando** (#99): logo abaixo dos botões, chips com os itens que, pela regra das sugestões de recompra, acabam antes da **ida seguinte** (a da semana depois desta) e não estão na lista. O horizonte é uma semana mais longo que o do campo "adicionar", porque o que acabar antes da ida seguinte precisa ir nesta. Tocar no nome adiciona o item já marcado "nesta ida"; o ✕ adia, como nas sugestões. Sem itens, nada aparece.
- Pular a preparação e tocar direto em "Começar compra" leva a lista inteira.
- A seleção fica no servidor: dá para preparar num celular e comprar no outro.

### Modo mercado

- Cabeçalho fixo:
  - total do carrinho;
  - "faltam ≈ R$ 85 (4 itens)": estimativa dos itens selecionados ainda fora do carrinho;
  - restante do orçamento, em verde/amarelo/vermelho;
  - barra do orçamento da semana em três trechos: o que está no carrinho e era da lista, o que está no carrinho e é fora da lista, e a estimativa do que falta (mais clara); contorno vermelho quando passa do orçamento;
  - linha de transbordo quando o total previsto passa do orçamento: `Se fechar assim: próximas 3 semanas com R$ 386,67 (era R$ 420)`.
- Itens selecionados primeiro, por corredor. O resto da lista fica numa seção recolhida "Também na lista (5)"; comprar algo dela conta como item da lista.
- Abaixo, também recolhida, "Pode estar acabando (3)" (#99): os mesmos itens do Preparar ida, para quando a ida não foi preparada. "+ ida" põe o item na lista desta ida.
- Tocar num item abre uma folha:
  - um botão só, "Registrar": com o preço vazio, vale o último preço daquele item naquele mercado (a folha diz qual);
  - números entram da direita para a esquerda, sem vírgula: digitar 1, 4, 9 dá 0,01 → 0,14 → 1,49 (kg com 3 casas: 0,000);
  - "Informar o preço depois" (etiqueta escondida, conferir na máquina de consulta): o item entra pela estimativa (o último preço neste mercado, senão em outro, senão R$ 0) com o selo "sem preço", que sai ao corrigir a linha ou conferir a nota. Ao finalizar, o app avisa quantos estão sem preço. Esses preços estimados não viram referência de preço;
  - unidade un/kg (padrão do item); em kg, R$/kg + peso e, opcional, quantas unidades (ex.: 2 mangas, 0,900 kg);
  - tocar fora da folha pergunta antes de descartar o item; o ✕ só pergunta se algo foi preenchido;
  - quantidade (padrão: a da lista, senão 1);
  - "mais detalhes", recolhido: marca/variante e preço cheio (sem promoção).
- No carrinho, cada item mostra o total e o selo ↑↓ em relação à última compra.
- Botão "+" para item fora da lista: o mesmo campo com sugestões e a mesma folha. Fica marcado como fora da lista.
- A compra em andamento é salva a cada item: fechar o app não perde nada. Só existe uma compra em andamento por vez.

### Fechar a compra

- "Finalizar": campo opcional "total da nota".
- Resumo: total e diferença para o orçamento; divergência entre a nota e a soma dos itens (se a nota foi informada); distribuição por categoria em barras; top 5 itens que mais pesaram; itens fora da lista (quantidade e R$); maiores altas e baixas.
- **Total oficial**: com o total da nota (digitado ou lido da NFC-e), ele é o total da compra para o orçamento, o saldo, os Gastos e o histórico. As categorias e os itens continuam somando os itens; a diferença entre a nota e os itens aparece como a linha "Diferença da nota" nas categorias (em Gastos e no detalhe da compra), sem ser distribuída entre os itens. Sem nota, vale a soma dos itens.
- Itens comprados saem da lista; os não comprados ficam, e a seleção "nesta ida" é limpa.
- Histórico de compras: lista de compras finalizadas, com detalhe e edição (corrigir preço ou quantidade depois). Corrigir a data dá o mesmo saldo que registrar com a data certa; data futura é recusada. "Cancelar" uma compra em andamento descarta os itens e a nota dela: a nota pode ser registrada de novo. "Excluir compra" apaga uma compra finalizada, com os itens e a nota dela; a lista não muda e não dá para desfazer (a compra em andamento se cancela).
- Nota fiscal: ver "Nota fiscal (NFC-e)".

### Nota fiscal (NFC-e)

- **Ler a nota**: pela câmera (QR) ou colando o link, ao finalizar a compra (preenche o total da nota) e no detalhe de qualquer compra. Em Compras, "Adicionar pela nota fiscal" cria uma compra finalizada só com a nota (ex.: uma parada rápida num mercadinho), no mercado do CNPJ da nota; CNPJ novo pergunta o mercado (um existente ou um novo com o nome do emitente).
- **Conferência**: cada linha da nota aparece com o item anotado que o app achou para ela: "✓" (código do produto já confirmado neste mercado, ou nome bem parecido), "confira" (parecido) ou "não anotado". Dá para trocar o par, fazer a linha entrar na compra como um item (existente ou novo) ou deixá-la de fora. Itens anotados que não estão na nota podem sair da compra. As linhas aparecem em ordem de nome, com "Para conferir" (sugeridas e não anotadas) antes de "Certas". O mesmo item pode estar em várias linhas (o caixa passou o produto de novo): linhas com o mesmo código ou descrição de uma já casada vão para o mesmo item, e ao confirmar a linha da compra soma as quantidades e o que foi pago.
- **Prazo da SEFAZ**: a NFC-e pode levar uns 30 minutos para aparecer no site depois da compra; antes disso o site diz que a NF não está cadastrada. O passo a passo avisa e sugere a hora de tentar de novo.
- **Ao confirmar**: vale o que a nota cobrou, linha a linha. Pago na linha = valor − desconto do item; preço = pago ÷ quantidade; preço cheio = unitário da nota quando o item teve desconto. A embalagem lida da descrição (`500ML`, `5KG`) preenche a da linha e a habitual do item quando estão vazias. O total da nota é o "valor a pagar". O par código do produto → item fica guardado por mercado e casa sozinho na próxima nota.
- **Desconto de cada item**: a página da nota só traz o desconto no total. A pessoa anota no mercado o preço já descontado, então o desconto de um item anotado é o valor da linha na nota − anotado × quantidade (entre 0 e o valor da linha; anotado acima do preço da nota = sem desconto). Linha sem item anotado entra com o preço da nota. Se a nota não tem desconto, ou tem uma linha só, o desconto de cada linha já é exato. O desconto que sobra (positivo ou negativo) não é distribuído entre os itens: a conferência mostra "R$ X de desconto sem item" e ele fica como diferença entre o total da nota e os itens, como a divergência do total da nota informado à mão.
- **Verificação da SEFAZ**: o QR impresso é o link nacional `.../nfce/consulta?p=<chave>|...`, e a SEFAZ-SC sempre o manda para uma verificação de segurança (Cloudflare Turnstile) que só um navegador de verdade passa. Depois dela, o navegador abre a página da nota (`NFCe_Detalhes.aspx?rq=...`), e esse link o servidor lê, inclusive dias depois. A página detalhada ("Ver NFC-e detalhada"), que traria o desconto e o EAN de cada item, a SEFAZ só mostra para o navegador que acabou de passar pela verificação, por poucos minutos: o servidor não consegue lê-la (testado em produção, com o celular em dados móveis). Ao ler o QR o app não consulta a SEFAZ: guarda a chave (que já dá o CNPJ do mercado e evita nota duplicada) e mostra o passo a passo:
  1. "Abrir a nota": abre o link do QR no navegador, onde a pessoa passa a verificação.
  2. Com os itens na tela, devolver o link da página ao app: no Android, Compartilhar → Grocery Ops (com o app instalado); no iPhone, copiar o link e tocar em "Colar link da nota". O app avisa se o link colado ainda é o do QR. Um link da página detalhada que ainda abra é lido (o desconto vem exato); senão o app pede o link da página da nota.
- **Dados pessoais**: a página da nota traz nome, CPF e endereço do consumidor (a detalhada, também telefone e e-mail). O parser (DOM, `node-html-parser`) remove esses blocos da árvore antes de ler e só lê itens, totais, emitente, emissão e chave.
- **Compartilhar → Grocery Ops** (`/compartilhar`): se uma compra já espera a nota (o QR foi lido nela), a nota entra direto; senão o app pergunta em qual compra ela entra (a em andamento e as finalizadas dos últimos 14 dias sem nota, as do mesmo mercado primeiro) ou cria uma compra só pela nota.
- **Quando a nota não pode ser lida**: a SEFAZ também limita consultas por IP. O app faz uma consulta por leitura do link da página, nunca repete sozinho e guarda o que leu (reabrir a conferência não consulta de novo); "Tentar de novo" e "Abrir a nota" ficam na compra, e o total continua podendo ser digitado.
- **Privacidade**: a página da nota traz CPF, nome e endereço do consumidor. Esse bloco é cortado antes da leitura e nada dele é guardado, logado ou enviado nos traces (o link da nota também não vai para logs e traces, porque abre a nota inteira).

### Gastos (analisar)

Por mês (o ciclo do VR) ou por trimestre civil (T4 = out–dez), escolhidos num alternador:

- total gasto e número de compras; no trimestre, média por mês e barras mês a mês (tocar abre o mês);
- **semana a semana** (só no mês): orçamento × gasto de cada semana do ciclo, com o acumulado do mês num gráfico (gasto acumulado × orçamento acumulado). O orçamento de cada semana é reconstruído a partir do saldo (ver "Orçamento"); sem ajuste de saldo no mês, só o gasto;
- itens que mais pesaram: top 10 por valor, com % do total;
- gasto por categoria, em barras; tocar numa categoria abre a distribuição de todos os itens dela no período;
- % do gasto fora da lista (só compras em que isso é conhecido).

Detalhe do item: último preço em cada mercado e as últimas compras, com a embalagem, o preço por kg/L/un e a marca de reduflação.

### Configurações

- Mercados: só o nome. Criados pela interface; nomes não ficam no repo. (O tipo atacado/varejo saiu: não mudava nenhuma regra.)
- Categorias: nome e ordem (arrastar). Seed inicial, na ordem dos corredores: Hortifruti, Padaria, Frios e laticínios, Congelados, Açougue e peixaria, Mercearia, Limpeza, Utilidades do lar, Higiene pessoal, Pet, Bebidas, Outros.
- Saldo do VR: "ajustar saldo" e histórico de ajustes. O ajuste serve para informar o saldo inicial e para corrigir: as recargas cadastradas entram sozinhas. O ajuste tem data (padrão hoje, nunca no futuro): hoje vale a partir de agora; um dia passado vale a partir do início dele. Assim dá para registrar o saldo de um mês antigo (ex.: saldo de 1/10) e, com as compras daquele mês importadas, ver o orçamento × gasto de cada semana dele em Gastos.
- **Recargas mensais** do VR: nome, valor e dia do mês, uma para cada cartão. O valor entra no saldo no dia. Mudar o valor ou o dia não altera o que já caiu; se a do mês já caiu, a mudança vale a partir do mês seguinte. Apagar mantém o que já caiu.
- **Recarga extra**: um valor que cai uma vez só (ex.: um retroativo), com nome e data (passada, hoje ou futura). Aparece como somada ao saldo, ainda não caída ou já incluída no último ajuste.
- **Marmitas**: a reserva por mês (vale do mês atual em diante; 0 desliga) e o registro de cada pagamento, com valor e data (hoje ou passada). O app mostra a média e o maior mês entre os últimos 6 completos, para ajudar a escolher a reserva, e avisa quando um pagamento passa dela. Precisa de conexão.
- Saldo do VR também define o **dia de ir ao mercado** (padrão: sexta), usado no orçamento semanal.
- Itens (tela própria, `/itens`): todos por categoria, com busca; seleção para mudar a categoria de vários de uma vez e para juntar vários num só (escolhendo o nome que fica); "possíveis duplicados" por nome parecido, com "são diferentes" para dispensar o par; apagar item que não está em nenhuma compra (o histórico da lista sai junto; com compras, é preciso apagar as compras antes). No detalhe do item: renomear, categoria, unidade, embalagem habitual, outros nomes e apagar.
- Outros nomes de um item (ex.: "mandioca" para "Aipim"): a busca e a lista da Alexa acham o item por eles, e digitar um deles ao adicionar põe o item existente. Juntar dois itens guarda o nome do que some como outro nome do que fica.
- Importar histórico (CSV).
- **Ocultar valores**: o olho no canto do cabeçalho de todas as telas troca todo valor em R$ (saldo, orçamento, preços, totais, estimativas, referências) por `R$ •••••`. Percentuais, quantidades, barras e o formato do gráfico continuam; na folha de preço, o que se digita continua visível. A escolha fica no aparelho (cada celular decide o seu).

## Regras de cálculo

Datas e semanas em `America/Sao_Paulo` (o container roda em UTC).

### Orçamento

- **Ciclo**: do dia 1 ao último dia do mês. Ele organiza as semanas em Gastos; o dinheiro atravessa a virada do mês.
- **Semana**: de segunda a domingo. Uma compra feita na segunda ou na terça conta para a semana corrente; de quarta a domingo, para a semana seguinte. As compras da semana W são, então, as feitas de quarta (W − 5) a terça (W + 1).
- **Dia preferencial** `P` (configurável, padrão sexta): o dia em que a casa costuma ir ao mercado. A semana pertence ao ciclo do mês em que cai o dia `P` da sua janela de compras.
- **Mês da compra**: se a semana de uma compra é de outro ciclo, a compra conta no próprio mês. No fim do mês, vai para a última semana do ciclo.
- **Ida atrasada**: os dias do começo do mês cuja semana teve a ida no mês anterior (ex.: nov/2026 com sexta, de domingo 1/11 a terça 3/11, semana de 2/11 com ida em 30/10). Se há compra (finalizada ou em andamento) nesses dias, a ida do mês anterior atrasou: esses dias viram uma **semana a mais** no início do ciclo, com orçamento próprio (novembro passa de 4 para 5 semanas). Sem compra neles, não existe essa semana e os dias entram na primeira semana do mês.
- **Recargas**: as mensais caem no início do dia cadastrado (dias 29 a 31, em mês mais curto, no último dia); a extra, na data dela (com a data de hoje, na hora do cadastro). A recarga conta para a primeira semana cuja ida é no dia dela ou depois; a extra que já caiu, para a semana em que caiu.
- **Saldo atual** `S` = último ajuste + recargas depois dele − compras finalizadas e marmitas pagas depois dele. Um ajuste no dia da recarga mensal (ou com a data desse dia) já a inclui.
- **Marmitas**: o que ainda está reservado no mês é `máx(0, reserva − pago no mês)` e fica fora do orçamento: nas contas abaixo, `S` é o saldo sem ele (o saldo mostrado e o aviso de falta de saldo usam o valor cheio). Conta tudo o que foi pago no mês, mesmo antes do último ajuste, para nada ser descontado duas vezes. Pagar dentro da reserva não muda o orçamento; o que passa dela sai das semanas do horizonte. A sobra volta para o mercado no dia 1 (o mês encerrado, em Gastos, continua sem ela). Nos meses seguintes, a reserva sai no dia 1, como uma recarga negativa.
- `G` = todas as compras finalizadas da semana atual, inclusive as feitas antes do último ajuste.
- `S0 = S + G`: o saldo no início da semana (mais a recarga que ainda vai cair até a ida, menos a que caiu depois dela e conta na semana seguinte). O saldo pode ser ajustado em qualquer dia e os orçamentos são recalculados na hora; como `G` continua contando o que a semana já gastou, o ajuste não devolve esse dinheiro à semana atual.
- **Horizonte**: as semanas que dividem o dinheiro. Vai até a véspera da última entre as próximas vezes de cada recarga mensal (cerca de um mês). A extra não o estica, porque não se repete, e só conta a partir da semana dela: as anteriores não gastam contando com ela. Sem recarga mensal, até o fim do mês.
- **Orçamento da semana** `B` = o menor valor de `(S0 + recargas até ali) / (semanas até ali)`, medido na véspera de cada recarga e no fim do horizonte. As semanas ficam o mais iguais possível sem contar com dinheiro que ainda não caiu. Só com recarga no dia 1, ou sem nenhuma, é `S0 / semanas até o fim do mês`. O que sobra se redistribui sozinho, porque cada semana recalcula a partir do saldo. O orçamento nunca é negativo: o que falta sai das semanas seguintes.
- **Restante** = `B − G − carrinho`.
- **Transbordo**: se `G + carrinho > B`, as próximas semanas refazem a conta com `S0 − G − carrinho`. Na última semana do mês, sem recarga mensal, mostrar quanto do saldo passa para o próximo mês. Se `carrinho > S`, avisar que falta saldo no VR.
- **Semana a semana (Gastos)**: com `Sf` = saldo depois do que o mês já gastou, o saldo no início da semana i é `Sf + gasto da semana i em diante − recargas que contam depois dela`, e o orçamento sai dele pela mesma regra. Uma semana passada só considera as recargas mensais cadastradas até ela, e o `Sf` dela é contado do último ajuste feito até o fim dela (antes do primeiro ajuste do mês, do primeiro): ajustar o saldo depois não muda o orçamento das semanas que já terminaram. Para corrigir uma semana passada, ajuste o saldo com uma data dela. A semana atual guarda o orçamento inteiro dela (#64), tenha ou não compra, e as semanas futuras dividem o que sobra do saldo do início dela depois de tirar `máx(B, gasto da atual)`. Gasto abaixo do orçamento só passa adiante quando a semana termina (uma compra pequena antes da ida não joga o saldo nas futuras); o que passa do orçamento já sai das futuras na hora, como no transbordo do Mercado, e cada futura mostra quanto perdeu pelo estouro.

- **Meses futuros (Gastos)**: simulados do saldo de hoje até o mês, com cada semana gastando o próprio orçamento e as recargas caindo nos seus dias.

Exemplo com duas recargas (R$ 800 no dia 1 e R$ 800 no dia 23, ida na sexta, sem sobra em 1/1/2027): as idas de 1 a 22/1 ficam com R$ 200, porque a outra recarga ainda não caiu; de 29/1 em diante, todas ficam com R$ 400. Um extra de R$ 1.000 em 29/1 leva as 4 semanas a partir dali a R$ 650, e depois elas voltam a R$ 400.

Exemplo com marmitas (R$ 1.600 de saldo, 4 semanas, reserva de R$ 500): R$ 275 por semana; com R$ 300 pagos, continua R$ 275; com R$ 540 pagos, R$ 265.

Exemplo sem recarga cadastrada (novembro/2026, sexta): as idas são nos dias 6, 13, 20 e 27; a de sexta 27 vale para a semana de 30/11 e sai do saldo de novembro; uma compra no domingo dia 1 é uma ida atrasada (a de 30/10): vira a semana de 2/11 e novembro fica com 5 semanas. No domingo dia 8, com R$ 660 de saldo depois de R$ 135,01 gastos na ida de sexta 6, a semana de 9/11 guarda R$ 198,75 (`795,01 / 4`) e as 3 seguintes também ficam com R$ 198,75; só o cabeçalho do Mercado mostra o transbordo ao vivo (`(S0 − G − carrinho) / (N − 1)`).

### Estimativas

A comparação ignora marca. O tamanho da embalagem entra quando é conhecido (ver "Embalagem e reduflação").

- **Preço de referência** de um item num mercado: o preço unitário (R$/un ou R$/kg) da compra mais recente desse item nesse mercado.
- **Unidade e kg nunca se misturam**: o preço, a última quantidade, a variação e a soma em Gastos de um item valem dentro da mesma unidade. Quem compra manga ora por unidade, ora por kg, vê as duas quantidades separadas em Gastos.
- **Embalagens diferentes**: as referências de um item nos vários mercados são levadas para a mesma embalagem pelo preço por kg/L/un, quando os tamanhos são comparáveis (ex.: 800 g × 1 kg). A embalagem base é a habitual do item; sem ela, a da compra mais recente com embalagem. O "Preparar a ida" diz em quantos itens de cada mercado isso aconteceu.
- **Quantidade estimada**: a da lista, na unidade do item ("300 g" num item por kg é 0,3); senão a da última compra do item (útil para kg); senão 1. Quando a unidade anotada não combina com a do item ("2 kg" num item por unidade, "2 pacotes" num item por kg), vale a da última compra.
- **Estimativa no mercado M**: soma dos itens com referência em M, com a cobertura (`11/12`).
- **Comparação par a par**: o **mais barato** é o mercado de menor índice de preço, a média, nos itens dele que têm referência em pelo menos dois mercados, de (estimativa dele ÷ menor estimativa do item); empate: o de mais itens, depois o nome. Cada outro mercado é comparado com ele só nos itens que os dois têm.
- **"Faltam ≈" no modo mercado**: referência no mercado atual; sem ela, a do outro mercado; itens sem nenhuma referência ficam fora e são contados.

### ↑↓ do preço

Compara o preço unitário com a compra anterior do mesmo item, na mesma unidade, no mesmo mercado: `+8% (R$ 4,59 → R$ 4,99)`. Sem histórico no mercado, compara com o outro e diz qual ("vs Atacado"). Variação abaixo de 1% aparece como "=". Com embalagens de tamanhos diferentes, compara o preço por kg/L/un e diz isso no selo (`▲ 12%/kg`).

### Embalagem e reduflação

- Itens por unidade podem ter o tamanho da embalagem: `800 g`, `1 kg`, `900 ml`, `1,5 L`, `12 un`. É opcional em toda compra.
- Na folha do mercado o campo vem preenchido com a embalagem da última compra do item naquele mercado, senão com a habitual. A primeira embalagem registrada vira a habitual do item; ela pode ser mudada no detalhe do item.
- **Preço por conteúdo**: preço da embalagem ÷ conteúdo em kg, L ou un (g e ml ÷ 1000).
- **Reduflação**: comparada com a compra anterior (mesmo item, mesma marca/variante quando as duas têm), a embalagem encolheu e o preço por conteúdo subiu 1% ou mais. Selo `📉 1 kg → 800 g · +25%/kg` na folha, no carrinho, no resumo da compra e no histórico do item. Se o preço caiu na mesma proporção do conteúdo, não é reduflação.

### Valores

Número escrito (telas, CSV e nota) é sempre no formato brasileiro: vírgula decimal e ponto só de milhar (`1.500` = 1500). Ponto fora do lugar de milhar (`4.59`) é recusado, em vez de adivinhar.

Dinheiro em centavos (inteiro) no banco e na API. Quantidade com 3 casas (peso em kg). Total do item = `round(quantidade × preço_unitário)`.

## Modelo de dados (Postgres)

```text
categoria      id, nome (único), ordem
mercado        id, nome (único), cnpj (único, aprendido da nota), criado_em
item           id, nome, nome_normalizado (único: minúsculo, sem acento, espaços colapsados),
               categoria_id, unidade [un|kg], embalagem_qtd, embalagem_unidade [g|kg|ml|l|un] (habitual),
               criado_em, sugestao_adiada_em, sugestao_adiada_ate (dias; "adiar" a sugestão de recompra)
lista_item     id, item_id, quantidade (texto livre, opcional), variante, prioritario, nesta_ida,
               status [aberto|comprado|removido], origem [app|alexa], criado_em, resolvido_em
               -- único: um lista_item aberto por item
compra         id, mercado_id, status [em_andamento|finalizada|cancelada],
               data (dia da compra), iniciada_em, finalizada_em,
               total_nota_centavos, chave_nfce (único), nfce_url, nfce_emitente, nfce_emitida_em,
               desconto_nota_centavos, nfce_conferida_em, origem [app|importacao|nfce], importacao_id
compra_item    id, compra_id, item_id, lista_item_id (quando veio da lista), variante, unidade [un|kg], quantidade numeric(10,3),
               preco_unitario_centavos, preco_cheio_centavos, da_lista (nulo = desconhecido),
               total_centavos, embalagem_qtd, embalagem_unidade, preco_pendente (preço informado depois),
               unidades (itens por kg), criado_em
nfce_item      id, compra_id, ordem, codigo (do produto na loja), descricao, quantidade, unidade (da nota),
               unitario_centavos (cheio), total_centavos (antes do desconto), desconto_centavos (da nota; nulo = a nota não diz),
               ean, compra_item_id (par confirmado)
item_codigo    mercado_id, codigo, item_id  -- pares confirmados, por mercado
item_alias     alias_normalizado (único), alias, item_id  -- outros nomes do item
alexa_importado uid (do item no Home Assistant), lista_item_id, importado_em, concluido_no_ha
saldo_ajuste   id, em (timestamp), saldo_centavos
recarga        id, nome, valor_centavos, dia (1–31), desde, ate (nulo = em vigor)  -- editar abre outra linha
recarga_extra  id, nome, valor_centavos, em (timestamp)
reserva_marmitas  mes (dia 1), valor_centavos  -- vale até a próxima linha; 0 = sem reserva
marmita        id, data, em (timestamp), valor_centavos
configuracao   chave, valor (jsonb)  -- dia_preferido: 0 = segunda … 6 = domingo
importacao     id, arquivo, criada_em
```

O histórico de `lista_item` (quando cada item entrou e saiu da lista) não é usado na v1. As sugestões de recompra partem de `compra_item` + `compra` finalizada (que também cobre CSV, NFC-e e itens fora da lista, sem `lista_item`); do `lista_item` só vem a antecedência entre anotar e comprar.

## Importação de histórico (CSV)

Para semear o app com as compras dos últimos meses. **O arquivo não entra no repo** (o repo é público): fica fora dele ou em `.data/`, que já é ignorado.

Colunas, uma linha por item comprado:

| coluna | obrigatória | formato |
| --- | --- | --- |
| `data` | sim | `AAAA-MM-DD` |
| `mercado` | sim | nome; criado se não existir |
| `item` | sim | nome genérico; casado pelo nome normalizado ou por um dos outros nomes do item |
| `categoria` | sim | nome de uma categoria existente |
| `unidade` | sim | `un` ou `kg` |
| `quantidade` | sim | número com vírgula decimal (`1,5`) |
| `preco_unitario` | sim | R$ por un ou por kg |
| `variante` | não | texto |
| `preco_cheio` | não | R$ |
| `da_lista` | não | `sim`, `não` ou vazio |
| `total_nota` | não | R$, repetido nas linhas da mesma compra |
| `compra` | não | identificador para separar duas compras no mesmo dia e mercado |
| `embalagem` | não | tamanho da embalagem de itens por unidade: `800 g`, `1 L`, `12 un` |

Modelo com dados fictícios: [importacao-modelo.csv](importacao-modelo.csv). Planilhas exportam CSV com vírgula como separador decimal entre aspas, como no modelo; o importador também aceita `;` como separador de colunas (padrão do Excel em pt-BR).

Linhas com o mesmo `data` + `mercado` (+ `compra`) formam uma compra. Fluxo: enviar o arquivo em Configurações → prévia (compras, itens e mercados novos, erros por linha) → confirmar. Cada importação pode ser desfeita inteira. Compras finalizadas antes do último ajuste de saldo não mexem no saldo (as importadas contam como finalizadas ao meio-dia da data delas); para um mês passado, ajuste o saldo com a data da recarga antes ou depois de importar.

## Fora da v1

- **v1.1** (feita): NFC-e de SC, ver "Nota fiscal (NFC-e)". O spike (nov/2026) mostrou que a página do QR (`NFCe_Detalhes.aspx?rq=…`) abre no servidor com um GET simples, no layout nacional do DANFE NFC-e; algumas notas caem numa verificação Cloudflare Turnstile (`SecurityVerify.aspx`), e a consulta pela chave de acesso (`/nfce/consulta`) também cai nela para essas notas; o XML exige login no SAT; a consulta pública limita requisições por IP.
- **Sugestão de itens pelo padrão de recompra** (feita, #19): ver "Lista (anotar)".
- **Próxima fase: despensa** (não faltar nem desperdiçar), ver [produto.md](produto.md).
- **v2**: ordem de corredores por mercado; assistente "encaixar no orçamento"; evolução de preço e inflação da cesta (por kg/L quando houver embalagem).
- **v3**: foto da etiqueta e código de barras; outros estabelecimentos pagos com VR (padaria, açougue, sacolão).

## Decisões técnicas

- **Postgres desacoplado**: o app só conhece `DATABASE_URL`, que o deploy lê do Secret `grocery-ops-postgres-app`. No cluster quem cria o banco, o backup e esse Secret é a plataforma do homelab; o CI usa um Postgres simples.
- **Observabilidade**: OpenTelemetry com traces e métricas por OTLP (SDK em `otel/`, ligado por `OTEL_EXPORTER_OTLP_ENDPOINT`) e logs em JSON no stdout com `trace_id`, lidos pelo coletor do cluster. No homelab o destino é o `otel-agent` (ADR 008 do Bemesko/homelab). O CI confere que traces e métricas chegam a um coletor.
- **Migrações**: SQL versionado em [server/db/migracoes.ts](../server/db/migracoes.ts), aplicado na subida com advisory lock. O driver é o `postgres` (porsager), sem ORM.
- **Desenvolvimento local**: `make db` sobe um Postgres em container; `make dev` e `make run` apontam para ele.
- **Busca de nomes parecidos**: roda no cliente sobre a lista completa de itens ([shared/utils/busca.ts](../shared/utils/busca.ts)), sem extensão no Postgres.
- **API**: rotas REST em `server/api` por recurso (`lista`, `itens`, `compras`, `mercados`, `categorias`, `saldo`, `recargas`, `marmitas`, `gastos`, `importacao`). Estimativas e saldo saem do servidor; a projeção do orçamento ([shared/utils/budget.ts](../shared/utils/budget.ts)) roda nos dois lados, para o mercado atualizar a cada item.
