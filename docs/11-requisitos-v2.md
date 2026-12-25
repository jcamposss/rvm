# 11 — Requisitos da v2

Complementa `02-requisitos.md` (os RF continuam valendo, salvo onde um RV2 diz que muda). Conflito com o briefing está marcado **[muda regra]** e depende do orquestrador.
**Como foi feito:** só leitura do código, das fotos das telas, das 4 planilhas (todas as abas), do PDF de metas e da proposta-modelo. Nada foi executado no sistema; os cliques foram contados pelo código. Só totais dos mapas; nenhum nome, valor ou nota.

**Caminhos:** `web/` = `apps/web/src/`, `api/` = `apps/api/src/`, `shared/` = `packages/shared/src/`.

## 1. Lacunas funcionais

### 1.1 Proposta: o modelo da empresa × o sistema
**Não existe PDF de proposta.** O contrato só tem `os.pdf` e `atendimentos.pdf` (`shared/contrato.ts:98` e `:135`); `api/nucleo/pdf.ts:217-257` só desenha atendimento e OS. A tela diz "O sistema só anota a data. Envie a proposta pelo seu e-mail" (`web/paginas/propostas.tsx:169`), mas não há o que enviar: o vendedor refaz tudo no PowerPoint.

| Parte do modelo (slide) | No sistema hoje | Situação |
|---|---|---|
| Capa: número, data, unidade, apresentação, assinatura do vendedor (1) | Número, contato e local existem; autor é só o nome | Falta texto, cargo e telefone do vendedor |
| Objeto e o que está incluso (2) | Nada próprio | Falta |
| Descritivo técnico por serviço (2 a 5) | `descricao` do item, até 1.000 caracteres (`shared/entradas.ts:232`); não vem do catálogo | Falta. Cada slide técnico tem de 1.500 a 2.000 caracteres |
| Documentação exigida do cliente (2) | Nada | Falta |
| Fornecimento do contratante (6) | Nada | Falta, e o Planejamento também precisa disto |
| Serviços não contemplados (6) | Só o campo livre "Condições", até 4.000 caracteres (`shared/entradas.ts:241`) | Falta |
| Garantia (6) | Nada | Falta |
| Observações: fim de semana, visita perdida, multa e prazo de cancelamento, sindicato (7) | Nada | Falta |
| Tabela de hora por função e km (8) | `tarifas_custo` é **custo interno**, por pessoa (`api/db/schema.ts:402`), não preço ao cliente | Falta |
| Adicionais de hora extra: semana, sábado, domingo (8) | Nada | Falta |

Forma de pagamento e prazo de execução não existem como campo nem no modelo nem no sistema (ver P2).

### 1.2 Faturar antes do fim do serviço: o sistema bloqueia o que a empresa faz
- Mapas: 546 dos 788 escopos têm nota. Em **209 não há data de envio à Controladoria** e em outros **86 a nota é anterior ao envio**. Só nos serviços de campo, 72 têm nota sem término preenchido e 20 têm nota antes do término. Parte pode ser coluna esquecida ou data digitada errada; por isso a P1.
- Sistema: nota nova em escopo não enviado é recusada (`api/rotas/controladoria.ts:33`) e o escopo nem aparece para escolher (`api/nucleo/notas.ts:72`).

### 1.3 A visão da gestão não existe
A aba DASHBOARD do Comercial tem 6 gráficos, alimentados pela TABELA RESUMO, e quase todos estão quebrados: as colunas de mês e valor foram apagadas e o status virou `#REF!`. Mas mostram o que a direção quer ver:

| Gráfico ou tabela | No sistema hoje |
|---|---|
| Escopos por tipo de serviço | Não há |
| Escopos por status | `escopos.contagem` dá os números; não há gráfico |
| Escopos por mês | Não há |
| Valor de escopos por mês | Só o valor aprovado no mês corrente (`web/paginas/inicio.tsx:66`) |
| Valor por mês e status; total por status | Não há |
| Serviço × status; mês × status (contagem) | Não há |

`Gráfico1` é um gráfico automático da tabela inteira, sem uso. `Plan1` e `Dados` são listas de opções. `Plan2` está vazia.

### 1.4 Outras lacunas
| # | Lacuna | Evidência |
|---|---|---|
| L1 | **Documento entregue ao Suporte sem PDF fica preso.** A entrega técnica não confere o arquivo; depois dela o PDF só entra em "em elaboração", e liberar exige arquivo. Saída atual: iniciar revisão, pedir correção, corrigir e revisar de novo | `api/rotas/escopos.ts:137-141`, `api/rotas/documentos.ts:86` e `:144` |
| L2 | Sem ação em lote. No mapa, 126 das 394 notas cobrem mais de um escopo (até 9), e 176 das 412 bases têm mais de um escopo (até 20) | `web/ui/lista.tsx:18`: só ação por linha |
| L3 | Vencimento de inspeção NR-13 só aparece dentro de cada cliente; não há lista geral nem renovação | `api/rotas/cadastros.ts:75-81`; `shared/contrato.ts:69` |
| L4 | Hora parada não é medida: a pausa só tem texto livre, sem dizer se foi culpa do cliente | `api/db/schema.ts:274-276`; slide 8 |
| L5 | Item da proposta não aponta equipamentos; o técnico escolhe ou digita um só por visita | `api/db/schema.ts:163-167`; `web/campo/secoes.tsx:61-72` |
| L6 | Painel da Qualidade usa grupos próprios, não os do PDF (Eficiência, Eficácia, Satisfação, Retenção/Segurança) | `web/paginas/qualidade.tsx:19-22` |
| L7 | Sem visão de contratos: qual está ativo, em que mês, quando acaba. São 282 das 790 linhas do mapa | Só o filtro "Tipo" (`web/paginas/propostas.tsx:30`) |
| L8 | Cliente não mostra sua história: são botões para outras telas | `web/paginas/clientes.tsx:121` |
| L9 | Não há aviso de pré-requisito do cliente (integração, equipamento frio e despressurizado, PMTA informada) antes de mandar a equipe | Slide 6; o editor de visita só tem "Recado" (`web/paginas/atendimento.tsx:63`) |

### 1.5 O que as planilhas dizem que se usa pouco
- **Material:** 0 de 785 linhas preenchidas. Merece menos destaque: hoje sustenta 3 das 4 caixas de "Destravar", a primeira coluna do quadro (`web/paginas/planejamento.tsx:51`).
- **Elétrica:** nenhum escopo; o indicador ficará "sem dados". **Devolução ao Suporte:** só 67 de 785 linhas.
- **Muito usados:** mais de um técnico (136 escopos), várias OS de papel (95), data marcada sem técnico (36).

## 2. Problemas de uso

### 2.1 Gerais
| # | Problema | Evidência |
|---|---|---|
| U1 | **O Início mostra o trabalho dos outros.** Diz "isto é o que depende de você agora", mas o servidor monta por permissão de *leitura* | `api/rotas/transversal.ts:24-60`; `web/paginas/inicio.tsx:43` |
| U2 | Lista de até 18 linhas iguais e altas: em 900 px de altura cabem cerca de 11. Nada diz valor, tempo parado ou qual cliente | `web/paginas/inicio.tsx:15-34`; foto `pc-admin_` |
| U3 | Menu do admin com 20 itens em 7 grupos; "Administração" fica fora da tela em 900 px | `web/nucleo/menu.ts:7-38` |
| U4 | Escopo, OS, atendimento e visita aparecem como telas separadas. Para saber "como está este serviço" abre-se até 4 telas | `web/nucleo/menu.ts:15-17` |
| U5 | Filtros sempre abertos ocupam uma faixa em todas as listas, menos no Planejamento | Fotos `pc-admin_propostas`, `_faturamento`, `_os`; `planejamento.tsx:31` usa `recolhido` |
| U6 | Linhas de 85 a 110 px: cabem 5 escopos na tela do Suporte e 7 na de faturar | Fotos `pc-admin_suporte`, `pc-admin_faturamento` |
| U7 | Mesmo nome, sentidos diferentes: "Finalizado" vale para Planejamento e Suporte; "Pendência" para escopo e documento | `web/paginas/suporte.tsx:41` |

**Linhas do Início por perfil** (máximo, sem os cartões à direita):

| Perfil | Mostradas | Em que o perfil age |
|---|---|---|
| Comercial | 18 | 3 |
| Diretoria | 18 | 3 |
| Suporte | 15 | 5 |
| Planejamento | 11 | 6 a 7 |
| Qualidade | 11 | **0** |
| Controladoria | 7 | 4 |

### 2.2 Cliques por tarefa
Regra: cada menu, botão ou escolha em lista vale 1; digitar não conta; começa no Início, já conectado.

| Perfil | Tarefa | Hoje | Meta v2 | Onde se perde |
|---|---|---|---|---|
| Comercial | Proposta de 1 item, até "enviada" | 8 **+ refazer no PowerPoint** | 8, já com PDF | Validade não vem preenchida; sem PDF |
| Comercial | Registrar aprovação | 4 | 3 | |
| Planejamento | Agendar pelo quadro | 6 | 5 | Sai do quadro para um formulário de página inteira |
| Planejamento | Agendar pela agenda | 5 | 4 | A agenda não mostra o que falta agendar; é preciso lembrar a OS |
| Planejamento | Registrar 1 PDF e entregar ao Suporte | **13** (+8 por documento) | 6 (+0 por PDF) | Registrar e anexar são telas diferentes |
| Suporte | Revisar, liberar e enviar 1 documento | **12** (+6 por documento) | 6 | Vai e volta entre escopo e documento; 3 diálogos |
| Controladoria | Registrar nota de 1 escopo, com PDF | 7 | 5 | O PDF só entra depois de salvar |
| Controladoria | Uma nota de 5 escopos, com PDF | 11 | 9 | Não dá para marcar na lista |
| Técnico | Do início à conclusão | 15 + itens do checklist | 12 + itens | 10 partes, 3 obrigatórias, todas com o mesmo peso |
| Qualidade | Lançar os 6 manuais do mês | 13 | 3 | Um diálogo por indicador |
| Diretoria | Ver vendas, carteira e faturamento | Não é possível | 0 (é o Início) | 1.3 |

### 2.3 Por tela
- **Planejamento (quadro):** a fase "Entregar ao Suporte" soma os finalizados: mostra **386**, quando só 8 pedem ação (`planejamento.tsx:54`; foto). Abre até 5 cartões em cada uma das outras 10 situações.
- **Agenda:** bom ponto de partida (linha por pessoa, `agenda.tsx:49`). Falta a fila "a agendar" ao lado e arrastar; não mostra cidade; verde (concluído) pesa mais que o futuro.
- **Propostas:** abre com todas (226 na demonstração), sem dizer há quantos dias cada uma espera resposta.
- **A faturar:** "Faturar" abre um diálogo intermediário só com atalhos (`controladoria.tsx:46-54`). **Suporte:** o botão "À Controladoria" aparece em toda linha, mesmo sem nada liberado, e disputa com o próximo passo real (`suporte.tsx:35`).
- **Escopo:** quatro abas e até seis botões; "Editar escopo" exige formulário completo para mudar um número.
- **Celular do técnico:** lista clara; o endereço só pode ser copiado, não aberto no mapa (`web/campo/secoes.tsx:28`). **Do escritório:** cada OS vira um cartão com 5 linhas de rótulo; cabem 2 por tela (foto `cel-admin_os`).

## 3. Requisitos da v2
Prioridade: **E** essencial, **I** importante, **D** depois. **Base** diz o que a API já dá e o que é novo.

### 3.1 Proposta e comercial
| ID | P | Requisito e critério de aceite | Base |
|---|---|---|---|
| RV2-01 | E | **PDF da proposta** com a marca. Aceite: proposta com 2 itens gera PDF com capa, itens, subtotal, desconto, total e as seções preenchidas; seção vazia não aparece; rascunho sai com a marca "RASCUNHO"; só quem tem `precos:ler` baixa; geração auditada | **Rota nova** `GET /propostas/:id/pdf`. Reaproveita `Folha` e `cabecalho` de `pdf.ts` |
| RV2-02 | E | **Seções da proposta**: objeto, descritivo por item, documentação exigida, fornecimento do contratante, não contemplados, garantia, condições de pagamento, observações. Aceite: cada seção pode ser editada e desligada; todas entram na revisão guardada; texto de até 8.000 caracteres por seção | **Coluna nova** `propostas.secoes` (jsonb); `proposta_revisoes.conteudo` já guarda o retrato |
| RV2-03 | E | **Textos prontos no catálogo.** Escolher o serviço preenche as seções. Aceite: proposta com 1 item de caldeira nasce com as seções do modelo; dois itens não repetem frases iguais; mudar o catálogo não altera proposta existente | **Coluna nova** `servicos.textos_proposta` (jsonb). Textos passam pelo jurídico (P3) |
| RV2-04 | E | **Tabela de serviços adicionais**: hora por função, km e adicionais (semana, sábado, domingo), com vigência. Aceite: a proposta copia a tabela vigente; mudar a tabela não altera proposta enviada; nunca usa `tarifas_custo`; percentuais editáveis | **Tabela nova** e rotas de leitura e gravação. Permissão `precos` |
| RV2-05 | E | **Validade, contato principal e local principal já preenchidos.** Aceite: escolher o cliente preenche contato e local; validade = hoje + dias configurados | API já dá contatos e locais. **Coluna nova** `configuracoes.validade_padrao_dias` |
| RV2-06 | I | **Duplicar proposta.** Aceite: cria rascunho com novo número, mesmos itens e textos, validade nova; histórico da original não muda | **Rota nova** `POST /propostas/:id/duplicar` |
| RV2-07 | I | **Funil simples**: rascunho, esperando resposta (com dias desde o envio e valor), vencida, aprovada no mês. Aceite: a soma de cada coluna é igual à da lista filtrada | API já dá `enviadaEm` e total. **Rota nova** só para somar por estado |
| RV2-08 | I | **Equipamentos no item.** Aceite: os marcados na proposta aparecem no escopo, no PDF e, já escolhidos, para o técnico | **Tabela nova** `escopo_equipamentos` e a do item |
| RV2-09 | I | **Agenda de renovações**: NR-13 vencida ou a vencer em 90 dias e contratos que acabam em 60 dias, com "Criar proposta". Aceite: datas iguais às do cadastro; o sistema não calcula prazo legal | Datas já existem. **Rota nova** de lista geral |
| RV2-10 | I | **Contratos**: lista com mês atual, meses feitos, faturados e fim. Aceite: 12 meses com 3 finalizados mostra "3 de 12" | **Rota nova** de resumo; os escopos já têm `mesReferencia` |
| RV2-11 | D | **Página do cliente com resumo**: serviços abertos, última visita, propostas, notas, equipamentos vencendo | Listas já filtram por `clienteId` |

### 3.2 Planejamento e campo
| ID | P | Requisito e critério de aceite | Base |
|---|---|---|---|
| RV2-12 | E | **Agenda com fila "A agendar"** ao lado. Aceite: arrastar para pessoa e dia cria a visita em 1 gesto e 1 confirmação; conflito pede motivo; teclado e celular têm "Agendar" equivalente; a visita mostra a cidade | `escopos.listar?status=agendar,reagendar` e `atendimentos.criar` já servem. **Campo novo** `cidade` em `AtendimentoLista` |
| RV2-13 | E | **Quadro só com o que pede ação.** Aceite: finalizados fora das colunas e somas (link à parte); situações com 0 somem; "Material" vira selo do cartão; a soma das colunas é igual ao total de não finalizados | Só tela; `escopos.contagem` já separa |
| RV2-14 | E | **Painel lateral do escopo**, aberto de qualquer lista sem perder a posição: status, próximo passo, visitas, documentos, nota. Aceite: agendar, entregar e registrar documento sem sair da lista; Esc fecha e o foco volta | `escopos.obter` já dá quase tudo |
| RV2-15 | I | **Checklist de pré-requisitos do cliente** (documentos, integração, acesso, equipamento liberado). Aceite: nasce do fornecimento do contratante; encaminhar com item aberto pede confirmação; o técnico vê o que falta | **Coluna nova** `escopos.prerequisitos` (jsonb) |
| RV2-16 | I | **Hora parada.** Aceite: a pausa pede tipo (cliente, material, clima, interna, outro); só "cliente" soma em "hora parada a cobrar" na OS, com início e fim; o técnico não vê valor | **Coluna nova** `atendimento_pausas.tipo`; cobrança usa RV2-04 |
| RV2-17 | I | **Técnico: três passos** (Antes, Execução, Fechar). Aceite: o obrigatório vem primeiro e o opcional fica em "Mais"; concluir com no máximo 12 toques além do checklist; funciona sem internet como hoje; "Abrir no mapa" na lista | Só tela; mantém `campo.*` e a fila do aparelho |

### 3.3 Documentos, Suporte e Controladoria
| ID | P | Requisito e critério de aceite | Base |
|---|---|---|---|
| RV2-18 | E | **Registrar documento já com o PDF, um ou vários.** Aceite: soltar 5 PDFs cria 5 documentos com arquivo; tipo e quantidade sugeridos pelo previsto; se 1 falhar, os outros ficam e o erro diz qual | `documentos.registrar` + `enviarArquivo` em sequência já bastam; ideal é aceitar arquivo em `registrar` |
| RV2-19 | E | **Entrega sem PDF nunca trava (L1).** Aceite: a entrega total avisa quais documentos estão sem arquivo e pede confirmação; o Suporte e o Planejamento podem anexar o primeiro arquivo depois da entrega | **Muda regra** em `documentos.ts:86`: aceitar também `aguardando_revisao` sem arquivo |
| RV2-20 | E | **Revisão em tela única**: fila à esquerda, PDF no centro, ações à direita (liberar, pedir correção, próximo). Aceite: revisar 5 documentos sem voltar à lista; liberar em 1 clique com a data de hoje | Rotas atuais servem; `anexos.baixar` já abre no navegador |
| RV2-21 | E | **Fechar entrega**: marcar escopos e registrar envio ao cliente e à Controladoria juntos. Aceite: 10 escopos em uma confirmação; o resultado mostra quais foram e quais não, com o motivo; cada um gera auditoria própria | Rotas por escopo já existem; **rota nova** em lote recomendada |
| RV2-22 | E | **Nota para vários escopos a partir da lista.** Aceite: marcar escopos do mesmo cliente abre a nota com valores pelo saldo; clientes diferentes bloqueiam com explicação; o PDF entra no mesmo formulário | `notas.criar` já aceita várias alocações; o anexo segue em seguida por `notas.anexar` |
| RV2-23 | E | **Nota antecipada [muda regra].** Aceite: escopo sem envio à Controladoria aceita nota com motivo e selo "Antecipada"; o saldo cai; o envio posterior não cria pendência falsa; o escopo faturado não some da fila do Suporte | Trocar o bloqueio de `controladoria.ts:33` por confirmação; filtro `incluirNaoEnviados` em `faturamento.listar`. Depende de P1 |
| RV2-24 | I | **Aprovar despesas em lote.** Aceite: marcar e aprovar; recusa continua individual e com motivo; mostra o total marcado | Rota atual por despesa serve |

### 3.4 Gestão e qualidade
| ID | P | Requisito e critério de aceite | Base |
|---|---|---|---|
| RV2-25 | E | **Painel de gestão** com os quadros do mapa: escopos por serviço, por status e por mês; valor por mês e por status; serviço × status. Aceite: filtro de período, tipo e grupo; cada barra abre a lista que a forma, com o mesmo total; escopo sem valor é contado à parte, nunca como zero | **Rota nova** `GET /gestao/resumo` (`escopo_valor:ler` para valores) |
| RV2-26 | I | **Qualidade nos 4 grupos do PDF**, com sinal de tendência de 6 períodos. Aceite: cada indicador no grupo do PDF; abre composição ou lançamento | Grupo fixo em `shared/indicadores.ts`; **rota nova** para o histórico de todos juntos |
| RV2-27 | I | **Lançar todos os manuais do mês em uma tela.** Aceite: tabela com valor anterior; salva só os alterados; corrigir exige motivo | `indicadores.lancar` por item serve |

### 3.5 Navegação e aparência
| ID | P | Requisito e critério de aceite | Base |
|---|---|---|---|
| RV2-28 | E | **Início por perfil** (seção 4). Aceite: cada linha leva a uma ação que o perfil pode fazer; no máximo 6 linhas; com zero pendências, diz que está em dia | `painel` já dá as contagens; tela decide por `:alterar`. **Campos novos** onde a seção 4 indica |
| RV2-29 | E | **Menu enxuto.** Aceite: até 8 itens por perfil, inclusive admin, sem rolar em 768 px de altura; administração e cadastros auxiliares em "Configurações"; "Documentos" vira visão do Suporte | Só tela |
| RV2-30 | E | **Lista densa.** Aceite: 1440 × 900 mostra ao menos 12 linhas; linha de 1 a 2 linhas de texto; filtros recolhidos e os ativos visíveis como etiquetas; no celular, cartão com 3 linhas e 5 por tela | Só tela |
| RV2-31 | E | **Um botão principal por tela**, e nas linhas só a ação do próximo passo. Aceite: no Suporte, "À Controladoria" só aparece com algo liberado ou enviado ao cliente | Só tela; `documentosPorEstado` já vem |
| RV2-32 | E | **Uma palavra por conceito.** Aceite: "Serviço" para escopo e "Visita" para atendimento, em todo o sistema; o status do Suporte usa rótulos próprios ("Tudo liberado", "Falta liberar") | Só rótulos; nomes internos não mudam. Confirmar em P8 |
| RV2-33 | I | **Filtros prontos** ("Atrasados", "Sem técnico", "Parados há mais de 10 dias", "Meus"). Aceite: 1 clique; endereço pode ser compartilhado | Os filtros da URL já existem; "Sem técnico" precisa de **filtro novo** |
| RV2-34 | I | **Criar rápido (+)** no topo e na busca. Aceite: de qualquer tela, proposta, cliente ou visita em 2 cliques | Só tela |

**Fora da v2:** emissão fiscal, estoque, folha, financeiro completo, envio automático de e-mail ou WhatsApp e portal do cliente. Tiny e semelhantes têm módulos de estoque, lojas virtuais e nota: copiar o jeito de usar, não esses módulos.

## 4. Início por perfil
Regra comum: à esquerda, o que fazer (máximo 6 linhas, com cliente e dias parados nos 3 primeiros casos); à direita, um único quadro de contexto. Quem tem mais de um perfil vê a união, ainda com 6 linhas e "Ver todas".

| Perfil | O que fazer | Contexto | Falta na API |
|---|---|---|---|
| Comercial | Vencidas sem resposta; esperando resposta; rascunhos; escopos sem valor | Vendas × meta; renovações | Valor por estado (RV2-07), RV2-09, contagem sem valor |
| Planejamento | Atrasados; reagendar; agendar; entregar ao Suporte; correções destinadas ao Planejamento; assinaturas pendentes | Em campo hoje e avisos do campo | Contagem de correções por destino |
| Técnico | Não tem Início: abre em "Meus atendimentos", com a visita de hoje em destaque | Envios pendentes no aparelho; correções pedidas | Nada |
| Suporte | A revisar; com correção pedida; a enviar ao cliente; à Controladoria | Os 5 mais parados; meu prazo médio do mês | Nada (`suporte.fila`, `indicadores.painel`) |
| Controladoria | A faturar (quantidade e saldo); parciais; despesas a aprovar; notas sem valor | Recebidos nos últimos 7 dias; antecipadas (RV2-23) | Contagem de antecipadas |
| Qualidade | Lançamentos manuais que faltam no mês; indicadores em C ou D | Os 4 grupos com tendência | RV2-26 |
| Diretoria | Propostas acima de um valor à espera de decisão; indicadores em D | RV2-25 resumido: vendas × meta, carteira por status, a faturar | RV2-25; limite na configuração |
| Admin | Importações por confirmar; usuários sem acesso há muito tempo; escolha "ver como" outro perfil (só a tela) | Saúde do sistema e cópia de segurança | Data da última cópia |

## 5. Perguntas ao cliente
| # | Pergunta | Suposição adotada |
|---|---|---|
| P1 | A nota sai mesmo antes do envio à Controladoria ou do fim do serviço (contratos, adiantamento), ou a data só não é preenchida? | Sai: permitir com motivo (RV2-23) |
| P2 | Quais formas e prazos de pagamento são oferecidos? O modelo não informa | Texto livre, sem padrão |
| P3 | Os percentuais de fim de semana, a multa de cancelamento e o prazo de aviso do modelo ainda valem? O jurídico revisou? | Entram como texto editável, marcado "a confirmar" |
| P4 | O modelo cita certificados rastreáveis à RBC e uma edição antiga da NBR 5419. Está correto hoje? | Não entram no texto padrão (decisão 4 do briefing) |
| P5 | A tabela de hora e km do modelo, de 2021, está atualizada? | Tabela começa vazia; o Comercial preenche |
| P6 | Há outros modelos de proposta (treinamento, elétrica, SST)? | Só o de caldeira e calibração serve de base |
| P7 | A Diretoria aprova proposta ou desconto acima de um valor? | Sem limite; só destaque no Início |
| P8 | A equipe fala "escopo" ou "serviço"? "OS" é a de papel ou a do sistema? | "Serviço"; "OS de papel" quando for a de papel |
| P9 | O material é controlado em outro lugar, já que a coluna está vazia? | Continua, com menos destaque |
| P10 | O relatório de inspeção vai mesmo para o sindicato do cliente, como diz o modelo? Quem envia? | Campo opcional no cliente; envio manual pelo Suporte |
| P11 | Quem anexa os relatórios: o técnico, o Planejamento ou o Suporte? | Os três podem |
| P12 | O valor do mês, no painel, é pela data de aprovação ou pela nota emitida? | Aprovação para vendas; emissão para faturamento, sempre separados |
