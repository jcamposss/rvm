# 07 — Testes

## Como rodar
| Comando | O que faz |
|---|---|
| `npm test` | Regras puras, API (PGlite em memória) e fila offline |
| `npm run typecheck` | Tipos dos três pacotes e dos testes |
| `npm run e2e` | Gera o build real, sobe em `localhost:4455` com banco e anexos temporários e testa pela tela |

Primeira vez: `npx playwright install chromium`. Outro navegador: `E2E_CHROMIUM=/caminho/do/chrome`. Outra porta: `E2E_PORT`. Um arquivo só: `npm run build && npx playwright test -c e2e 04`. O e2e ignora `DATABASE_URL` de propósito e não toca em `.data`.

## O que o e2e cobre (`e2e/`)
| Arquivo | Conteúdo |
|---|---|
| 01-fluxo | 149,00 → 141,55, aprovação, conflito, técnico no celular sem rede (fecha e abre o navegador), foto, assinaturas, liberação técnica, revisão com correção, envio, nota parcial e total, indicador mudando |
| 02-variantes | Contrato mensal e encerramento, serviço administrativo, cliente ausente e via assinada |
| 03-permissoes | Os 8 perfis: menu, 19 telas e 5 formulários por endereço direto; atendimento alheio |
| 04-sem-perda | Sessão expirada (escritório e campo), troca de pessoa, sair com texto recém-digitado, conflito de versão, envio recusado |
| 05-escritorio | Rateio, tarifas, cancelamentos, PDFs, 10 planilhas CSV, importador |
| 06-aparencia | 360 px escuro e 1280 px claro: nada cortado, axe WCAG 2.1 A/AA sem violação; botões ≥ 44 px no campo |
| 07-demais | Pausa, ocorrência, horas, km, despesa, não realizado, indicador manual, faixas, usuários, revisão de proposta, meta |

## Requisitos
C = cumprido, P = parcial. "Tela" = e2e; "API" e "regras" = `npm test`; "sonda" = conferido à mão na API, sem teste automático.

| RF | | Evidência |
|---|---|---|
| 101 Clientes | C | Tela 07 (nome parecido, obrigatório); API (CNPJ, exclusão, inativo) |
| 102 Catálogo e modelo | C | API (preço oculto, permissões); fluxo copia o modelo. Editar o modelo e conferir escopos antigos: só por leitura do código |
| 103 Proposta e desconto | C | Tela 01; API (rateio sem sobra, 20 simultâneas, desconto maior) |
| 104 Enviar, aprovar, recusar, revisar | C | Tela 01 e 07; API (409, vencida) |
| 105 Aprovação gera OS | C | Tela 01 (duplo clique) e 02; API (três aprovações simultâneas); regras (Z → AA) |
| 106 Editar escopo | C | Tela 04 (motivo, histórico, conflito); API |
| 107 OS geral | C | Tela 05 (PDF com e sem preço, conferido a olho); API (linha do tempo) |
| 201 Fila por status | C | Regras (12 + ordem); API (contagem = lista); Tela 02 |
| 202 Agenda | C | Tela 06; sonda (vários dias, mudança de data auditada e vista pelo técnico) |
| 203 Conflito | C | Tela 01; API; sonda (término antes do início) |
| 204 Material | C | API |
| 205 Liberação técnica | C | Tela 01; API (parcial, desfazer); sonda (sem término) |
| 301 Só os seus | C | Tela 03; API (404 em todas as rotas, sem chave de preço) |
| 302 Iniciar, pausar, terminar | C | Tela 01, 02 e 07 (horário corrigido, futuro recusado) |
| 303 Formulário | P | Tela 01; API (EXIF, tipo falso). Falta: 30 fotos, foto real perto de 10 MB, câmera do aparelho |
| 304 Horas, km, despesas | C | Tela 07; sonda (sobreposição avisa) |
| 305 Assinaturas | C | Tela 01 e 02; API (mudou, invalida) |
| 306 Sem internet | C | Tela 01 e 04; fila (`apps/web/test`). Só em Chromium simulado |
| 401 Fila do Suporte | C | Tela 01; regras |
| 402 Documentos | C | Tela 01 (acima do executado é recusado); API (versão imutável). PDF de 25 MB não testado |
| 403 Revisão e pendência | C | Tela 01; API |
| 404 Envios | C | Tela 01; API (com pendência); sonda (data futura) |
| 501 A faturar | C | Tela 01 e 05 |
| 502 Notas | C | Tela 01 (acima do saldo) e 05 (cancelar); API |
| 503 Custos | C | Tela 05 (tarifa, rateio 70/30, desvio); regras; API (incompleto) |
| 601 Painel | C | Tela 01 e 07; API (composição reproduz o valor); seed |
| 602 Lançamento manual | C | Tela 07; API |
| 603 Faixas e meta | C | Tela 07 (lacuna recusada, passado igual) |
| 701 Login e usuários | C | Tela 04 e 07; API (bloqueio, último admin, 12 h) |
| 702 Auditoria | C | API (só inclusão, sem senha nem assinatura); sonda (exportação) |
| 703 Importador | C | Tela 05; API. Só com planilhas fictícias, não com os mapas reais |
| 704 Busca e CSV | C | Tela 05 e 07; API (fórmula neutralizada); sonda (nota, técnico) |

## Defeitos corrigidos
| Gravidade | Defeito |
|---|---|
| Grave | Sessão expirada fechava a tela e apagava o formulário aberto. Agora pede a senha por cima; se entrar outra pessoa, a tela anterior fecha |
| Grave | Técnico que saía da conta até 3,5 s depois de digitar perdia o texto, sem aviso |
| Grave | Em "Despesas" a 1366 px, os botões Aprovar e Recusar ficavam cortados, sem rolagem |
| Média | Digitar no instante em que o rascunho era gravado podia restaurar o texto anterior (achado por leitura; sem teste próprio) |
| Média | Perfil sem permissão via formulários inteiros pelo endereço (ex.: comercial em "Agendar visita"). A API já recusava gravar |
| Média | A primeira revisão anterior da proposta não aparecia |
| Média | Seed: agenda do dia toda em conflito. Agora há um só, proposital, testado em várias datas |
| Baixa | Agenda no celular não mostrava conflito; data "Criada em" podia sair um dia adiante à noite; "0 arts"; seed com aprovação no futuro; sair com sessão já vencida dava erro de conexão |

## Em aberto
| Gravidade | Situação |
|---|---|
| Baixa | Relógio do celular mais de 2 min adiantado: o envio é recusado e o técnico precisa tocar em "Tentar de novo" depois |
| Baixa | PDF ou planilha aberto com a sessão vencida mostra o erro em texto cru na outra aba |
| Baixa | Tabelas largas (Planejamento em lista, A faturar) rolam para o lado dentro do quadro entre 1024 e 1280 px |

## Não testado
Celular de verdade, Safari, Firefox e iOS (RNF-12); desempenho e 4G lento (RNF-01 a 03, não medidos nesta etapa); e2e contra PostgreSQL; backup e restauração (RNF-10); leitor de tela; os mapas reais da empresa.
