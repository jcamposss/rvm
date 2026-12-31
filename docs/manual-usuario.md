# Manual do usuário

Ache o seu perfil e siga os passos. Quem tem mais de um perfil vê a soma dos menus. Nomes em **negrito** são os da tela.

- [Para todos](#para-todos)
- [Comercial](#comercial)
- [Planejamento](#planejamento)
- [Técnico](#técnico-no-celular)
- [Suporte ao Cliente](#suporte-ao-cliente)
- [Controladoria](#controladoria)
- [Qualidade](#qualidade)
- [Diretoria](#diretoria)
- [Administração](#administração)

## Para todos

**Entrar.** Escreva **E-mail** e **Senha** e toque em **Entrar**. No primeiro acesso, a tela **Crie a sua senha** pede uma nova, com 10 caracteres ou mais. Esqueceu a senha? Peça outra ao administrador. Depois de 5 erros, espere 15 minutos.

**Início.** Mostra o que está esperando você. Toque em um item para abrir a lista já filtrada.

**Buscar.** O campo no topo procura código do escopo, OS, cliente ou nota.

**Avisos.** O sino mostra novidades, como uma ocorrência em campo ou uma correção pedida.

**Listas.** Filtre e, se precisar, baixe o resultado em **Planilha** (arquivo CSV).

**Sua conta.** Toque no seu nome (no celular, no menu) para trocar o tema, **Trocar senha** ou **Sair da conta**.

### Palavras que você vai ver

| Palavra | Significado |
|---|---|
| Proposta | O orçamento. Aprovada, cria a OS e os escopos |
| OS | O trabalho inteiro para o cliente, ex.: OS-000181 |
| Escopo | Cada serviço da OS, ex.: 1222A e 1222B |
| Visita ou atendimento | Uma ida da equipe ao cliente. Um escopo pode ter várias |
| Previsto, executado, liberado | Documentos combinados, feitos em campo e aprovados na revisão |

**O status é calculado.** Ninguém digita. Para mudá-lo, faça a etapa que falta:

| Status | O que falta |
|---|---|
| Agendar | Marcar a visita |
| Aguardando Suprimentos, Aguardando Cliente, Devolvido | Resolver o material |
| Agendado, Em atendimento | O técnico iniciar ou concluir |
| Reagendar | Foi feito menos que o previsto: nova visita ou rever o previsto |
| Executado | Informar quantos documentos eram previstos |
| Relatório | Registrar os documentos e entregar ao Suporte |
| Executado (Revisar Escopo) | Foi feito mais que o previsto: conferir |
| Finalizado | O campo terminou e o Suporte recebeu |

Se outra pessoa mudou o mesmo registro, a tela avisa e mostra a diferença. Nada é sobrescrito sem você ver.

## Comercial

**Cadastrar cliente.** **Clientes** → **Novo cliente** → preencha → **Cadastrar cliente**. Na ficha, use **Novo equipamento** para os equipamentos dele.

**Equipamentos no serviço.** No item da proposta, abra **Equipamentos do cliente** e marque os que o serviço vai atender (dá para cadastrar um novo ali mesmo). Aprovada a proposta, eles vão para o escopo; o Planejamento muda em **Editar escopo**. O técnico recebe a lista pronta e responde **Atendido** ou **Não atendido**, com o motivo. O que não foi atendido volta sozinho na próxima visita do mesmo escopo.

**Histórico do equipamento.** **Clientes** → cliente → **Ver histórico** no equipamento. Aparecem todas as visitas que passaram por ele, mesmo as que o técnico digitou à mão, se o número de série for igual. Equipamento digitado e ainda sem cadastro: abra a visita, aba **Registro do técnico**, e use **Cadastrar no cliente**.

**Fazer uma proposta**
1. **Propostas** → **Nova proposta**.
2. Escolha o cliente, o tipo e a data em **Válida até**.
3. Em cada item, escolha o serviço, a quantidade e o valor. **Incluir item** acrescenta outro.
4. Abra **Descrição, local e quantidades previstas** e informe quantos relatórios, certificados e laudos serão entregues. Esse número decide quando o escopo termina.
5. Confira subtotal, desconto e total. Toque em **Salvar rascunho**.

**Enviar.** Mande a proposta ao cliente como você já faz. Depois toque em **Marcar como enviada** → **Registrar envio**. O sistema só guarda a data; não manda e-mail.

**Resposta do cliente**
- Aceitou: **Aprovar**. O sistema cria a OS e um escopo por item, já preenchidos com o modelo do serviço. **Abrir OS-…** leva até ela.
- Recusou: **Recusar** e escreva o motivo.
- Quer mudar algo: **Nova revisão**. A versão anterior fica guardada.

**Mudar um escopo já aprovado.** Abra o escopo → **Editar escopo** e explique o motivo. O valor muda em **Alterar valor**. Tudo fica na aba **Histórico**.

**Serviço que não estava na proposta.** Na OS, use **Incluir escopo fora da proposta**.

**Modelos de serviço.** Em **Serviços**, defina atividades, materiais, ferramentas, EPIs, instrumentos e profissionais. Mudar o modelo não altera escopos que já existem. Marque **Multiplicar pela quantidade cotada** no que cresce com a quantidade: 10 calibrações, 10 certificados. Para criar um serviço parecido com outro, abra o existente e use **Duplicar**.

**Escopo na proposta.** Ao escolher o serviço, o escopo já vem pronto em **Escopo para o Planejamento e o técnico**. Para um caso diferente, use **Ajustar só nesta proposta**. Tirar EPI ou atividade obrigatória pede um motivo, que o Planejamento vê no histórico do escopo.

## Planejamento

**Ver a fila.** **Planejamento** mostra os escopos em **Quadro** ou **Lista**: destravar, programar, em campo e entregar ao Suporte.

**Agendar uma visita**
1. No escopo, toque em **Agendar visita**.
2. Marque os escopos que a equipe vai atender.
3. Informe **Primeiro dia**, **Último dia** e, se quiser, o horário.
4. Escolha **Responsável**, **Auxiliares** e **Veículo**.
5. Deixe **Encaminhar ao técnico agora** marcado para a visita aparecer no celular dele.
6. Toque em **Agendar visita**. Se alguém ou o veículo já estiver ocupado, a tela mostra o conflito; para seguir, escreva o motivo.

**Material.** No escopo, aba **Visitas e material**: escolha a situação e **Salvar planejamento**.

**Mudar uma visita.** Abra-a pela **Agenda**:
- **Editar**: data, equipe ou veículo.
- **Recolher**: tira do celular do técnico. **Encaminhar ao técnico** devolve.
- **Cancelar visita**: pede motivo.
- **Reabrir**: para corrigir uma visita concluída. O registro assinado fica guardado e as assinaturas são colhidas de novo.
- **Anexar via assinada**: quando o cliente não assinou no celular.

**Entregar ao Suporte**
1. No escopo, aba **Documentos** → **Registrar documento**: tipo, número e quantos há no arquivo.
2. Abra o documento → **Anexar PDF**.
3. Volte ao escopo → **Entregar ao Suporte**. Escolha tudo ou só alguns documentos → **Entregar**.

Marque **Documento sensível** se houver dado de saúde ou pessoal. Só Administração, Planejamento e Suporte abrem.

**Correção pedida pelo Suporte.** Abra o documento → **Enviar correção** → arquivo novo e o que mudou → **Enviar para revisão**.

**Serviço sem visita** (ex.: acerto de nota): no escopo, use **Concluir**.

**Equipe.** Em **Equipe e veículos**, **Novo profissional** e **Novo veículo**.

## Técnico, no celular

A tela **Meus atendimentos** mostra só as suas visitas. Abra-a com internet antes de sair: as dos próximos 3 dias ficam guardadas no aparelho.

**Fazer o atendimento**
1. Toque no cliente. Em **Local e o que levar** estão endereço, contato, material e EPIs.
2. Ao chegar, **Iniciar**. Esqueceu? Use **Corrigir horário** e explique.
3. Preencha as partes: **Checklist**, **Equipamento e relato**, **Serviço executado**, **Testes**, **Fotos**, **Avarias e ocorrências**.
4. Em **Serviço executado**, diga quantos documentos o serviço vai gerar. Se nenhum, escreva 0 ou use **Pôr 0 nos vazios**.
5. Em **Horas, km e despesas**, use **Lançar horas**, **Lançar km** e **Lançar despesa**, com foto do comprovante. Não é registro de ponto.
6. Por último, **Assinaturas** → **Assinar**: a sua e a do cliente. Se ele não puder, **Cliente não vai assinar**.
7. **Concluir**. Se faltar algo, a tela lista o que é; toque no item para ir até lá.

Mudou o registro ou as fotos depois de assinar? É preciso assinar de novo.

**Parou no meio?** **Pausar**, com o motivo, e depois **Retomar atendimento**.
**Não deu para fazer?** Antes de iniciar, **Não foi possível**. O Planejamento é avisado e marca outra visita.
**Problema no local?** **Avarias e ocorrências** → **Avisar uma ocorrência**.
**Tem o relatório pronto?** **Relatórios e certificados** → **Registrar documento** e depois **Enviar PDF**.

**Sem internet.** Continue normalmente. Olhe o aviso no alto do atendimento:

| Aviso | O que fazer |
|---|---|
| **Salvo no aparelho** | Nada. Será enviado quando a internet voltar |
| **Enviando…** | Deixe a tela aberta |
| **Tudo enviado** | Pode fechar |
| **Precisa de você** | Toque em **Resolver** ou **Comparar e escolher** |

Não limpe os dados do navegador antes de ver **Tudo enviado**.

**Auxiliar** envia fotos e lança as próprias horas. Só o responsável inicia, preenche e conclui.

## Suporte ao Cliente

A tela **Suporte ao Cliente** separa os escopos em **A revisar**, **Com pendência**, **Enviar ao cliente**, **Enviar à Controladoria** e **Encerrados**.

**Revisar**
1. Abra o escopo e depois o documento → **Começar a revisar**.
2. Em **Arquivos**, **Abrir** mostra o PDF.
3. Está certo: **Liberar**. A versão liberada não muda mais.
4. Tem erro: **Pedir correção**, diga quem corrige e o que está errado.

Se a correção depende do cliente, você mesmo usa **Enviar correção** quando ele responder. Para mexer em um documento já liberado, **Reabrir revisão**.

**Enviar ao cliente.** Mande os arquivos como você já faz. Depois, no escopo, aba **Documentos** → **Registrar envio ao cliente**.

**Enviar à Controladoria.** Na mesma aba, **Enviar à Controladoria**. Se faltar documento, a tela pede confirmação e motivo. A ordem entre os dois envios é livre.

## Controladoria

**Registrar uma nota** (depois de emitida fora do sistema)
1. **A faturar** → **Faturar** na linha do escopo → **Registrar nota deste escopo**.
2. Informe número, data de emissão, CNPJ de quem emitiu e o valor de cada escopo.
3. **Registrar nota**. O valor não pode passar do saldo. Pode haver várias notas por escopo, e uma nota pode cobrir vários.
4. Na nota, **Anexar PDF** guarda o arquivo.

Em **Faturar** também há **Devolver ao Suporte**, **Encerrar com saldo** e **Reabrir faturamento**. Para anular, abra a nota → **Cancelar nota**: o saldo volta.

**Valor não informado** aparece em escopo importado das planilhas. Peça ao Comercial para informar o valor.

**Despesas.** Em **Despesas**, veja o **Comprovante** e toque em **Aprovar** ou **Recusar**.

**Custos.** Em **Custos** → **Custo por hora e km** → **Novo custo**, cadastre os valores. Sem eles, o escopo aparece como incompleto. Abra um escopo para comparar previsto e realizado, **Editar previsto e materiais** ou, em visita com vários escopos, **Ajustar** a divisão.

## Qualidade

**Ver os indicadores.** **Indicadores** mostra o mês com faixas de A (superada) a D (muito abaixo). **Sem dados** não é zero. Toque em um indicador para ver o histórico e, nos automáticos, os registros que formam o número.

**Lançar um valor.** Nos manuais (absenteísmo, satisfação, 5S e outros), **Lançar** → valor → **Lançar valor**. Corrigir depois pede motivo.

**Mudar as metas.** No indicador, **Alterar faixas** → data de início → **Salvar faixas**. Meses anteriores mantêm a faixa da época. As faixas iniciais foram interpretadas do PDF de metas: confira e marque **Faixas confirmadas pela Qualidade**.

A **Auditoria** mostra quem fez o quê e quando.

## Diretoria

- **Início**: vendas do mês, equipe em campo e indicadores.
- **Aprovar proposta**: abra-a em **Propostas** → **Aprovar** ou **Recusar**.
- **Meta de vendas**: **Definir** ou **Alterar** a meta de cada mês → **Salvar meta**.
- **Custos**, **A faturar** e **Notas**: só consulta.

## Administração

**Criar usuário.** **Usuários** → **Novo usuário** → nome, e-mail, perfis e **Senha provisória** → **Criar usuário**. Para técnico, ligue ao **Profissional da equipe**: é isso que faz as visitas aparecerem para ele.

**Pessoa esqueceu a senha.** **Nova senha** na linha dela → **Criar senha provisória**.

**Pessoa saiu da empresa.** **Editar** → desmarque **Pode entrar no sistema**. O acesso cai na hora e o histórico fica.

**Antes de começar a usar.** Em **Configuração**, preencha os dados da empresa (saem nos PDFs), os próximos números de proposta e OS e o texto que o cliente aceita ao assinar.

**Trazer os Mapas de Execução**
1. **Importar planilhas** → escolha o ano e os quatro arquivos → **Simular importação**. Nada é gravado ainda.
2. Em **Nomes parecidos**, diga se as grafias são a mesma pessoa ou empresa: **São a mesma** ou **Manter separados**.
3. Em **Linhas**, confira os avisos e o que ficará de fora.
4. **Gravar no sistema**, ou **Descartar** para corrigir a planilha e tentar de novo.

Importar o mesmo arquivo outra vez não duplica.
