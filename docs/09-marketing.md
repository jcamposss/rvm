# 09 — Lançamento do Sistema RRVM

## Mensagem central
Do orçamento ao faturamento, cada serviço é registrado uma vez e a situação dele é calculada pelo sistema, sem redigitar entre planilhas.

## O que muda para cada setor (e onde conferir)
| Setor | Benefício | Onde conferir |
|---|---|---|
| Comercial | Aprovar a proposta cria a OS e um escopo por item, já com o modelo do serviço | Propostas → Aprovar → abrir a OS |
| Planejamento | Fila por situação calculada, agenda e aviso de conflito de técnico ou veículo | Planejamento e Agenda |
| Técnico | No celular, vê os seus atendimentos; registra testes, fotos, despesas e assinaturas; o rascunho fica no aparelho se a internet cair | Meus atendimentos |
| Suporte | O que foi executado e o que já foi liberado aparecem separados; pendência tem motivo e destino | Suporte ao Cliente e Documentos |
| Controladoria | Lista o que falta faturar, aceita várias notas por escopo e mostra custo previsto × realizado | A faturar, Notas, Custos |
| Qualidade | Indicadores automáticos abrem a lista de escopos que formou o valor | Indicadores |
| Diretoria | Vendas do mês contra a meta cadastrada e histórico de quem alterou o quê | Início e Auditoria |

Limites da primeira versão: não emite nota fiscal, não envia e-mail nem WhatsApp, não integra com ERP e não controla estoque, folha ou ponto.

## Comunicado interno (para o diretor enviar)
**Assunto:** Novo sistema da RRVM — piloto a partir de [data de início]

Pessoal,

Vamos começar a usar um sistema próprio para acompanhar propostas, OS, atendimentos, documentos e faturamento. Ele substituirá aos poucos os mapas de execução em planilha.

A troca não será de uma vez. O piloto começa em [data de início] com [equipe e tipo de serviço do piloto]. Nesse período os mapas continuam valendo e serão preenchidos em paralelo para os serviços do piloto. Sim, é trabalho em dobro, e por isso o piloto é pequeno. Só deixaremos as planilhas quando os dois registros baterem.

O acesso é em [endereço do sistema], pelo computador ou celular. Cada pessoa receberá um usuário e uma senha provisória, trocada no primeiro acesso. Não compartilhe o seu: o sistema registra quem fez cada alteração.

[Nome do responsável] vai acompanhar o piloto. Erros, dúvidas e o que estiver atrapalhando devem ir para [canal de contato]. Na reunião de [data] mostraremos o sistema funcionando.

[Nome]
[Cargo]

## Mensagem para clientes
> Olá, [nome do contato]. A RRVM está passando a registrar os atendimentos em um sistema próprio. Ao fim do serviço, nosso técnico poderá pedir sua assinatura na tela do aparelho, como aceite do atendimento; ficam registrados nome, cargo, data e hora, além de dados técnicos do acesso. Relatórios e certificados continuam sendo enviados pelos canais de sempre. Dúvidas: [contato]. — [remetente]

## Demonstração de 10 minutos
**Preparo:** base de demonstração em ambiente separado (`npm run db:seed`), só com dados fictícios. Usuários `perfil@demo.rrvm`; a senha aparece ao rodar o comando. Deixar um computador e um celular abertos. Ensaiar uma vez no mesmo dia do seed, pois os exemplos usam a data de hoje.

| Min | Usuário | O que fazer e dizer |
|---|---|---|
| 0–2 | comercial | Nova proposta para "Metalúrgica Fictícia", item Calib.PSV, quantidade 6, com 6 certificados previstos e um desconto. Mostrar subtotal, desconto e total. Marcar como enviada (só anota a data) e aprovar. |
| 2–4 | planejamento | Abrir a OS criada, agendar a visita para o técnico de demonstração e encaminhar. Mostrar o aviso de conflito no exemplo já pronto na Agenda e as colunas do Planejamento. |
| 4–7 | tecnico (celular) | Em Meus atendimentos, abrir o que está em andamento em "Laticínios Exemplo do Vale". Desligar a internet, preencher um teste e uma observação, religar e mostrar o envio. Colher as assinaturas e concluir. |
| 7–8 | suporte | Em Documentos, mostrar os exemplos de "Alimentos Faz de Conta": aguardando revisão, em revisão, com pendência, liberado e enviado. |
| 8–9 | controladoria | A faturar e Notas: faturamento parcial de "Autopeças Protótipo" e a lista do que falta. |
| 9–10 | qualidade | Abrir um indicador e a lista que o compõe. Dizer que as faixas ainda estão "a confirmar". |

## Plano de adoção em 4 semanas
**Antes:** sistema instalado e com cópia de segurança testada; usuários, clientes, preços e custos por hora e km cadastrados (sem eles o custo aparece como incompleto). Escolher responsável, equipe piloto e um tipo de serviço.

| Semana | O que fazer | Só avançar se |
|---|---|---|
| 1 | Simular a importação dos mapas, revisar problemas e nomes repetidos, confirmar. Treinar a equipe piloto, cada perfil na sua tela. | Os escopos do piloto conferem com os mapas, um a um |
| 2 | Piloto em paralelo: propostas novas, agenda e atendimentos do piloto no sistema e nos mapas. Conversa curta diária sobre o que travou. | Os técnicos do piloto concluem atendimentos no celular sem refazer no papel |
| 3 | Incluir Suporte e Controladoria nos mesmos escopos. Comparar sistema e mapas no fim da semana e anotar a causa de cada diferença. | Não há diferença sem explicação |
| 4 | Revisar o piloto com a diretoria: corrigir, repetir ou ampliar. Se ampliar, marcar o dia em que os mapas dos setores incluídos passam a ser só consulta. | Decisão registrada, com responsável |

Atenção ao reimportar: a planilha atualiza apenas o que veio dela e não foi mexido no sistema. O que já foi alterado aparece para revisão e é ajustado na tela. Itens importados chegam sem assinatura e sem valor, e datas inválidas entram vazias.

## Objeções prováveis
| Objeção | Resposta honesta |
|---|---|
| "Vou digitar duas vezes." | No piloto, sim, para os serviços escolhidos. Termina quando a conferência bater e os mapas virarem consulta. |
| "A planilha é mais rápida." | Para anotar uma célula, pode ser. O ganho está em não copiar entre mapas nem perder o vínculo quando alguém ordena linhas. Se uma tela exigir passos demais, anote qual. |
| "Lá no cliente não tem internet." | Abra o atendimento uma vez com internet. Depois o registro fica no aparelho e é enviado quando a conexão voltar; não limpe o navegador nem troque de aparelho antes disso. |
| "Quero mudar o status na mão." | Não dá. Ele vem das datas, do material e das quantidades. Se estiver errado, corrija o dado; se a regra estiver errada, avise. |
| "É para me vigiar?" | O sistema registra quem alterou e quando, e na assinatura guarda dados do aparelho e da conexão. Não coleta localização, e as horas da OS não são controle de ponto. |
| "O cliente não está para assinar." | O técnico registra o motivo e conclui. A OS fica marcada como assinatura pendente. |
| "Já fecho a nota e o envio por aqui?" | Não. A nota é emitida fora e o e-mail é enviado fora; o sistema guarda o registro. |

## Como medir a adoção com dados do sistema
Acompanhar toda semana, sempre comparando com a lista de serviços do piloto. Os alvos são definidos depois da primeira semana, com o que se observar.

| Pergunta | Onde olhar |
|---|---|
| As pessoas estão entrando? | Usuários → Último acesso; Auditoria → entradas, por pessoa e período |
| O trabalho do piloto está no sistema? | OS e Planejamento (filtros por técnico, serviço e período) contra os mapas |
| Os atendimentos são concluídos no sistema? | Agenda e atendimentos de cada OS; Auditoria → atendimentos concluídos |
| Há coisa parada ou incompleta? | Início e Planejamento → "Só atrasados"; OS sem assinatura do cliente |
| Suporte e Controladoria usam o fluxo? | Documentos por estado; Notas; A faturar |
| Os dados servem para indicador? | Indicadores → registros excluídos do cálculo e motivo |

A Auditoria pode ser exportada em CSV para comparar semanas. Uso baixo é motivo para perguntar o que atrapalha, não para ranquear pessoas.
