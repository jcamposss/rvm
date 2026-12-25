# Pesquisa — Sistema RRVM

Consulta em 23/12/2026, limite de 14 buscas/páginas (todas usadas). Só o que muda decisão do produto.

**Como ler**
- **[Fato]**: li o conteúdo da página ligada (por extração automática; conferir a redação original antes de citar em contrato ou laudo).
- **[Título]**: vi só o título do resultado de busca, não a página.
- **[A confirmar]**: conhecimento do pesquisador, sem fonte aberta nesta rodada. Não usar como regra fixa no código.
- **[Opinião]**: recomendação nossa.

## 1. Sistemas de serviço em campo
- **[Fato]** O Produttivo transforma proposta aprovada em OS, tem checklist com foto, localização e assinatura, gera relatório com a marca da empresa e oferece planos recorrentes e portal do cliente ([funcionalidades](https://www.produttivo.com.br/funcionalidades/index.md)).
- **[Fato]** Essa página não menciona modo offline, numeração de OS nem QR code de equipamento.
- **[A confirmar]** Auvo e Field Control: nenhuma página oficial foi aberta. Não afirmar o que eles fazem, sobretudo em material de marketing.

**[Opinião] Adotar na v1:** proposta aprovada → OS sem redigitar; checklist vindo do modelo do serviço; fotos ligadas ao item; assinatura do cliente com nome e data/hora; PDF com a marca RRVM; rascunho no aparelho com aviso "salvo no aparelho" / "enviado".
**[Opinião] Deixar para depois:** portal do cliente, geolocalização (exige avaliação de privacidade), QR code, comando de voz.

## 2. Normas citadas no formulário

### PPRA → PGR (NR-1)
- **[Título]** A Fundacentro noticiou em 2020 que o PGR substitui o PPRA ([notícia](https://www.gov.br/fundacentro/pt-br/comunicacao/noticias/noticias/2020/6/programa-de-gerenciamento-de-riscos-substitui-ppra)). O MTE mantém [perguntas e respostas](https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/pgr/faq-perguntas-e-respostas-gro-e-pgr-da-nr-01.pdf) e um [manual do GRO/PGR de 2026](https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/manuais-e-publicacoes/2026/manual_gro_pgr_da_nr_1.pdf).
- **[A confirmar]** Vigência da troca: 03/01/2022. Partes do PGR: inventário de riscos e plano de ação.
- **Muda no sistema:** a opção de SST passa a ser **PGR**. "PPRA" fica só como rótulo "PPRA (histórico)" para dados importados, sem poder ser escolhido em OS nova.

### PPP eletrônico
- **[Título]** O PPP em meio eletrônico tem [disponibilização pelo eSocial](https://www.gov.br/esocial/pt-br/noticias/disponibilizacao-do-perfil-profissiografico-previdenciario-ppp-eletronico) e [consulta no Meu INSS](https://www.gov.br/inss/pt-br/noticias/perfil-profissiografico-previdenciario-ppp-ja-esta-disponivel-no-meu-inss).
- **[A confirmar]** Obrigatório para períodos desde 01/01/2023, alimentado pelo evento S-2240; períodos anteriores seguem em papel.
- **Muda no sistema:** rótulo **"PPP (apoio / dados para eSocial)"**. O sistema não emite PPP nem envia eSocial, e não guarda dado de saúde de trabalhador na v1.

### NR-13
Fonte de todos os fatos abaixo: [texto da NR-13 no gov.br](https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/participacao-social/conselhos-e-orgaos-colegiados/comissao-tripartite-partitaria-permanente/normas-regulamentadora/normas-regulamentadoras-vigentes/nr-13-atualizada-2023-b.pdf), cuja última alteração listada é a Portaria MTP 4.219/2022. **[A confirmar]** se houve alteração posterior.

- **[Fato]** O termo atual é **PLH, Profissional Legalmente Habilitado** (13.3.2), e não "PH".
- **[Fato]** Relatório de inspeção: até 60 dias, ou 90 em parada geral de manutenção (13.3.8). A meta interna da RRVM (≤20 dias) é mais rígida; são dois controles diferentes. **[A confirmar]** o marco inicial da contagem.
- **[Fato]** O relatório traz parecer conclusivo, data prevista da próxima inspeção, assinatura do PLH com nome legível e nº do registro profissional, e assinatura dos técnicos (caldeiras 13.4.4.12; vasos 13.5.4.11; tubulações 13.6.2.5; tanques 13.7.3.4).
- **[Fato]** Registro de Segurança pode ser livro, pasta ou sistema informatizado (13.4.1.8, 13.5.1.7, 13.7.1.3) e recebe as inspeções inicial, periódica e extraordinária.
- **[Fato]** Guarda eletrônica (13.3.9): sistema informatizado com segurança da informação, ou mídia eletrônica com assinatura validada por Autoridade Certificadora, garantindo autenticidade, integridade, disponibilidade, rastreabilidade e irretratabilidade.
- **[Fato]** Prazo da próxima inspeção depende do tipo, da categoria e de o cliente ter SPIE (13.4.4.4, 13.4.4.5, 13.5.4.5). Válvulas de segurança têm de ser desmontadas, inspecionadas e testadas em prazo não superior ao da inspeção do equipamento (13.4.4.7, 13.5.4.9).
- **Muda no sistema:**
  - equipamento NR-13: tipo (caldeira, vaso, tubulação, tanque), categoria, PMTA, ano, código de construção, fluido/classe, SPIE sim/não;
  - inspeção: natureza (inicial, periódica, extraordinária), exame externo/interno, parecer, próxima inspeção externa e interna;
  - a data da próxima inspeção é **informada pelo PLH**; o sistema avisa, não calcula prazo legal;
  - v1 **não substitui** o Registro de Segurança do cliente. A assinatura desenhada na tela vale como aceite do atendimento, não como assinatura do PLH no relatório; anexar o PDF final assinado.

### NR-5, NR-10, NR-11, NR-12
- **[A confirmar]** Não foram verificadas. NR-5 = CIPA, NR-10 = eletricidade, NR-11 = movimentação de materiais, NR-12 = máquinas. Rótulos do formulário podem ficar.
- **Muda no sistema:** carga horária, validade e reciclagem são campos **editáveis no catálogo**, sem valor legal embutido.

## 3. Calibração: ISO/IEC 17025 e RBC
Não há evidência de que a RRVM seja acreditada. **Perguntar à empresa.**

- **[Fato]** O Inmetro remete as regras do símbolo de acreditação à NIE-Cgcre-009 ([página](https://www.gov.br/inmetro/pt-br/acesso-a-informacao/perguntas-frequentes/acreditacao/como-obter-informacoes-sobre-a-aplicacao-do-simbolo-de-acreditacao)). Acreditação pode ser consultada no [sistema RBC](https://www.gov.br/inmetro/pt-br/centrais-de-conteudo/sistemas/rbc) **[Título]**.
- **[A confirmar]** Exigências da ISO/IEC 17025:2017, item 7.8 (norma paga, não consultada; conferir no exemplar da empresa):
  - identificação única, datas de recebimento, calibração e emissão, método, item, resultados com incerteza, condições ambientais, rastreabilidade metrológica e quem autorizou;
  - correção de certificado já emitido é nova emissão ou emenda, com referência ao original e mudança identificada;
  - certificado não recomenda intervalo de calibração, salvo acordo com o cliente.
- **Muda no sistema:**
  - documento = número + revisão; versão liberada é **imutável**; corrigir cria a revisão seguinte, com motivo obrigatório e ligação à anterior, que passa a "Substituído" e continua consultável;
  - guardar autor, revisor, quem liberou, datas e hash do arquivo;
  - "próxima calibração" é opcional e marcada "solicitada pelo cliente";
  - PDF e telas **sem** logo RBC/Inmetro nem a palavra "acreditado". Indicador conta o certificado uma vez, não por revisão.

## 4. ART (Confea/CREA)
Fonte: [Resolução Confea 1.137/2023](https://www.normasbrasil.com.br/norma/resolucao-1137-2023_445168.html) (cópia não oficial).

- **[Fato]** Tipos: obra/serviço, múltipla, cargo/função (art. 9). Registro: inicial ou substituição, vinculada à inicial (art. 10). Participação: individual, coautoria, corresponsabilidade, equipe (art. 11).
- **[Fato]** O registro vem antes do início da atividade (art. 27); a múltipla vai até o último dia útil do mês seguinte (art. 37). Só vale após cadastro e pagamento (art. 4).
- **[Fato]** Há baixa (arts. 13–19), cancelamento (arts. 20–23) e nulidade (arts. 24–26).
- **[Fato]** O Confea aprovou em 11/12/2025 uma atualização da 1.137, com revisão de modelos do Anexo I ([notícia](https://www.confea.org.br/confea-atualiza-regras-de-art-e-acervo-tecnico-e-moderniza-o-sistema)). **[Título]** Parece ser a [Resolução 1.160/2025](https://www.normasbrasil.com.br/norma/resolucao-1160-2025_487982.html). **[A confirmar]** número e efeito nos campos.
- **Muda no sistema:** guardar nº, UF do CREA, tipo, forma, participação, profissional e registro, contratante, local, atividade, quantidade/unidade, valor, datas de registro, pagamento, início, término previsto e baixa, situação, ART vinculada e PDF. Lista além do que a página detalha: **[Opinião]**.
- **[Opinião]** Escopo que exige ART e ainda não a tem: **aviso** ao iniciar, não bloqueio. Quem define se exige é o responsável técnico, no modelo do serviço.

## 5. NFS-e padrão nacional
- **[Fato]** Para optantes do Simples Nacional, a emissão pelo Emissor Nacional foi adiada de 01/09/2026 para **01/11/2026**, pela Resolução CGSN 191/2026 ([gov.br/nfse](https://www.gov.br/nfse/pt-br/noticias/comite-gestor-do-simples-nacional-prorroga-a-obrigatoriedade-de-emissao-de-notas-fiscais-de-servico-pelo-emissor-nacional-da-nfs-e)). Essa data já passou. **[A confirmar]** se houve novo adiamento.
- **[A confirmar]** Regime tributário e município da RRVM, e a regra para não optantes: assunto do contador.
- **Muda no sistema:** nota com número (texto), série, data de emissão, valor em centavos, município, chave de acesso (texto opcional, sem validar tamanho), link/PDF, situação (emitida, cancelada, substituída) e nota substituída. Várias notas por escopo. O sistema não emite.

## Decisão recomendada para a v1

| # | Tema | Decisão |
|---|---|---|
| 1 | SST | "PGR" no lugar de "PPRA"; PPRA só em histórico importado |
| 2 | PPP | "PPP (apoio / dados para eSocial)"; sem emissão, sem dado de saúde |
| 3 | NR-13 | Usar "PLH"; campos do equipamento e da inspeção da seção 2 |
| 4 | Prazos | Próxima inspeção informada pelo PLH; alerta separado de 60/90 dias (editável) para o relatório |
| 5 | Assinatura | Tela = aceite do atendimento; relatório técnico = PDF final assinado e anexado |
| 6 | Documentos | Liberado é imutável; correção gera revisão com motivo e vínculo |
| 7 | Acreditação | Sem logo ou menção RBC/Inmetro até a RRVM comprovar |
| 8 | ART | Cadastro próprio com vínculo e baixa; falta gera aviso, não bloqueio |
| 9 | Nota | Várias por escopo, chave opcional, cancelada/substituída; sem emissão |
| 10 | Campo | Proposta → OS sem redigitar, fotos por item, rascunho local com estado visível |
