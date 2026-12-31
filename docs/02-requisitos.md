# 02 — Requisitos do Sistema RRVM (v1)

Base: `00-briefing.md` (vence em conflito), texto do cliente, PDF de OS, PDF de metas e fórmulas dos 4 mapas (rev. 05).
**[D]** = decisão do analista. **[P#]** = suposição ligada à pergunta nº # (seção 9). Cada critério de aceite tem código próprio: RF-101.a.
## 1. Vocabulário e decisões centrais
| Termo | Definição |
|---|---|
| Previsto | Soma de relatórios + certificados + laudos previstos no escopo. ART é controlada, mas não entra na soma [D] |
| Executado | Quantidade produzida, informada por tipo ao concluir o atendimento. **Move o status do escopo** |
| Liberado | Soma das quantidades dos documentos aprovados na revisão do Suporte. **Move o status do Suporte** |
| Liberação técnica | Entrega dos documentos do Planejamento ao Suporte. Preenche `dataLiberacao` do escopo (regra 4) |
| Liberação do Suporte | Aprovação do documento após a revisão. **Não** altera `dataLiberacao` |
| Início / término do escopo | Menor início e maior término reais dos atendimentos válidos (ver D3) |

- **D1. Executado ≠ liberado.** Na planilha do Suporte, a coluna "Liberados" é uma cópia de "Executados" do Planejamento; por isso não mede revisão. No sistema são dois números independentes: executado diz se o campo terminou; liberado diz se o Suporte terminou. Um escopo pode estar `Finalizado` no Planejamento e em `Pendência` no Suporte, e as duas telas mostram os dois.
- **D2. A "Data Liberação" é técnica.** Nos mapas, a revisão do Suporte começa, em mediana, 6 dias **depois** dela. Logo ela marca a entrega ao Suporte, não o envio ao cliente. Duas datas, dois campos, dois rótulos na tela.
- **D3. Entradas da regra de status.** A função pura do briefing não muda; o sistema só define o que entrega a ela:
  - `inicio` = início real; sem ele, a data planejada se for hoje ou futura; se já passou, vazio (dá `Agendar`) com selo "Atrasado".
  - `termino` = maior término, só quando **todos** os atendimentos válidos estão concluídos. Válido = não cancelado e não `nao_realizado`.
  - `executado` = soma dos atendimentos concluídos, entregue à regra só quando `termino` existe; antes, vazio. Assim um serviço de várias visitas não cai em `Reagendar` no meio.
- **D4. Zero previsto.** Zero é valor, vazio é ausência. Previsto 0 e executado 0 → `Finalizado` (igual à planilha). Para não encerrar antes da hora, o executado só vira 0 na conclusão e o status do Suporte fica **vazio até a liberação técnica**. Ver borda B1.
- **D5. Escopo é a unidade.** Chave interna própria; o código ERP é visível e único por ano, mas nenhum vínculo depende dele nem de posição.
## 2. Requisitos funcionais
### 2.1 Comercial (RF-1xx)
#### RF-101 Clientes, contatos e equipamentos
- **a)** Salvar sem razão social é bloqueado; CNPJ/CPF é opcional, mas, se informado, tem dígitos validados e não se repete. **b)** Um cliente aceita vários endereços, contatos e equipamentos (série, marca, modelo, patrimônio, acessórios).
- **c)** Cadastro com nome igual, ignorando acento e maiúsculas, avisa antes de salvar. **d)** Cliente com proposta não é excluído, só inativado; inativo não aparece em proposta nova.
- **e)** Os equipamentos marcados no item da proposta vão para o escopo e chegam ao técnico para responder se foram atendidos; não atendido exige motivo e volta na próxima visita do escopo. **f)** A ficha do equipamento lista todas as visitas que o registraram, pelo cadastro ou pelo mesmo número de série no mesmo cliente. O técnico não abre a ficha.
#### RF-102 Catálogo de serviços e modelo de escopo
- **a)** Serviço tem nome, grupo (Elétrica, Inspeção, Instrumentação, Outros), "exige campo" (sim/não) e preço padrão opcional. **b)** O modelo guarda atividades, materiais, ferramentas, EPIs, instrumentos, profissionais, duração em dias e previsto por tipo de documento. **c)** Alterar o modelo não altera escopos já criados.
- **d)** Documentos e materiais podem ser marcados para multiplicar pela quantidade cotada; fração arredonda para cima. **e)** Um serviço pode ser duplicado para criar outro mais específico.
#### RF-103 Proposta com itens e desconto
- **a)** Mostra sempre subtotal, desconto e total: 1 × R$ 149,00 com 5% exibe 149,00 / 7,45 / 141,55. **b)** Desconto em % ou valor, por item ou na proposta; total negativo é bloqueado.
- **c)** Cálculo em centavos inteiros; o desconto da proposta é rateado entre itens e a soma dos itens é igual ao total, sem sobra. **d)** Número sequencial único, sem repetição em criação simultânea. **e)** Tipo SPOT ou CONTRATO; CONTRATO exige mês inicial e quantidade de meses.
#### RF-104 Enviar, aprovar, recusar e revisar
- **a)** Só transições da seção 3.1 são aceitas; outra devolve erro 409 sem alterar nada. **b)** Enviar exige cliente, 1 item ou mais e validade. "Enviar" registra a data; não dispara e-mail (fora da v1). **c)** Recusar exige motivo. **d)** Proposta enviada não é editada: "Nova revisão" guarda a anterior e volta a rascunho.
#### RF-105 Aprovação gera OS e escopos
- **a)** Aprovar proposta de 3 itens cria 1 OS geral e os escopos `NNNNNA`, `NNNNNB`, `NNNNNC`, em uma única transação. **b)** Aprovar duas vezes (duplo clique) não cria segunda OS.
- **c)** Cada escopo nasce com cópia do modelo já calculada pela quantidade cotada, ou com o escopo ajustado no item da proposta, valor líquido do item e `dataEnvioEscopo` = data da aprovação. **d)** Depois de Z vem AA. Contrato segue a borda B5.
- **e)** O Comercial ajusta o escopo no item, só para aquela proposta. Tirar EPI ou atividade obrigatória do serviço (ou torná-la opcional) exige motivo, que vai para o histórico do escopo. **f)** Se o serviço ganhar EPI ou atividade obrigatória depois do ajuste, e não houver motivo, a aprovação pede nova revisão.
#### RF-106 Editar escopo com histórico
- **a)** Editar após a aprovação exige motivo (mín. 5 caracteres) e grava autor, data, valor antigo e novo. **b)** Permitido após a execução; mudar o previsto recalcula os status na mesma operação.
- **c)** Valor do escopo só muda por Comercial ou Admin; com nota ativa, não pode ficar abaixo do já faturado. **d)** Escopo avulso, sem item de proposta, pode ser criado na OS com motivo.
#### RF-107 OS geral
- **a)** Reúne escopos, atendimentos, documentos, notas e linha do tempo; aceita vários números de OS de papel por escopo e um número em vários escopos. **b)** PDF da OS traz todos os campos do formulário do briefing, subtotal/desconto/total e assinaturas. **c)** PDF gerado pelo técnico, ou para uso em campo, não traz preços.
### 2.2 Planejamento (RF-2xx)
#### RF-201 Fila por status
- **a)** O status é calculado pela regra de 12 passos; nenhum endpoint aceita status digitado. **b)** Contagem por status é igual ao número de linhas ao filtrar por ele.
- **c)** Filtros por cliente, serviço, tipo, técnico, material, período e código ERP; ordenar não altera vínculo. **d)** Serviços com "exige campo = não" ficam ocultos por padrão, em filtro próprio.
#### RF-202 Agenda semanal e mensal
- **a)** Atendimento de vários dias aparece em todos os dias. **b)** Mudar a data grava histórico e aparece ao técnico na próxima sincronização. **c)** No celular a agenda vira lista por dia.
#### RF-203 Agendar com equipe, veículo e conflito
- **a)** Um atendimento tem 1 responsável, 0 ou mais auxiliares, 0 ou 1 veículo e pode cobrir vários escopos da mesma OS. **b)** Sobreposição de técnico ou veículo avisa mostrando qual atendimento conflita; salvar exige confirmação e motivo (avisa, não bloqueia) [D]. **c)** Atendimento cancelado ou concluído não gera conflito futuro.
- **d)** Término planejado antes do início é bloqueado.
#### RF-204 Material
- **a)** Só os 5 valores do briefing; padrão "Não aplicável". **b)** `Aguardando Material` muda o status para `Aguardando Suprimentos` mesmo já agendado. **c)** Encaminhar ao técnico com material aguardando pede confirmação.
#### RF-205 Liberação técnica
- **a)** Parcial: envia documentos à fila do Suporte e não preenche `dataLiberacao`. **b)** Total: preenche `dataLiberacao`; exige término e data entre o término e hoje.
- **c)** Executado < previsto impede a total: agendar nova visita ou revisar o previsto com motivo. **d)** Executado > previsto permite a total com motivo; o aviso "Revisar Escopo" continua visível após `Finalizado`. **e)** Desfazer exige motivo; é obrigatório antes de criar novo atendimento em escopo já liberado.
### 2.3 Técnico no celular (RF-3xx)
#### RF-301 Só os seus atendimentos
- **a)** Lista apenas atendimentos encaminhados em que é responsável ou auxiliar; acesso pelo endereço de outro devolve 404. **b)** Nenhuma resposta da API ao perfil técnico contém preço, desconto, valor de escopo ou nota. **c)** Auxiliar vê e registra horas e fotos; só o responsável inicia e conclui.
#### RF-302 Iniciar, pausar e terminar
- **a)** Horário vem do aparelho e pode ser corrigido com motivo; término antes do início ou no futuro é bloqueado. **b)** Pausar exige motivo (ex.: aguardando peças). **c)** Concluir exige checklist obrigatório, descrição, executado por tipo (0 é aceito, vazio não) e assinaturas (RF-305).
#### RF-303 Formulário
- **a)** Testes do briefing agrupados, quantidade inteira ≥ 1; "Outros" exige texto. **b)** Avaria/reprovação exige descrição; com foto opcional. **c)** Fotos JPEG, PNG ou WebP até 10 MB na origem, reduzidas no aparelho; até 30 por atendimento. **d)** Ocorrência tem tipo, texto e hora e aparece ao Planejamento.
#### RF-304 Horas, km e despesas
- **a)** Horas por profissional, com início e fim; sobreposição da mesma pessoa avisa. **b)** Km final menor que o inicial é bloqueado. **c)** Despesa tem tipo, valor em centavos e foto opcional do comprovante; técnico altera só até concluir.
#### RF-305 Assinaturas
- **a)** Guardam imagem, nome, documento opcional do signatário, data e hora. **b)** A do técnico é sempre obrigatória; a do cliente pode ser dispensada pela borda B4. **c)** Alterar o registro após assinar invalida a assinatura e avisa.
#### RF-306 Rascunho sem internet
- **a)** Atendimento já aberto continua editável em modo avião; fechar e abrir o navegador preserva texto, fotos e assinaturas. **b)** Tela mostra "salvo no aparelho", "enviando" ou "enviado"; reenvio automático ao voltar a rede, sem duplicar.
- **c)** Se o atendimento mudou no servidor, mostra as duas versões; nada é sobrescrito em silêncio. **d)** Sair da conta com rascunho não enviado pede confirmação.
### 2.4 Suporte ao Cliente (RF-4xx)
#### RF-401 Fila de revisão
- **a)** Mostra escopos com liberação técnica parcial ou total, dias parados e responsável. **b)** Status: previsto = liberado → `Finalizado`; diferente → `Pendência` (também se liberado > previsto); sem liberação técnica → vazio. **c)** Exibe previsto, executado e liberado lado a lado.
#### RF-402 Documentos
- **a)** Tipos: relatório, certificado, laudo, ART. Cada registro tem quantidade ≥ 1, para um PDF com vários certificados. **b)** Quantidade registrada acima do executado, por tipo, é bloqueada (não vale para ART). **c)** Anexo PDF até 25 MB; nova versão preserva a anterior.
#### RF-403 Revisão, pendência e liberação
- **a)** Só transições da seção 3.3; pendência exige motivo e destino (Planejamento, técnico ou cliente). **b)** Término da revisão antes do início é bloqueado; dias de revisão = término − início. **c)** Liberar parte dos documentos atualiza o liberado e mantém `Pendência`.
#### RF-404 Envio ao cliente e à Controladoria
- **a)** São dois registros independentes, em qualquer ordem (nos mapas, o cliente costuma receber antes). **b)** Envio ao cliente é por documento liberado; `envioCliente` do escopo é a data em que o último foi enviado, com liberado ≥ previsto.
- **c)** Envio à Controladoria com status `Pendência` pede confirmação e motivo (faturamento parcial). **d)** Nenhum dos dois aceita data futura.
### 2.5 Controladoria (RF-5xx)
#### RF-501 Escopos a faturar
- **a)** Lista escopos com `envioControladoria` e saldo > 0; saldo = valor do escopo − soma das notas ativas. **b)** Situação calculada: A faturar, Faturado parcial, Faturado. Encerrar com saldo exige motivo. **c)** Escopo sem valor (importado) aparece como "valor não informado", não como zero.
#### RF-502 Registro de notas
- **a)** Guarda nº, emissão e valor por escopo; aceita várias notas por escopo e uma nota em vários escopos. **b)** Nº já usado por outro cliente avisa; valor acima do saldo é bloqueado.
- **c)** Cancelar nota exige motivo e devolve o saldo. A tela informa que o sistema não emite nota fiscal. **d)** Devolução ao Suporte registra data; dias de trabalho = devolução − envio à Controladoria.
#### RF-503 Custos planejado × realizado
- **a)** Realizado = horas × custo/hora + km × custo/km + despesas + materiais; custos por hora e km são cadastrados, sem valor padrão inventado. **b)** Sem custo/hora cadastrado, mostra "custo incompleto", nunca zero.
- **c)** Usa o custo vigente na data do apontamento; mudar o custo depois não altera o passado. **d)** Atendimento que cobre vários escopos rateia por igual, com ajuste manual [D].
### 2.6 Qualidade (RF-6xx)
#### RF-601 Painel de metas
- **a)** Mostra os 21 indicadores com valor, faixa (cor **e** letra/texto), período e origem. **b)** Sem dados mostra "sem dados", nunca 0 nem faixa D. Mês corrente mostra "parcial".
- **c)** Todo indicador automático abre a lista de escopos que o formam; a lista reproduz o valor. **d)** Mostra quantos registros foram excluídos do cálculo e o motivo.
#### RF-602 Lançamento manual
- **a)** Um valor por indicador e período (mês, trimestre, semestre ou ano); corrigir exige motivo. **b)** Indicador automático não aceita lançamento manual.
#### RF-603 Faixas e meta de vendas
- **a)** Faixas têm início de vigência; meses passados mantêm a faixa da época. **b)** Faixas sobrepostas ou com lacuna são recusadas; as iniciais trazem o selo "a confirmar". **c)** Meta mensal de vendas é cadastrada por Diretoria ou Admin.
### 2.7 Transversal (RF-7xx)
#### RF-701 Login e usuários
- **a)** Conta inativa ou senha errada dão a mesma mensagem; após 5 erros em 15 min, bloqueio de 15 min. **b)** Inativar usuário ou trocar a senha encerra as sessões abertas dele. **c)** Um usuário pode ter mais de um perfil; vale a soma das permissões. O último admin ativo não pode ser inativado.
#### RF-702 Auditoria
- **a)** Criação, alteração, exclusão, transição, login e exportação registram quem, quando, o quê, antes e depois. **b)** Não há tela nem API para alterar ou apagar auditoria. Senhas e assinaturas não aparecem nela.
#### RF-703 Importador dos 4 mapas
- **a)** Cruza **só pelo código ERP** normalizado (sem espaços); nunca por linha. **b)** Simulação primeiro, com criados, atualizados, ignorados e problemas por linha; nada é gravado até confirmar. Repetir o arquivo não duplica; código repetido nele vai para revisão manual.
- **c)** Datas fora do intervalo 2025–2027, término < início e `#REF!` entram como vazio com aviso; status da planilha é ignorado e recalculado. **d)** Nomes parecidos de técnico, cliente e responsável são sugeridos para unificação e uma pessoa confirma.
- **e)** "Liberados" do Suporte é cópia de "Executados" (D1): importa como liberado só se houver envio ao cliente. "Término" do Suporte aponta para a Data Planejada: usar o do Planejamento. Cada escopo com início importa 1 atendimento "importado", sem assinatura; os documentos entram em lote (certificado em Instrumentação, relatório nos demais). Previsto 0, término preenchido e executado vazio → executado 0, com aviso.
#### RF-704 Busca e exportação
- **a)** Busca por código ERP, OS, cliente ou nº de nota, respeitando o perfil. **b)** Listas exportam CSV com os filtros aplicados e sem colunas proibidas ao perfil.
## 3. Máquinas de estados
### 3.1 Proposta
| De | Ação | Para | Condição |
|---|---|---|---|
| rascunho | enviar | enviada | cliente, itens, validade |
| enviada | aprovar | aprovada | cria OS e escopos; se vencida, exige confirmação |
| enviada | recusar | recusada | motivo |
| enviada, recusada | nova revisão | rascunho | guarda a revisão anterior |
| rascunho, enviada | cancelar | cancelada | motivo |
| aprovada | cancelar | cancelada | motivo; nenhum atendimento iniciado, documento ou nota; cancela os escopos |

"Vencida" é selo calculado (enviada e validade < hoje), não estado. Aprovada não volta: ajustes são feitos no escopo.
### 3.2 Atendimento
| De | Ação | Para | Quem / condição |
|---|---|---|---|
| — | criar | agendado | Planejamento; data e responsável |
| agendado | encaminhar | encaminhado | Planejamento; passa a aparecer ao técnico |
| encaminhado | recolher | agendado | Planejamento |
| encaminhado | iniciar | em_andamento | técnico responsável |
| encaminhado | não realizado | nao_realizado | técnico ou Planejamento; motivo (ex.: local fechado) |
| em_andamento | pausar / retomar | pausado / em_andamento | técnico; motivo ao pausar |
| em_andamento | concluir | concluido | RF-302 |
| concluido | reabrir | em_andamento | Planejamento; motivo; escopo sem `dataLiberacao` |
| agendado, encaminhado | cancelar | cancelado | Planejamento; motivo |

`nao_realizado` e `cancelado` são finais: nova visita é novo atendimento.
### 3.3 Documento
| De | Ação | Para | Quem / condição |
|---|---|---|---|
| — | registrar | em_elaboracao | Planejamento ou técnico do atendimento |
| em_elaboracao | liberação técnica | aguardando_revisao | Planejamento |
| aguardando_revisao | iniciar revisão | em_revisao | Suporte; registra responsável |
| em_revisao | apontar pendência | pendente | Suporte; motivo e destino |
| pendente | corrigir | aguardando_revisao | destino da pendência; nova versão |
| em_revisao | liberar | liberado | Suporte; soma no liberado |
| liberado | enviar | enviado | Suporte; data |
| liberado, enviado | reabrir | em_revisao | Suporte; motivo; sai do liberado |
| qualquer, menos enviado | cancelar | cancelado | Planejamento ou Suporte; motivo |

O status do **escopo** não é máquina de estados: é calculado (briefing + D3).
## 4. Permissões
**L** lê · **A** lê e altera · **P** só os próprios · **–** sem acesso. A API aplica a regra; a tela apenas a reflete.

| Recurso / ação | admin | comercial | planejamento | tecnico | suporte | controladoria | qualidade | diretoria |
|---|---|---|---|---|---|---|---|---|
| Clientes, contatos, equipamentos | A | A | L | P (L) | L | L | L | L |
| Catálogo e modelos | A | A | A sem preço | – | L sem preço | L | L sem preço | L |
| Propostas, preços e descontos | A | A | – | – | – | L | – | L |
| Aprovar / recusar / cancelar proposta | A | A | – | – | – | – | – | A |
| OS e escopo: dados técnicos | A | A | A | P (L) | L | L | L | L |
| Escopo: valor | A | A | – | – | – | L | – | L |
| Cancelar escopo | A | A | – | – | – | – | – | A |
| Agenda, equipe, veículo, material | A | L | A | P (L) | L | – | L | L |
| Execução em campo | A | L | A | P (A) | L | L | L | L |
| Horas, km e despesas | A | – | A | P (A) | – | A | – | L |
| Concluir escopo sem campo (B1) | A | A | A | – | A | – | – | – |
| Liberação técnica | A | – | A | – | L | – | L | L |
| Documentos: registrar e corrigir | A | L | A | P (A) | A | – | L | L |
| Documentos: revisar, liberar, enviar | A | L | L | – | A | – | L | L |
| Envio à Controladoria | A | – | – | – | A | L | – | L |
| Notas e faturamento | A | L | – | – | L só nº e data | A | – | L |
| Custos cadastrados e comparativo | A | – | – | – | – | A | – | L |
| Painel da Qualidade | A | L | L | – | L | L | A | L |
| Lançamentos manuais e faixas | A | – | – | – | – | – | A | L |
| Meta de vendas | A | L | – | – | – | – | L | A |
| Usuários, perfis e importador | A | – | – | – | – | – | – | – |
| Auditoria | L | – | – | – | – | – | L sem valores | L |
## 5. Indicadores automáticos
**Regras gerais.** Dias corridos, fuso America/Sao_Paulo, mesma data = 0. Mês de referência = mês da **data final** (ou da data do evento). Média simples por escopo. O valor é arredondado a 1 casa e **a faixa usa o valor arredondado**, o mesmo que aparece na tela.
**Filtro dos prazos (1 a 5):** escopo não cancelado, previsto > 0, as duas datas preenchidas e final ≥ inicial. Fora disso o escopo é excluído e contado como excluído.

| # | Indicador | Data inicial | Data final (mês) | Filtro extra / cálculo |
|---|---|---|---|---|
| 1 | Prazo de liberação de relatórios/certificados | término do escopo | `envioCliente` | Todos os serviços; média [P1] |
| 2 | Escopos Elétrica | término do escopo | `dataLiberacao` | Grupo Elétrica; média |
| 3 | Escopos Inspeção | término do escopo | `dataLiberacao` | Grupo Inspeção; média |
| 4 | Escopos Instrumentação | término do escopo | `dataLiberacao` | Grupo Instrumentação; média |
| 5 | Liberação Suporte ao Cliente | `dataLiberacao` | `envioControladoria` | Todos os serviços; média [P2] |
| 6 | Certificados emitidos | – | liberação técnica do documento | Soma das quantidades, tipo certificado |
| 7 | Relatórios emitidos | – | liberação técnica do documento | Soma das quantidades, tipo relatório |
| 8 | Clientes finalizados e enviados | – | `envioCliente` | Nº de **escopos** com Suporte `Finalizado` e previsto > 0 [P3] |
| 9 | Laudos finalizados | – | 1ª liberação do Suporte do documento | Soma das quantidades de relatório + certificado + laudo; sem ART [P3] |
| 10 | Vendas sobre a meta (%) | – | aprovação da proposta | Σ total líquido das aprovadas não canceladas ÷ meta do mês × 100 [P4] |

**Grupo por serviço** (editável no catálogo; o escopo guarda o grupo da criação):

| Grupo | Serviços |
|---|---|
| Elétrica | Eletr. (nenhum escopo nos mapas de 2026: a importação dará "sem dados") |
| Inspeção | Insp. CALDEIRA, Insp. |
| Instrumentação | Calib.PSV, Calib.PI, Calib. |
| Outros (fora de 2 a 4, dentro de 1 e de 5 a 9) | Manut., Seg. Trab., Treinamento, Acerto de NF, Adequação e Proc., Assess. Tecnica |

**Por que assim**
- **1 × 2–4:** se todos fossem término → liberação técnica, o nº 1 repetiria os outros com meta mais frouxa. As metas somam bem: 10 (técnica) + 7 (Suporte) ≈ 20 (total).
- **5:** é a coluna "Dias do Processo (Meta)" do mapa do Suporte. A tela mostra ao lado, sem faixa, o prazo até o envio ao cliente.
- **8 e 9:** nos mapas de 2026, com o "executado", houve por mês 16 a 73 escopos enviados (só 6 a 33 clientes distintos) e 121 a 795 documentos enviados. As metas 51 e 301 só fazem sentido para escopos e para todos os documentos.
- **Reabertura:** 6 e 9 contam cada documento uma vez, na primeira data; cancelado sai da conta.

**Sem dados.** Prazos: nenhum escopo elegível. Contagens (6 a 9): nenhum documento liberado nem enviado, de qualquer tipo, no mês; havendo algum, a contagem pode ser 0 real. Vendas: meta ausente ou zero; com meta e sem venda, 0%.

**Exemplos para teste**
- Término 30/06, liberação 08/07, Controladoria 15/07: julho, 8 dias no grupo e 7 no Suporte.
- Inspeção: média 10,04 exibe 10,0 → A; média 10,06 exibe 10,1 → B.
- 400 certificados → B; 401 → A; 200 → D; 201 → C.
- Aprovação em 01/08 às 01:00 UTC → 31/07 em São Paulo → conta em julho.
## 6. Casos de borda
**B1. Zero certificados previstos** (nos mapas, 130 escopos; 80 são Acerto de NF)
- *Com campo:* na conclusão, executado 0 → status do escopo `Finalizado`, situação `Relatório`; "Concluir sem documentos" preenche `dataLiberacao` → `Finalizado`. Executado > 0 → `Executado (Revisar Escopo)`.
- *Sem campo (ex.: Acerto de NF):* "Concluir administrativo" (Comercial, Planejamento ou Suporte) grava, na mesma data, início, término, executado 0, `dataLiberacao` e `envioControladoria`. Antes disso fica `Agendar`.
- Status do Suporte: `Finalizado` (0 = 0) após a liberação técnica. Não entra nos indicadores 1 a 5 e 8.

**B2. Nota parcial.** Escopo de R$ 1.000,00 com nota de R$ 400,00 → Faturado parcial, saldo R$ 600,00; segunda nota de R$ 600,00 → Faturado. Pode ocorrer com o Suporte em `Pendência`.

**B3. Escopo cancelado.** Exige motivo; bloqueado se houver atendimento em andamento, documento enviado ou nota ativa. Cancela atendimentos futuros e documentos abertos. Sai das filas e dos indicadores, continua na busca e no histórico. Os custos já lançados permanecem no comparativo. As vendas não mudam: só o cancelamento da proposta as altera. Reativar: só Admin, com motivo.

**B4. Cliente ausente na assinatura.** O técnico marca "Sem assinatura do cliente" e escolhe ausente, recusou ou atendimento remoto, com observação obrigatória. Conclui normalmente; o PDF imprime o motivo no lugar da assinatura e a OS recebe o selo "assinatura pendente". O Planejamento pode anexar depois a via assinada. Não bloqueia liberação nem faturamento [P5].

**B5. Contrato mensal recorrente.** A aprovação cria de uma vez um escopo por item e mês, com `mesReferencia` (AAAA-MM). Código `90001A-JAN27`: o ano evita colisão entre contratos longos. Importados mantêm o código original (ex.: `80001JAN`), com ano do mapa. O valor do item é mensal; o total da proposta = mensal × meses. Meses futuros ficam ocultos na fila até 30 dias antes. Encerrar o contrato cancela só os meses sem execução [P4].

**B6. Outros.** Previsto alterado após a liberação pode levar a `Reagendar` (regra 3 vem antes da 4): correto, e o sistema avisa ao salvar. Previsto vazio não é zero: status do escopo vazio e liberação total bloqueada até preencher. Dois usuários editando o mesmo escopo: o segundo recebe aviso de conflito (409).
## 7. Requisitos não funcionais
| ID | Requisito | Medida |
|---|---|---|
| RNF-01 | Desempenho da API | p95 ≤ 500 ms em listas paginadas, com 10.000 escopos e 20 usuários simultâneos |
| RNF-02 | Carga no celular | Tela do técnico utilizável em ≤ 4 s em 4G lento simulado |
| RNF-03 | Painel | ≤ 2 s para 12 meses com 10.000 escopos |
| RNF-04 | Responsivo | 360 a 1920 px sem rolagem horizontal da página; toque ≥ 44 px no técnico |
| RNF-05 | Acessibilidade | WCAG 2.1 AA: contraste ≥ 4,5:1, teclado completo, 0 erro crítico no axe |
| RNF-06 | Sessão | Cookie httpOnly, Secure e SameSite; expira em 12 h sem uso |
| RNF-07 | Autorização | 100% das rotas negam por padrão; teste automático para cada célula da matriz |
| RNF-08 | Anexos | Tipo verificado pelo conteúdo; acesso só autenticado e conforme o perfil |
| RNF-09 | Dados pessoais | Sem dado pessoal em log ou URL; retenção e base legal a confirmar com o jurídico |
| RNF-10 | Backup | Diário, retenção de 30 dias, restauração testada; perda máx. 24 h, retorno em 8 h |
| RNF-11 | Qualidade | Regras puras com cobertura ≥ 95%; as 12 regras de status com um teste cada, mais a ordem |
| RNF-12 | Navegadores | Duas últimas versões de Chrome, Edge, Firefox e Safari; Android e iOS |
| RNF-13 | Instalação | `npm install && npm run dev` funciona sem banco instalado |
## 8. Fora da v1 (citado pelo cliente)
Integração com sistemas técnicos e ERP; emissão fiscal; e-mail/WhatsApp automáticos; estoque; folha; financeiro completo; produtividade por departamento e tempo de execução como metas (não têm meta no PDF).
## 9. Perguntas ao cliente
| # | Pergunta | Suposição adotada |
|---|---|---|
| P1 | O "Prazo de liberação de relatórios/certificados" termina na entrega ao Suporte ou no envio ao cliente? | Do término do serviço ao envio ao cliente |
| P2 | O prazo do Suporte termina no envio à Controladoria ou ao cliente? | Controladoria, como na fórmula do mapa |
| P3 | "Clientes finalizados" conta clientes ou escopos? "Laudos" são todos os documentos? | Escopos; todos, menos ART |
| P4 | Contrato aprovado conta inteiro nas vendas do mês ou mês a mês? | Valor total no mês da aprovação |
| P5 | OS sem assinatura do cliente pode ser liberada e faturada? | Sim, com motivo registrado |
| P6 | As faixas das metas (sinais trocados no PDF) estão corretas como interpretamos? | Tabela do briefing, editável |
| P7 | Manutenção, Adequação e Assessoria contam em algum processo (ex.: Elétrica)? | Não; grupo Outros |
| P8 | Quem faz a liberação técnica e quem pode aprovar proposta ou desconto alto? | Planejamento; Comercial e Diretoria, sem limite de desconto |
| P9 | Prazos são em dias corridos ou úteis? | Corridos, como na planilha |
| P10 | O número da proposta deve continuar a sequência atual? A partir de qual? | Número inicial configurável pelo Admin |
