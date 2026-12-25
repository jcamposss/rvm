# Briefing do orquestrador — Sistema RRVM

Fonte de verdade da equipe. Em conflito, este arquivo vence os demais documentos.

## Contexto
RRVM Assessoria Técnica: engenharia, inspeções, calibração, manutenção, SST e treinamentos industriais.
Sistema novo, do zero, em TypeScript. Interface em português do Brasil, responsiva (computador e celular).
Existe um protótipo anterior (menu: Dashboard, Clientes, Produtos, Serviços, Propostas, Vendas, OS, Atendimentos em campo, Equipamentos, Financeiro). Serve só de referência.

## Como a empresa trabalha hoje (extraído dos 4 "Mapas de Execução 2026" em Excel, revisão 05)
Cada linha é um **escopo**, identificado pelo código **ERP**. Uma proposta gera vários escopos por sufixo:
`90001A`, `90001B`, `90001C`. Contratos recorrentes repetem por mês: `80001JAN`, `80001FEV`.
Um escopo pode ter várias **OS de papel** (ex.: `50001/50002/50003`) e uma OS pode cobrir vários escopos; várias notas por escopo (`11/12`).

| Mapa | Campos |
|---|---|
| Comercial | cliente, data de envio do escopo, tipo (CONTRATO, SPOT, CANCELADO), dias planejados, serviço, ERP, total de relatórios/certificados previstos, observação |
| Planejamento | status, material (Não aplicável, Aguardando Material, Aguardando Cliente, Entregue, Devolvido), técnico executante, data planejada, início, término, dias trabalhados, qtd. de rel./cert. executados, status do escopo, nº OS, data de liberação, observação |
| Suporte ao Cliente | rel./cert. liberados, status, responsável, início e término da revisão, dias de revisão, envio à Controladoria, envio ao cliente, observação |
| Controladoria | envio à Controladoria, emissão da nota, nº NF, envio ao Suporte, dias de trabalho, observação |

Serviços em uso: Insp. CALDEIRA, Insp., Calib.PSV, Calib.PI, Calib., Eletr., Manut., Seg. Trab., Treinamento, Acerto de NF, Adequação e Proc., Assess. Tecnica.

### Regra de status (copiada da fórmula da planilha; ordem importa)
1. cancelado → `Cancelado`
2. material = Aguardando Material → `Aguardando Suprimentos`
3. statusEscopo = Pendência → `Reagendar`
4. data de liberação preenchida → `Finalizado`
5. statusEscopo = Finalizado → `Relatório`
6. statusEscopo = Pendência (Revisar Escopo) → `Executado (Revisar Escopo)`
7. material = Devolvido → `Devolvido`
8. material = Aguardando Cliente → `Aguardando Cliente`
9. sem início → `Agendar`
10. início no futuro e sem término → `Agendado`
11. início até hoje e sem término → `Em atendimento`
12. término preenchido → `Executado`

statusEscopo: vazio se falta previsto ou executado; previsto = executado → Finalizado; executado > previsto → Pendência (Revisar Escopo); executado < previsto → Pendência.
Status do Suporte: previsto = liberado → Finalizado; senão Pendência.
O status é **calculado**, nunca digitado. "Hoje" é sempre no fuso America/Sao_Paulo.

### Problemas reais das planilhas que o sistema deve eliminar
- Mapa Comercial com 777 de 790 status em `#REF!`: os vínculos entre arquivos quebraram.
- Suporte ao Cliente busca dados do Planejamento por **posição da linha**: ordenar ou inserir linha troca os dados de cliente.
- Nomes digitados à mão: "Fulana/fulana/Fulanna"; 108 grafias diferentes de técnico.
- Datas impossíveis (2015 e 2023 num mapa de 2026), 356 linhas do Suporte em Pendência.

## Metas da Qualidade (PDF "Metas Indicadores")
Faixas A superada, B aceitável, C abaixo, D muito abaixo. O PDF tem sinais trocados e lacunas (ex.: certificados "<=401" como superada). Interpretação adotada, **editável pela Qualidade** e marcada "a confirmar":

| Indicador | Origem | Per. | A | B | C | D |
|---|---|---|---|---|---|---|
| Prazo de liberação de relatórios/certificados (dias, média) | auto | mês | ≤20 | ≤30 | ≤40 | >40 |
| Liberação de escopos Elétrica (dias) | auto | mês | ≤10 | ≤15 | ≤20 | >20 |
| Liberação de escopos Inspeção (dias) | auto | mês | ≤10 | ≤15 | ≤20 | >20 |
| Liberação de escopos Instrumentação (dias) | auto | mês | ≤10 | ≤15 | ≤20 | >20 |
| Liberação Suporte ao Cliente (dias) | auto | mês | ≤7 | ≤10 | ≤15 | >15 |
| Certificados emitidos | auto | mês | ≥401 | ≥400 | >200 | ≤200 |
| Relatórios emitidos | auto | mês | ≥151 | ≥150 | >50 | ≤50 |
| Clientes finalizados e enviados | auto | mês | ≥51 | ≥50 | >10 | ≤10 |
| Laudos finalizados | auto | mês | ≥301 | ≥300 | >100 | ≤100 |
| Vendas sobre a meta (%) | auto (meta do diretor cadastrada) | mês | >100 | ≥100 | ≥75 | <75 |
| Não conformidades | manual | mês | 0 | ≤2 | ≤3 | ≥4 |
| Absenteísmo (%) | manual | mês | ≤1 | ≤2 | ≤3 | >3 |
| Precisão de estoque (%) | manual | mês | ≥81 | ≥80 | >60 | ≤60 |
| Saving de compras (%) | manual | mês | ≥5 | ≥4 | ≥3 | <3 |
| Satisfação dos clientes (%) | manual | trim. | >95 | >85 | >60 | ≤60 |
| Avaliação de fornecedores (nota) | manual | mês | ≥9 | ≥7 | ≥6 | <6 |
| Satisfação do colaborador (nota) | manual | ano | ≥9 | ≥7 | ≥6 | <6 |
| Hotéis reprovados | manual | mês | 0 | ≤1 | ≤2 | ≥3 |
| Programa 5S (%) | manual | sem. | ≥81 | ≥80 | >40 | ≤40 |
| Treinamentos realizados | manual | ano | ≥9 | ≥8 | ≥7 | <7 |
| Acidentes e incidentes | manual | trim. | 0 | – | – | ≥1 |

Sem dados no período = "sem dados", nunca zero.

## Formulário de OS (do PDF OS-000001)
Cliente, endereço, contato, telefone, profissional, início/término, equipamento, série, marca, modelo, patrimônio, acessórios; relato do cliente; tipos de serviço (Ensaio, Calibração, Inspeção, Manutenção, Levantamento técnico, Treinamento, SST, Emergencial, Visita técnica, Outros); descrição/material; testes com quantidade; observações; avarias e reprovações; assinatura do cliente e do técnico; itens (qtd, unitário, total); anexos.
Testes: Inspeções (Externa, Interna, Teste hidrostático, Teste pneumático, Teste de estanqueidade, Videoscopia, Réplica em campo); END (LP, PM, ME, US, Teste de pontos, Réplica metalográfica, Outros); Instrumentos (Inspeção visual, Ensaio / Calibração, Manutenção, Instalação); Elétrica (Inspeção, Instalação, Manutenção, Outros); Caldeiraria (Fabricação, Manutenção, Instalação, Outros); SST (PPP, PGR [era PPRA], Ensaios, Ruído, Calor, Outros); Treinamentos (NR-5, NR-10, NR-11, NR-12, NR-13, CEP, Brigada, Outros).
Defeito visto no protótipo: item 1 × R$ 149,00 com total R$ 141,55 sem mostrar o desconto. Mostrar sempre subtotal, desconto e total.

## Escopo da 1ª versão
1. **Comercial → OS → escopo**: clientes (com contatos e equipamentos), catálogo de serviços com modelo de escopo, proposta com itens e desconto, enviar/aprovar/recusar; aprovar cria 1 OS geral e 1 escopo por item (código = nº da proposta + letra), já preenchido pelo modelo (atividades, materiais, ferramentas, EPIs, instrumentos, profissionais, duração, qtd. prevista de relatórios/certificados). Escopo editável por autorizados, inclusive após a execução, com histórico e motivo.
2. **Planejamento**: fila por status, agenda semanal/mensal, equipe, veículo, situação do material; aviso de conflito de técnico ou veículo.
3. **Técnico (celular)**: só os seus atendimentos; iniciar/terminar, checklist, testes com quantidade, fotos, observações, ocorrências, horas, km e despesas, assinaturas do cliente e do técnico; rascunho salvo no aparelho se a internet cair.
4. **Suporte ao Cliente**: fila de revisão, documentos (relatório, certificado, laudo, ART), pendências, liberação parcial/total, envio à Controladoria e ao cliente.
5. **Controladoria**: escopos a faturar, registro de nº e data da nota (várias por escopo), custos planejado × realizado. O sistema **não emite** nota fiscal.
6. **Qualidade**: painel com as metas acima, lançamento manual, histórico, faixas editáveis.
7. **Transversal**: login, perfis (admin, comercial, planejamento, tecnico, suporte, controladoria, qualidade, diretoria), usuários, auditoria, PDF da OS, importador dos 4 mapas.
Fora da v1: emissão fiscal, integração com ERP, envio automático de e-mail/WhatsApp, estoque, folha, financeiro completo.

## Tecnologia (decidida)
Monorepo npm workspaces: `packages/shared` (Zod + regras puras), `apps/api` (Fastify, Drizzle), `apps/web` (React, Vite, Tailwind, TanStack Query, React Router). PostgreSQL em produção; **PGlite** em desenvolvimento e testes, para rodar com `npm install && npm run dev` sem instalar banco. Vitest e Playwright. Sessão no servidor com cookie httpOnly; senha com scrypt do Node. Dinheiro em centavos inteiros.

## Identidade
Logo em `apps/web/public/logo-rrvm.png` (fundo transparente). Azul #386799, verde #57A020, amarelo #F4C92E. Tema claro e escuro.

## Regras da equipe
- **Nenhum dado real** dos mapas (clientes, técnicos, notas) em código, seed, teste ou documento. Seed só com empresas fictícias evidentes e senhas de demonstração.
- Não inventar lei, norma, alíquota ou preço: citar fonte com link ou marcar "a confirmar".
- Cada agente só altera as pastas da sua função. Documentos curtos e em português.
- Não declarar algo testado sem ter rodado.

## Decisões do orquestrador após a etapa 1 (valem sobre os docs 01 a 04)
1. **docs/02 é a especificação funcional.** Regras de cálculo contábil: docs/04, itens 2 e seção 2.4 (caso de teste). Controles legais v1: docs/03.
2. **OS assinada**: antes de concluir, alterar campos invalida a assinatura (RF-305.c). Ao concluir, grava-se um retrato imutável (JSON + SHA-256 + nº de revisão). Reabrir não apaga: cria nova revisão, que precisa de novas assinaturas. Editar o escopo depois não altera o retrato.
3. **Evidências da assinatura**: nome, cargo, documento opcional, quem colheu, hora do aparelho e do servidor, coletada offline ou não, IP, navegador, versão do texto de aceite. É aceite do atendimento; relatório técnico é o PDF assinado anexado.
4. **Rótulos**: "PGR" no lugar de "PPRA" (PPRA só em histórico importado); "PPP (dados de apoio)"; "PLH" em caldeiras e vasos. Nenhuma menção a RBC, Inmetro ou "acreditado".
5. **Documento**: número + revisão; versão liberada é imutável; corrigir cria versão com motivo; hash do arquivo. Marcação "sensível" restringe a admin, planejamento, suporte e auditada no acesso. ART: número, UF, tipo, profissional, datas, situação; falta de ART só avisa.
6. **Equipamento NR-13** (opcional): tipo, categoria, PMTA, ano, fluido/classe, próxima inspeção externa e interna (informadas pelo PLH; o sistema avisa, não calcula).
7. **Nota**: nº, série, tipo (serviço/produto), emissão, valor bruto (nulo só na importação), município, chave opcional, retenções e IBS/CBS opcionais só guardados; N:N com escopo por valor alocado. "Acima do saldo" bloqueia (RF-502.b), salvo ajuste do valor do escopo.
8. **Fotos**: remover EXIF/GPS no servidor também; servir só autenticado.
9. **Horas da OS não são controle de ponto**: aviso na tela. Sem geolocalização.
10. **Sem exclusão física** de OS, documento, nota ou auditoria.
11. Adiantamento de viagem fica fora da v1 (só despesas com situação e comprovante).
