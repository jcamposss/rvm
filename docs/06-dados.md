# 06 — Dados

Esquema em `apps/api/src/db/schema.ts` (54 tabelas e 1 visão). Um SQL só, testado em PGlite e PostgreSQL 16.

## Migrações
`apps/api/drizzle`, aplicadas ao subir. `0000` e `0002` são escritas à mão (função de busca; gatilhos e visão); as demais saem de `npm run db:generate`. Migração publicada não se edita: crie outra.
Se mudar coluna usada pela visão `escopos_calculados`, a migração precisa apagar e recriar a visão.

## O que o banco garante
- **Só inclusão** (gatilho): `auditoria`, `retratos`, `proposta_revisoes`, `escopo_historico`, `indicador_correcoes`, `textos_aceite`.
- **Sem exclusão**: OS, escopos, atendimentos, documentos e notas. Versão de documento liberada não muda. Assinatura só pode ser marcada como substituída.
- Retrato: o SHA-256 tem de bater com o texto. Escopo do atendimento tem de ser da mesma OS.
- Um responsável por atendimento, uma pausa aberta, uma pendência aberta por documento, uma assinatura atual por papel e revisão.
- Totais da proposta e do item fecham; datas coerentes com o estado; valor nulo só em nota importada.
- Limite: a API aplica as migrações, então o usuário dela é dono das tabelas e poderia remover os gatilhos. Proteja a credencial do banco.

## Visão `escopos_calculados`
Previsto, executado, liberado, datas, atraso, os três status, faturamento e envio ao cliente, para filtrar e paginar no banco. É um espelho das regras de `packages/shared`; `seed.test.ts` compara as duas em todos os escopos. Mudou a regra lá, crie migração com a visão nova. Para fixar "hoje" em teste: `set rrvm.hoje = '2026-07-15'`.

## Dados iniciais (também em produção)
Na primeira subida: configuração, texto de aceite, 12 serviços com modelo de escopo e 21 indicadores com faixas "a confirmar". Os modelos são ponto de partida: a equipe técnica precisa revisar. "Exige ART" vem desligado em todos.
Administrador: `npm run criar-admin -- email "Nome"` (senha pela entrada ou `ADMIN_SENHA_INICIAL`); em produção, `node apps/api/dist/criar-admin.js`. Serve também para recuperar acesso. Na subida, `ADMIN_EMAIL` + `ADMIN_SENHA_INICIAL` criam o primeiro, se não houver usuário.

## Demonstração
`npm run db:seed` (banco vazio) ou `npm run db:seed -- --recriar` (só apaga banco de demonstração). Usuários `<perfil>@demo.rrvm`, senha `Demo-rrvm-2026`. Recusa `NODE_ENV=production`. Datas relativas a hoje; tudo inventado, com CNPJ alfanumérico `DEMO…`.

## Importador dos mapas
Tela Importação ou `npm run importar -- --ano 2026 --pasta <pasta> [--detalhes] [--confirmar --unificar todas|nenhuma]`.
- Liga só pelo código ERP. No Planejamento o ERP está sob o título "Tipo". Código repetido no mapa: nada dele é gravado.
- Repetir não duplica. O escopo muda se a planilha mudou **e** ninguém mexeu nele no sistema; se mexeu, vai para "revisar". Dá para enviar um mapa só.
- Resumo conta **escopos** (mais as linhas sem código, em ignorados); a lista de linhas mostra cada linha dos mapas.
- Grafias iguais sem acento e maiúsculas são o mesmo nome; parecidas viram sugestão e uma pessoa decide. A decisão fica guardada.
- Datas inválidas, futuras (quando são de fato ocorrido) ou fora de 2025–2027 ficam vazias, com aviso.
- Nota sem data válida não é criada: o número fica na observação do escopo. Nota entra sem valor ("valor não informado").
- Executado sem início nem término: não há atendimento onde guardar, vai para a observação. O previsto do mapa é um número só: entra como certificado em Instrumentação e relatório nos demais.
- Responsável do Suporte vira usuário **inativo**, sem senha, com e-mail `@importado.invalid`. Técnico em branco: "Não informado (importação)".
- Depois da importação, o próximo nº de proposta passa a ser maior que o maior número dos mapas.
- Limites: 25 MB, 120 MB depois de aberto, 20.000 linhas.

## Backup
Banco e `DATA_DIR/anexos` juntos: a linha em `anexos` aponta para o arquivo.
