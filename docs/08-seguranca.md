# 08 — Segurança e desempenho

Revisão de 23/12/2026, em instância local (PGlite, PostgreSQL 16 e versão de produção com `NODE_ENV=production`), feita por quem não escreveu o código. Não houve teste externo de invasão, e o Docker não foi executado: só lido.
Regressão: `apps/api/test/seguranca.test.ts`.

## Achados corrigidos
Nenhum crítico: ninguém sem login leu dados e nenhum técnico alcançou atendimento alheio.

| Grav. | Achado e prova | Correção |
|---|---|---|
| **Alta** | **Dado de saúde aberto a todos os perfis.** O motivo da pendência de documento sensível (PPP, laudo nominal) aparecia para Comercial, Qualidade, Diretoria e técnico auxiliar em `documentos.*`, `os.obter` e `campo.obter`. Pela linha do tempo da OS, também para a Controladoria. | Quem não vê o documento recebe "Restrito". Leem o motivo: Admin, Planejamento, Suporte e o técnico responsável, que precisa corrigir. O mesmo filtro vale na linha do tempo e na auditoria, inclusive para registros anteriores à marcação |
| **Média** | **Valores vazando pelo motivo.** Quem altera valor, cancela nota ou encerra faturamento costuma citar o valor. A Qualidade lia o texto na auditoria e no CSV; Suporte e Planejamento, na linha do tempo e no histórico do escopo. | O motivo segue a permissão do assunto (`motivoCitaValor`, `veMotivo`) |
| **Média** | **Nomes no log.** Falha do importador escrevia no console os parâmetros SQL (clientes, técnicos). O comando de importação e a subida do servidor tinham o mesmo risco. | `semDados()` em todos: só causa, código e linhas do programa |
| Baixa | **Descobrir contas pelo tempo.** Conta importada, sem senha: 3 ms; as demais: cerca de 180 ms. A primeira tentativa com e-mail inexistente levava o dobro. | Conferência falsa de mesmo custo |
| Baixa | **Sessão sem fim.** Com uso diário, um cookie copiado valia para sempre. | Limite de 30 dias desde a entrada, além das 12 h sem uso |
| Baixa | **Erro 500 com entrada estranha** (caractere nulo, ano 0). | 400, e datas só de 1900 a 2199 |
| Baixa | **Planilha hostil** de 110 KB prendia o servidor por 8,5 s (só Admin envia). | Limite de marcas por arquivo |
| Baixa | **Fórmula em CSV** com `＝` (largura cheia) passava; `-5,00%` virava texto. | Neutralização ampliada |
| Baixa | `APP_URL` com `http://` subia, e ninguém entraria (cookie `Secure`). O contêiner tinha privilégios sem uso. | Recusa ao subir; `cap_drop` e `no-new-privileges`; mais itens no `.dockerignore` |

## Conferido em execução, sem falha
- **Autorização:** matriz de perfis das 155 rotas; atendimento alheio igual a inexistente (404); auxiliar com 403 em todas as ações do responsável; PDF com preços 403 para quem não vê preço; 409 `atual` usa a mesma leitura filtrada.
- **Sessão:** cookie `HttpOnly`, `Secure`, `SameSite=Strict`; valor plantado não vira sessão; `Origin` estranho, `null` ou parecido → 403; 6ª tentativa → 429, mesmo com `X-Forwarded-For` forjado.
- **Injeção:** ordenação por lista fechada, filtros parametrizados, `%` e `_` escapados. O React não usa HTML cru.
- **Arquivos:** SVG, HTML disfarçado e imagem de 400 MP → 415. Imagem é regravada (sem EXIF nem conteúdo extra). Saída com tipo real, `nosniff`, CSP `default-src 'none'` e nome codificado. 16 imagens de 59 MP ao mesmo tempo: pico de cerca de 1,1 GB de memória.
- **PDF** com palavra de 7.900 letras, emoji e 1.900 linhas: gera e pagina; letra fora do alfabeto latino vira "?".
- **Idempotência:** o mesmo envio com outro usuário não devolve a resposta alheia.
- **Segredos:** nenhum no repositório nem no histórico.
- **Dados reais:** comparados nomes de clientes, pessoas, observações e códigos dos 4 mapas com todos os arquivos e o histórico. Nenhum nome de cliente. Ver o item 1 abaixo.
- **Dependências:** `npm audit --omit=dev`: 0. Com desenvolvimento: 4 moderadas, todas do esbuild antigo dentro do `drizzle-kit`, que não vai para produção.

## O que sobrou
1. `docs/00-briefing.md` cita dois primeiros nomes com variações de grafia e cinco códigos ERP que existem nos mapas; `docs/02` cita um código. Risco baixo. Trocar por exemplos fictícios; o histórico do git continuará com eles, salvo se for refeito antes de publicar.
2. **Travar a conta de alguém:** 5 senhas erradas bloqueiam aquele e-mail por 15 min. É o preço do limite.
3. **Sem segundo fator** nem aviso de acesso novo. Recomendado ao menos para Admin e Diretoria.
4. **PDF enviado não passa por antivírus.** O navegador o abre isolado; baixado, vale o cuidado de sempre.
5. **Reenvio de técnico retirado da equipe:** repetir um envio já aceito devolve a resposta guardada daquele momento, que ele já tinha recebido. Aceito, para o aparelho não ficar com fila presa.
6. **Anexos no disco sem cifra própria:** depende do disco do servidor.

**Escopo importado sem valor aceita nota sem conferir saldo:** decisão mantida. Sem valor não há saldo a comparar, e bloquear impediria registrar nota real. A tela mostra "Valor não informado" em vermelho e avisa que o saldo não é calculado, e o valor informado depois não pode ficar abaixo do já faturado.

## Desempenho
`apps/api/test/carga.ts`: 10.000 escopos, PostgreSQL 16, 2 núcleos. Em ms; "20 juntos" é o p95 de 20 pedidos simultâneos. A coluna "1 pedido" foi medida com o cache invalidado antes de cada pedido.

| Consulta | 1 pedido antes → depois | 20 juntos antes → depois | 20 juntos com gravação a cada 50 ms |
|---|---|---|---|
| Painel inicial | 216 → 110 | 2.181 → 221 | 244 |
| Painel de indicadores | 92 → 44 | 1.170 → 51 | 49 |
| Histórico, 12 meses | 359 → 72 | 5.673 → 89 | 78 |
| Custos por desvio | 747 → 251 | 12.689 → 298 | 259 |

- **Consulta:** indicadores e custos buscam só as colunas da conta e só as datas do indicador pedido.
- **Cache** (`nucleo/cache.ts`): vale enquanto a fotografia do PostgreSQL (`pg_current_snapshot`) não muda. Qualquer gravação confirmada o invalida, inclusive a do importador em outro processo; por isso não foi preciso cache por mês fechado com lista de invalidações. Pedidos iguais simultâneos viram um só. Nenhum índice novo.
- As demais listas ficam entre 26 e 520 ms com 20 juntos.

## Lista para produção
- [ ] HTTPS no proxy, com `APP_URL=https://...`, repassando `X-Forwarded-For`. Sem isso todos têm o mesmo IP e 100 erros de senha em 15 min bloqueiam a empresa toda.
- [ ] Porta 3333 e banco sem acesso pela internet (o `docker-compose.yml` já publica só em 127.0.0.1).
- [ ] `POSTGRES_PASSWORD` longa e única; `.env` legível só pelo administrador do servidor.
- [ ] Primeiro acesso do Admin, troca da senha e retirada de `ADMIN_SENHA_INICIAL` do `.env`.
- [ ] Nunca rodar o seed de demonstração no banco real.
- [ ] Backup diário e cifrado do banco **e** de `/dados`, fora do servidor, com restauração testada.
- [ ] Disco cifrado e pelo menos 2 GB de memória para a aplicação.
- [ ] Construir a imagem e subir o `docker compose` uma vez em homologação: isso não foi testado.
- [ ] Rever perfis: quem precisa mesmo de Admin, Suporte e Planejamento, que veem documento sensível.
- [ ] `npm audit --omit=dev` e atualização das imagens base todo mês.
- [ ] Prazo de guarda, encarregado e plano de incidente (docs/03).
