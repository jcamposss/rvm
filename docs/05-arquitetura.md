# 05 — Arquitetura

## Decisões
- **Contrato primeiro.** `packages/shared/src/contrato.ts` lista todas as rotas: método, caminho, permissão, entrada (Zod), saída (tipo) e uma `nota` com as regras. Backend e frontend dependem só dele. Mudou a rota, muda ali primeiro.
- **Regras puras em `shared`**, com testes: status, dinheiro, custos, indicadores, estados, permissões, conflitos, pendências para concluir. API e tela chamam a mesma função; ninguém reescreve a regra.
- **`shared` não tem build**: exporta `src/index.ts`. O tsx, o Vite e o esbuild leem direto.
- **Um banco, dois motores**: PGlite em `.data/pglite` sem `DATABASE_URL`; PostgreSQL com ela. O SQL precisa rodar nos dois. Em produção `DATABASE_URL` e `APP_URL` são obrigatórias.
- **Migrações** em `apps/api/drizzle`, aplicadas ao subir. Gerar com `npm run db:generate`.
- **Um processo em produção**: `npm start` serve a API e `apps/web/dist`. Anexos ficam em `DATA_DIR/anexos`, fora do banco: o backup cobre os dois.
- **Status é sempre calculado**, nunca coluna editável. Se for preciso guardar cópia para filtrar 10.000 escopos, só o servidor grava, e "Agendado/Em atendimento/Atrasado" dependem de hoje.

## Pastas
```
packages/shared/src  enums · datas · dinheiro · custos · status · codigos · cadastro · estados
                     permissoes · agenda · csv · indicadores · campo
                     entradas (Zod) · respostas (tipos) · contrato (rotas)
apps/api/src         server · app · config
  http/              registrar (sessão → permissão → validação → manipulador) · erros
  rotas/             um arquivo por área, reunidos em index.ts
  db/                cliente · schema · seed          (engenheiro de dados)
  importador/        leitura dos mapas · cli          (engenheiro de dados)
apps/web/src         api.ts (cliente tipado) · main.tsx · telas
```

## Comandos
`npm run dev` (API 3333, web 5173) · `build` · `start` · `test` · `typecheck` · `db:generate` · `db:seed` · `npm run importar -- --ano 2026 --pasta <pasta> [--confirmar]`

## Contrato: regras gerais
- **Sucesso é sempre 200 com JSON**, inclusive em criação. Download (`formato` csv, pdf, arquivo): abrir por link com `montarUrl()`. CSV usa os mesmos filtros da lista, sem paginação, até 50.000 linhas, com `paraCsv()`.
- **Erro**: `{ erro: { codigo, mensagem, campos?, confirmacoes?, atual?, requisicaoId } }`. Código → HTTP em `STATUS_ERRO`. `mensagem` já serve para a tela.
- **Paginação**: `pagina` (de 1), `porPagina` (padrão 25, máx. 100) → `{ itens, total, pagina, porPagina }`. Ordem por `ordenar` e `direcao`, com desempate por id.
- **Filtros**: lista em uma chave só, com vírgula (`status=agendar,agendado`). `de`/`ate` são inclusivos. `q` ignora acento e maiúsculas.
- **PUT** substitui tudo (opcional ausente vira null). **PATCH** muda só o que veio. Corpo com campo desconhecido → 400.
- **Versão otimista**: quem altera envia a `versao` que leu. Diferente → 409 `versao_desatualizada` com `atual` no formato da resposta de leitura (em `campo.*`, `CampoAtendimento`; em apontamento, `Apontamento`). Cada gravação soma 1.
- **Confirmação**: 409 `confirmacao_necessaria` traz todas as `confirmacoes` de uma vez. Reenviar o mesmo corpo com `confirmacoes: [codigos]` e, se `exigeMotivo`, `motivoConfirmacao`. Fica na auditoria.
- **Transição inválida** → 409 `transicao_invalida`; **condição de negócio** → 422 `regra_violada`.
- **Campo ausente × null**: com `?` nos tipos, ausente = o perfil não pode ver; `null` = não informado. Zero é valor.
- **Unidades no nome**: `Centavos`, `Bp` (100 = 1%), `Milesimos`, `Metros`. Data `AAAA-MM-DD` em São Paulo; instante ISO UTC.
- **Upload**: multipart com a parte `dados` (JSON do corpo) **antes** do arquivo. `lerMultipart` confere tipo declarado e tamanho; o backend ainda confere os bytes iniciais e regrava imagens sem EXIF.
- **Sessão**: cookie `rrvm_sessao` httpOnly, SameSite=Strict, Secure em produção, 12 h sem uso. `Origin` diferente de `APP_URL` é recusado.
- **Permissão**: a rota pede `recurso:acao`. O manipulador recebe `alcance`: `tudo`, `parcial` (omitir valores) ou `proprios` (filtrar; de outro → 404). Só rotas com `proprios: true` aceitam o técnico.
- **Preços**: nenhuma resposta `campo.*` pode ter chave que case com `CHAVES_PROIBIDAS_CAMPO`; a API testa isso de forma recursiva.

## Envio do técnico (offline)
1. O aparelho gera os ids (itens, fotos) e um `clientRequestId` por envio. A API guarda (usuário, clientRequestId) → resposta por 30 dias, **só de sucesso**, na mesma transação; repetido devolve a mesma resposta. O mesmo id em outra rota → 422.
2. A fila envia **em série**: iniciar → fotos → registro → apontamentos → assinaturas → concluir, trocando a `versao` pela última recebida.
3. Iniciar, pausar, retomar, salvar registro, concluir e mudanças do Planejamento somam `versao`. Foto, ocorrência, apontamento, assinatura e dispensa não somam.
4. Em `versao_desatualizada`, a tela mostra as duas versões; a escolhida vai de novo com a versão atual.
5. A assinatura guarda o SHA-256 do registro e das fotos. Conteúdo mudou → `valida: false`. Horas, km e despesas não entram: são internos.
6. Ao concluir, a API grava o retrato (`ConteudoRetrato`) como **texto** e calcula o SHA-256 dele. `jsonb` reordena chaves e quebraria a conferência.

## Como adicionar uma rota
1. Entrada em `entradas.ts`, resposta em `respostas.ts`, linha em `contrato.ts`. Rode `npm run typecheck`.
2. API: `'area.acao': async ({ params, corpo, usuario, alcance, db }) => ...` no objeto da área em `rotas/`. Sem manipulador, a rota responde 501.
3. Web: `api('area.acao', { params, query, corpo })`; tudo é tipado.

Exemplo de erro: `throw new ErroApi('regra_violada', 'Informe a validade.', { campos: [{ caminho: 'validade', mensagem: 'Obrigatória' }] })`.

## Tabelas esperadas
snake_case, plural, `id uuid`, `criado_em`, `atualizado_em` e `versao int` nas editáveis. Dinheiro em `bigint` (modo number). Datas em `date`, instantes em `timestamptz`.

| Área | Tabelas |
|---|---|
| Acesso | `usuarios`, `usuario_perfis`, `sessoes`, `tentativas_login`, `configuracoes`, `textos_aceite`, `auditoria`, `notificacoes`, `requisicoes_idempotentes` |
| Cadastro | `clientes`, `cliente_enderecos`, `cliente_contatos`, `equipamentos`, `servicos`, `profissionais`, `veiculos` |
| Comercial | `propostas`, `proposta_itens`, `proposta_revisoes`, `ordens_servico`, `escopos`, `escopo_os_papel`, `escopo_historico` |
| Campo | `atendimentos`, `atendimento_escopos` (executado por tipo, `parte_bp`), `atendimento_equipe`, `atendimento_checklist`, `atendimento_pausas`, `registros_campo` (jsonb), `ocorrencias`, `apontamentos`, `apontamento_horas`, `deslocamentos`, `despesas`, `assinaturas`, `retratos` |
| Suporte | `documentos`, `documento_revisoes`, `documento_pendencias`, `arts`, `anexos` |
| Controladoria | `notas`, `nota_escopos`, `nota_retencoes`, `tarifas_custo`, `lancamentos_custo` |
| Qualidade | `indicador_faixas`, `indicador_lancamentos`, `metas_vendas` |
| Importação | `importacoes`, `importacao_linhas`, `importacao_unificacoes` |

- Únicos: `escopos(codigo, ano)`; `propostas(numero)`; `ordens_servico(proposta_id)`; `notas(emitente_cnpj, tipo, serie, numero)`; `clientes(cpf_cnpj)`; `indicador_lancamentos(codigo, periodo)`.
- `auditoria`, `retratos` e revisões liberadas: só inclusão, garantida por gatilho no banco.
- Modelo do escopo (atividades, materiais...) em `jsonb`, no formato `ModeloEscopo`. Previsto em 4 colunas anuláveis.
- Numeração: linha de `configuracoes` travada na transação (`for update`).
- `profissionais` é separado de `usuarios`: técnico importado não precisa de login. `usuarios.profissional_id` liga os dois.
- Primeiro administrador: criado ao subir se não houver usuário e existirem `ADMIN_EMAIL` e `ADMIN_SENHA_INICIAL`. O seed de demonstração recusa rodar com `NODE_ENV=production`.
