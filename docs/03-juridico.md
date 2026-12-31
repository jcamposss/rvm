# Jurídico: riscos e controles do Sistema RRVM

> **Material informativo, para validação por advogado inscrito na OAB. Não é parecer nem consultoria jurídica.**
> Consulta às fontes: 23/12/2026. Os artigos citados foram conferidos na página oficial, salvo onde está **a confirmar**: isso indica texto não lido nesta pesquisa. "Recomendação" é decisão de projeto, não exigência legal.

## 1. LGPD ([Lei 13.709/2018][lgpd])
**Papéis.** Para clientes e equipe própria, a RRVM tende a ser controladora: ela decide o uso dos dados. O desenvolvedor, se hospedar ou acessar a base, tende a ser operador e deve seguir as instruções dela (art. 39). Em SST feita para funcionários de clientes, a RRVM pode ser operadora: **advogado deve definir por serviço**.

| Dado no sistema | Base legal provável | Cuidado |
|---|---|---|
| Contato do cliente (nome, telefone, e-mail) | Legítimo interesse, art. 7º, IX; contrato, art. 7º, V, só se o titular for parte ou pedir as tratativas | Dado de empresa não é pessoal; o do contato é. Coletar só o necessário (art. 6º) |
| Técnico (nome, agenda, horas, km, despesas) | Contrato, art. 7º, V; obrigação legal, art. 7º, II | Não depender de consentimento: há subordinação, e ele é revogável (art. 18, IX) |
| Fotos em campo | Contrato ou legítimo interesse, art. 7º, V e IX | Fotografar o equipamento, não pessoas. Crachá, rosto e placa podem identificar alguém |
| Assinatura, nome e cargo de quem assina | Exercício de direitos, art. 7º, VI; legítimo interesse, art. 7º, IX | Não exigir CPF por padrão |
| Saúde ocupacional (PPP, laudo nominal, afastamento) | Obrigação legal, art. 11, II, "a"; exercício de direitos, art. 11, II, "d" | **Dado sensível** (art. 5º, II). Legítimo interesse não consta do art. 11 |
| Absenteísmo e acidentes (Qualidade) | Preferir número agregado, sem nome | Motivo de saúde de pessoa identificável é sensível |

Nem todo documento de SST é sensível: um laudo de ruído do ambiente, sem nomes, em regra não é. O PPP individual deve ser tratado como sensível.

**Direitos do titular.** Confirmação, acesso, correção, anonimização ou eliminação do excessivo e informação sobre compartilhamento (art. 18). Confirmação e acesso: resposta simplificada imediata ou declaração completa em até 15 dias (art. 19). Eliminar não é absoluto: o art. 16, I, permite conservar para cumprir obrigação legal.

**Governança.** Manter registro das operações de tratamento (art. 37), indicar encarregado e divulgar seu contato (art. 41). Há regras simplificadas para agentes de pequeno porte (Resolução CD/ANPD 2/2022): **enquadramento da RRVM a confirmar**.

**Servidor no exterior.** A hospedagem fica na União Europeia, reconhecida como adequada pela Resolução CD/ANPD 32/2026 ([ANPD][anpd-int]), o que permite a transferência pelo art. 33, I.

**Documentos.** Rascunhos de política, canal, plano de vazamento e demais textos em [docs/lgpd](lgpd/README.md).

**Segurança.** Medidas técnicas e administrativas desde a concepção do produto (art. 46, § 2º). Quem viola a lei e causa dano responde por ele; o operador pode responder solidariamente (art. 42).

**Incidente.** Comunicar à ANPD e aos titulares o que possa causar risco ou dano relevante (art. 48). A Resolução CD/ANPD 15/2024 prevê 3 dias úteis para comunicar, 20 dias úteis para complementar e guarda do registro por no mínimo 5 anos, segundo [resumo de escritório][mf-inc] consultado em 31/12/2026; texto oficial **a conferir** na [página da ANPD][anpd-inc]. Prazo em dobro para pequeno porte: as fontes divergem, **a confirmar**. Recomendação: definir já quem decide, quem comunica e como extrair os registros de acesso.

## 2. Assinatura desenhada no celular
- **Tem valor possível, mas não presunção automática.** A presunção do art. 10, § 1º, da [MP 2.200-2/2001][mp2200] é para certificado ICP-Brasil. O § 2º admite outro meio de provar autoria e integridade, se aceito pelas partes ou por quem recebe o documento.
- **A [Lei 14.063/2020][l14063] não regula a OS entre empresas privadas** (art. 2º, parágrafo único). Alcança interações com entes públicos. As classes do art. 4º (simples, avançada, qualificada) servem aqui só como referência técnica.
- O desenho isolado prova pouco e deve ser tratado como nível simples. Hash e trilha reforçam a integridade; **não o transformam em assinatura avançada ou qualificada**.
- **Cliente público:** verificar o nível exigido pelo ente (art. 5º).
- **Laudos, certificados e ART:** podem exigir assinatura do responsável técnico em outro formato (CREA/CONFEA, NR-13, acreditação): **a confirmar**. Não usar o desenho nesses casos sem validação.

**Evidências a guardar em cada assinatura:**
1. nome e cargo declarados por quem assinou, e usuário autenticado que colheu a assinatura;
2. imagem do traço (sem pressão nem velocidade, para não criar discussão sobre biometria);
3. data e hora do aparelho **e** do servidor, com aviso de coleta sem internet;
4. número e versão da OS, com hash SHA-256 do conteúdo apresentado;
5. IP e identificação do navegador no envio; texto de aceite exibido, com sua versão;
6. recusa ou ausência do cliente, com motivo, sem assinatura substituta.

**Aceite prévio (recomendação):** incluir na proposta ou no contrato cláusula em que o cliente aceita a assinatura eletrônica das OS. Isso atende à ideia de meio "aceito pelas partes".
Declarações em documento assinado presumem-se verdadeiras quanto aos signatários (art. 219), e reprodução eletrônica prova o fato se não for impugnada (art. 225, [Código Civil][cc]).

**Conflito com o briefing a tratar:** o escopo é editável após a execução. A OS assinada não deve mudar: a alteração gera nova revisão, com motivo, e a versão assinada continua acessível.

## 3. Prazos de guarda
Prescrição não é, em si, ordem de guardar; é o período em que a prova pode ser necessária.

| Documento | Referência | Sugestão de projeto (validar) |
|---|---|---|
| OS, proposta, aceite, fotos ligadas à OS | Prescrição geral de 10 anos (art. 205); reparação civil, 3 anos (art. 206, § 3º, V); dívida líquida, 5 anos (art. 206, § 5º, I), [Código Civil][cc] | 10 anos após o encerramento |
| Notas e comprovantes fiscais | Conservar até prescreverem os créditos tributários ([CTN][ctn], art. 195, par. único; arts. 173 e 174) | Prazo definido pelo contador; não usar "5 anos da nota" como regra automática |
| Horas e documentos trabalhistas | 5 anos, até 2 anos após o fim do contrato ([CLT][clt], art. 11) | Vigência do contrato + 5 anos; FGTS e previdência a confirmar |
| PPP, PGR e prontuário de saúde | Prazo de 20 anos nas normas de SST e previdenciárias: **a confirmar** (conferir a [NR-1][nr1], a NR-7 e a IN PRES/INSS 128/2022) | Não apagar até validação |
| Relatórios de inspeção, calibração e ART | NR-13, CREA/CONFEA e acreditação: **a confirmar** | Mínimo de 10 anos; vida útil do equipamento se a norma ou o contrato exigir |
| Registros de acesso e auditoria | Prazo específico **a confirmar** | Alinhar ao documento correspondente |

Papel digitalizado: a [Lei 13.874/2019][l13874], art. 3º, X, equipara o digital ao físico conforme regulamento (art. 18). Requisitos do Decreto 10.278/2020 **a confirmar** antes de descartar qualquer original.

## 4. Horas do técnico: apontamento não é ponto
- Estabelecimento com mais de 20 trabalhadores deve anotar entrada e saída; no trabalho externo, o horário consta de registro em poder do empregado (CLT, art. 74, §§ 2º e 3º, na redação da [Lei 13.874/2019][l13874], art. 15).
- O apontamento da OS mede **execução e custo do serviço**. Não registra jornada, intervalo ou deslocamento completo e não deve substituir o ponto nem alimentar a folha.
- **Mesmo assim pode virar prova** em ação trabalhista. Divergências entre OS e ponto precisam de explicação; correção sempre com autor, data e motivo.
- Requisitos do ponto eletrônico (Portaria MTP 671/2021) e exceção do trabalho externo (CLT, art. 62, I): **a confirmar**.
- Texto sugerido na tela: "Horas de execução do serviço. Não substitui o registro de ponto."
- Recomendação: não coletar localização do técnico na v1.

## 5. Contrato entre desenvolvedor e RRVM: pontos a negociar
Atenção à [Lei 9.609/1998][l9609]: em contrato destinado ao desenvolvimento, a regra do art. 4º favorece o **contratante** (RRVM). Para o desenvolvedor manter ou reutilizar o código, isso precisa estar escrito (redação da ressalva contratual **a confirmar** pelo advogado). Sem uso de recursos ou informações do contratante e sem relação com o contrato, o programa é do criador (art. 4º, § 2º); quem também tem emprego não deve usar equipamento nem informação do empregador.

1. **Partes e objeto:** quem contrata (pessoa física ou empresa), escopo da v1 e o que fica fora.
2. **Titularidade:** cessão à RRVM **ou** licença de uso; componentes genéricos, reutilização e situação do protótipo anterior.
3. **Código-fonte:** entrega, repositório, documentação e acesso se o desenvolvedor parar. Licenças de terceiros e uso de IA na construção.
4. **Dados:** pertencem à operação da RRVM; exportação em formato aberto, devolução e exclusão no fim.
5. **LGPD:** papéis, instruções, suboperadores (hospedagem), país dos servidores, aviso de incidente e prazo.
6. **Preço e aceite:** marcos, critério de aceite, reajuste, impostos, mudança de escopo.
7. **Suporte:** canal, horário, prazo de resposta, correção × melhoria e prazo de validade técnica da versão (arts. 7º e 8º tratam dela e do suporte). Quem paga e administra servidor, domínio e backup.
8. **Responsabilidade:** limite de valor, exclusões e o que não pode ser limitado (o art. 42 da LGPD protege o titular).
9. **Limites do sistema:** não emite nota, não é ponto, não substitui o responsável técnico. **Confidencialidade, uso da marca, rescisão, transição e foro.**

## 6. Risco → controle → prioridade
| Risco | Controle no sistema | Prioridade |
|---|---|---|
| Acesso indevido a dados | Permissão por perfil verificada na API; técnico só vê seus atendimentos | **v1** |
| PPP ou laudo nominal exposto | Classificar documento como "sensível"; acesso restrito e auditado; nada em link público | **v1** |
| OS alterada depois de assinada | Versão assinada imutável com hash; mudança gera revisão com motivo | **v1** |
| Assinatura contestada | Evidências da seção 2 gravadas junto da assinatura | **v1** |
| Falta de prova de quem mudou o quê | Auditoria só de inclusão: autor, data, antes/depois, motivo; sem senha nem conteúdo de saúde | **v1** |
| Foto com localização ou pessoas | Remover GPS/EXIF no envio; aviso para não fotografar pessoas; arquivo só com login | **v1** |
| Celular perdido com rascunho | Guardar o mínimo; apagar após sincronizar e ao sair, com aviso se houver pendência | **v1** |
| Exclusão antes do prazo | Inativar ou cancelar em vez de apagar OS, documento e nota; sem descarte automático | **v1** |
| Horas usadas como ponto | Aviso na tela e no relatório; correção com motivo; sem GPS | **v1** |
| Excesso de dados e saúde em indicadores | CPF não obrigatório; absenteísmo e acidentes só agregados; aviso nos campos livres | **v1** |
| Pedido do titular | v1: corrigir cadastro e atender manualmente em até 15 dias. Depois: exportar e anonimizar | depois |
| Vazamento e falta de transparência | Aviso de privacidade com contato do encarregado, HTTPS, backup cifrado e testado, plano de incidente | antes da produção |
| Guarda por tempo indevido | Prazo por tipo de documento e descarte aprovado | depois |
| Assinatura de maior força | Certificado ICP-Brasil para laudos ou clientes públicos, se exigido | depois |

## 7. Para o advogado da RRVM validar
1. Papel da RRVM em cada serviço de SST, bases legais, porte perante a ANPD, encarregado e prazos de incidente.
2. Cláusula de aceite da assinatura eletrônica e assinatura exigida em laudos, certificados e ART.
3. Tabela de guarda e descarte de originais em papel (com o contador); jornada dos técnicos externos e ponto.
4. Contrato da seção 5, em especial titularidade e responsabilidade.

[lgpd]: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
[anpd-inc]: https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis/comunicacao-de-incidentes-de-seguranca
[mf-inc]: https://www.mattosfilho.com.br/unico/regulamento-incidente-seguranca/
[anpd-int]: https://www.gov.br/anpd/pt-br/assuntos/assuntos-internacionais/transferencia-internacional-de-dados
[mp2200]: https://www.planalto.gov.br/ccivil_03/mpv/antigas_2001/2200-2.htm
[l14063]: https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2020/lei/l14063.htm
[cc]: https://www.planalto.gov.br/ccivil_03/leis/2002/l10406compilada.htm
[ctn]: https://www.planalto.gov.br/ccivil_03/leis/l5172compilado.htm
[clt]: https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452.htm
[nr1]: https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadora/normas-regulamentadoras-vigentes/nr-01-atualizada-2024.pdf
[l13874]: https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2019/lei/l13874.htm
[l9609]: https://www.planalto.gov.br/ccivil_03/leis/l9609.htm

## 8. Proposta comercial (v2)
> Consulta em 25/12/2026. Mesmo aviso do topo: tudo depende de validação por advogado. "Redação" é sugestão; os campos entre [colchetes] são decisão da empresa.

**Qual lei se aplica.** Entre empresas, o contrato se presume paritário e a alocação de riscos deve ser respeitada ([CC][cc], art. 421-A). Mas proposta com texto padrão pode ser tratada como contrato de adesão: cláusula ambígua ou contraditória se interpreta a favor do cliente (art. 423). O [CDC][cdc] alcança também pessoa jurídica destinatária final (art. 2º); **se vale para cada tipo de cliente, a confirmar**. Cliente público segue regras próprias, **a confirmar**.

| Cláusula do modelo | Risco | Redação sugerida | Advogado? |
|---|---|---|---|
| **Multa de 50% por cancelamento × 72 horas** | Contradição: uma frase multa todo cancelamento após a aprovação; a outra "aceita" cancelar até 72 h antes, sem dizer se há multa. Pelo art. 423, tende a valer a leitura favorável ao cliente. A multa não pode superar a obrigação principal (art. 412) e o juiz deve reduzi-la se for excessiva ou se parte foi cumprida (art. 413). O art. 603 prevê metade do que restaria em dispensa sem justa causa, mas **não valida sozinho os 50%** | "Cancelamento comunicado por escrito com 72 h ou mais de antecedência da data confirmada: sem multa, pagos apenas os custos já realizados e comprovados. Com menos de 72 h: multa de [__]% sobre o valor dos serviços **não executados**. Não se aplica a caso fortuito ou força maior. Reagendar não é cancelar." | **Sim, obrigatório** |
| **Acréscimo de 30% em fim de semana** | Conflita com o último slide, que cobra 50% e 100% por hora aos sábados e domingos. Incide sobre o total, mesmo que só um dia caia no fim de semana. Mudar o preço após o aceite exige acordo (CDC, art. 40, § 2º, se aplicável) | "Serviço em sábado, domingo ou feriado, **a pedido do contratante**: acréscimo de [30]% sobre o valor dos itens executados nesses dias, informado e aceito antes. Não se soma aos adicionais de hora da tabela." | Sim. Os adicionais pagos ao técnico são outro assunto (contador; CLT a confirmar) |
| **Hora parada, deslocamento e visita perdida** | O modelo fixa o valor do km e depois diz que o deslocamento será "negociado posteriormente". Pode duplicar a multa: indenização além da multa só se convencionada (art. 416, par. único). Cobrar quando a falha foi da RRVM é indevido | "Se a parada ou a não liberação decorrer do contratante, serão cobradas as horas paradas registradas na OS e o deslocamento, pela tabela desta proposta, com ciência do contratante. Não se cumula com a multa de cancelamento pelo mesmo fato." | Sim |
| **Garantia de 90 dias e exclusão** | Não diz o que cobre; só cita calibração de manômetros, sem tratar de válvula e inspeção. Se houver consumo, a garantia legal não pode ser afastada (CDC, arts. 24, 25 e 51, I) e a contratual a complementa, por termo escrito (art. 50). Lacre violado não deve eliminar toda responsabilidade | "Garantia de 90 dias da execução, para refazer sem custo o serviço com falha de execução. Não cobre desgaste, uso fora da especificação, intervenção de terceiros ou violação do lacre **quando relacionada à falha**. Não exclui a garantia legal nem significa que o instrumento manterá a calibração no período." | Sim |
| **"Certificado rastreável pela RBC"** | A RBC reúne laboratórios **acreditados** ([Inmetro][rbc]). Padrão calibrado em laboratório da RBC **não torna** da RBC o certificado emitido pela RRVM. Risco de informação enganosa (CDC, art. 37, § 1º), quebra da boa-fé (CC, art. 422) e uso indevido de marca (Portaria Inmetro 274/2014, lida em [reprodução não oficial][p274]: **confirmar no DOU**) | Padrão: "Certificado emitido com padrões calibrados, cuja rastreabilidade consta do certificado do padrão nº [__], disponível mediante solicitação." Só com acreditação vigente no escopo: "calibração acreditada, nº [__]". Regra de uso do símbolo: NIE-Cgcre-009, **a confirmar** | Sim, com o responsável técnico |
| **Cópia do relatório ao sindicato** | O modelo sugere envio automático pela RRVM. A NR-13 atribui o dever ao **empregador** e **mediante pedido formal** do sindicato: 10 dias após elaborar o relatório (13.4.4.11.1) ou envio regular em 30 dias, se o sindicato pedir (13.4.4.11.2) ([texto de 2022][nr13]). Enviar sem ordem expõe dados do cliente e nomes de técnicos | "O envio do relatório ao sindicato, quando formalmente solicitado, cabe ao contratante. A RRVM só o fará com autorização escrita do contratante, que indicará o destinatário." | Sim |
| **Itens fornecidos pelo contratante** | Lista vaga ("se possível", "se necessário"): dificulta cobrar hora parada. Despressurização e PMTA envolvem segurança; o empregador responde pelas medidas da NR-13 (13.1.2), mas isso **não afasta** o dever técnico da RRVM | "Até [__] dias antes, o contratante providenciará: [lista com responsável e prazo]. A equipe não iniciará ou interromperá o serviço se não houver condição segura." Trocar "Vestiário e refeição" por item opcional | Recomendado; SST valida |

O PDF da NR-13 consultado é o de 2022; a página oficial informa alteração posterior (Portaria MTP 4.219/2022): **reconferir os itens citados na versão consolidada**.

**Outros pontos do modelo**
- **Líquido penetrante** aparece como incluído (2.3) e como não incluído (4). Escolher um: a dúvida tende a favorecer o cliente.
- **Calibração de válvula em campo:** a NR-13 manda desmontar, inspecionar e testar as válvulas de segurança de caldeira (13.4.4.7); o teste em campo é para situação excepcional, justificada por PLH (13.4.4.7.1). O responsável técnico deve rever o texto que oferece campo ou oficina como opções livres.
- **Prontuário:** se faltar, cabe ao empregador reconstituí-lo, com responsabilidade do fabricante ou de PLH (13.4.1.6). Orçar à parte é possível; dizer isso antes do aceite.
- **Norma com ano fixo** (ex.: "NBR-5419-10"), preços e contatos pessoais não devem ficar no texto padrão. Não prometer "conformidade" nem aprovação: o resultado depende da inspeção.
- **Validade:** a proposta obriga quem a faz (CC, art. 427) e deixa de obrigar se a resposta não for expedida no prazo dado (art. 428, III). Sem data de validade, a RRVM fica exposta a aceite tardio. No CDC, o orçamento vale 10 dias se nada for dito (art. 40, § 1º).

**Aceite eletrônico por link.** Contrato entre ausentes se forma, em regra, com a expedição do aceite (art. 434); aceite com alteração ou fora do prazo é **nova proposta** (art. 431). Vale o que está na seção 2 sobre meio aceito pelas partes. O link prova que alguém com acesso a ele aceitou, **não** quem foi nem se tinha poderes.
- **Guardar:** número e revisão; PDF exato e SHA-256; e-mail de destino e quem enviou; datas de envio, abertura e aceite (servidor, com fuso); nome, cargo e e-mail declarados; declaração de poderes; texto do aceite e versão; IP e navegador; código de confirmação enviado ao e-mail (só a confirmação de uso, não o código); nº do pedido de compra; recusa com motivo.
- **Riscos:** link encaminhado; pessoa sem poderes; proposta trocada após o envio; negativa de autoria. Para valor alto, [definir limite], pedir também pedido de compra ou assinatura mais forte.
- **LGPD ([lei][lgpd]):** coletar só o necessário (art. 6º, III); aviso curto na página (art. 9º); sem CPF, localização, foto ou rastreador de terceiros; IP e registro com acesso restrito (art. 46); guarda conforme a seção 3. Aceitar a proposta **não é** consentir com marketing: caixa separada e desmarcada.
- **Consumidor:** o direito de desistir em 7 dias na contratação fora do estabelecimento (CDC, art. 49) pode alcançar o aceite por link: **a confirmar**.

**Controles obrigatórios no sistema**
1. Biblioteca de cláusulas editável só por perfil autorizado, com versão, autor, data, motivo e situação (rascunho, validada, inativa). Cláusula marcada "Sim" acima **não sai como padrão** antes de registrar quem validou e quando.
2. Ao enviar, congelar a revisão: textos, preços, tabela de horas, PDF e hash. Mudança na biblioteca não altera proposta já enviada. Corrigir gera nova revisão e **invalida o link anterior**.
3. Registrar toda alteração de cláusula feita numa proposta e destacar na tela o que difere do padrão.
4. Validade obrigatória; aceite bloqueado após o vencimento ou em revisão substituída. Ressalva do cliente não é aceite: volta ao comercial.
5. Link aleatório e longo, com prazo, revogável, restrito a uma proposta, sem indexação e com limite de tentativas; o aceite exige ação expressa, nunca só abrir o link.
6. Multa, prazo de cancelamento, hora parada e acréscimos em destaque no PDF e **antes** do botão de aceite; cópia final disponível ao cliente.
7. "RBC", "acreditado" e "Inmetro" bloqueados por padrão (decisão 4 do briefing); liberação só com nº da acreditação, escopo e vencimento cadastrados.
8. Multa e adicionais nunca lançados sozinhos: cálculo visível, motivo, evidência da OS e aprovação de uma pessoa; impedir multa e hora parada pelo mesmo fato.
9. Envio a sindicato só com autorização do contratante anexada e registro do destinatário.

[cdc]: https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm
[rbc]: https://www.gov.br/inmetro/pt-br/centrais-de-conteudo/sistemas/rbc
[p274]: https://www.legisweb.com.br/legislacao/?id=271516
[nr13]: https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/arquivos/normas-regulamentadoras/nr-13-atualizada-2022-retificada.pdf
