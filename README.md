# Sistema RRVM

Sistema web da RRVM Assessoria Técnica. Acompanha o serviço do começo ao fim, no computador e no celular:

**proposta → OS e escopos → agenda → técnico em campo → revisão dos documentos → notas e custos → indicadores**

Cada pessoa entra com seu perfil e vê só o que precisa. O status dos escopos é calculado pelo sistema, nunca digitado. O sistema registra notas, mas **não emite** nota fiscal.

## Rodar no seu computador

Você precisa só do [Node.js](https://nodejs.org) **22.12 ou mais novo** (confira com `node -v`). Não precisa instalar banco de dados.

Abra o terminal na pasta do projeto. No Windows, use o Prompt de Comando: o PowerShell pode bloquear o `npm`.

```
npm install
npm run db:seed
npm run dev
```

Abra **http://localhost:5173**. Para parar, `Ctrl+C`. Da próxima vez, basta `npm run dev`.

O segundo comando cria dados fictícios. Rode-o **uma vez só e com o sistema parado**: com ele aberto, o banco pode estragar.

### Contas de demonstração

Senha de todas: `Demo-rrvm-2026`

| E-mail | Perfil |
|---|---|
| `admin@demo.rrvm` | Administração: vê tudo |
| `comercial@demo.rrvm` | Clientes e propostas |
| `planejamento@demo.rrvm` | Agenda, equipe e entrega ao Suporte |
| `tecnico@demo.rrvm` | Atendimentos em campo (abra no celular ou em janela estreita) |
| `suporte@demo.rrvm` | Revisão e envio de documentos |
| `controladoria@demo.rrvm` | Notas, despesas e custos |
| `qualidade@demo.rrvm` | Indicadores |
| `diretoria@demo.rrvm` | Aprovação, metas e visão geral |

### Abrir no celular, na mesma rede Wi-Fi

O endereço 5173 só aceita login no próprio computador. Para o celular, pare o `npm run dev` e rode:

```
npm run build
npm start
```

No celular, abra `http://IP-DO-COMPUTADOR:3333`. O uso sem internet só funciona no celular com HTTPS, ou seja, depois da [implantação](docs/implantacao.md).

## Comandos

| Comando | Para quê |
|---|---|
| `npm run dev` | Desenvolver: API na porta 3333 e telas na 5173, atualizando ao salvar |
| `npm run build` e `npm start` | Gerar e rodar a versão final, tudo na porta 3333 |
| `npm test` | Testes das regras, da API e da web |
| `npm run typecheck` | Conferir os tipos |
| `npm run e2e` | Testes no navegador (antes, uma vez: `npx playwright install chromium`) |
| `npm run db:seed -- --recriar` | Apagar a demonstração e começar de novo (sistema parado) |
| `npm run db:generate` | Criar uma migração depois de mudar `schema.ts` |
| `npm run criar-admin -- email "Nome"` | Criar ou recuperar um administrador |
| `npm run importar -- --ano 2026 --pasta <pasta>` | Simular a importação dos mapas do Excel |

Sem configuração, o banco fica na pasta `.data` (PGlite, um PostgreSQL embutido). Só um programa pode usá-lo por vez: pare o sistema antes de rodar `db:seed`, `criar-admin` ou `importar`.

## Pastas

| Pasta | Conteúdo |
|---|---|
| `packages/shared` | Regras de negócio, validações e a lista de rotas, usadas pela API e pelas telas |
| `apps/api` | Servidor (Fastify), banco (Drizzle, PostgreSQL), importador e PDFs |
| `apps/web` | Telas (React, Vite, Tailwind) |
| `e2e` | Testes no navegador |
| `docs` | Documentação |
| `.claude/agents` | Os 13 agentes que ajudam a continuar o projeto |

## Documentação

- [Manual do usuário](docs/manual-usuario.md): passo a passo por perfil
- [Implantação](docs/implantacao.md): colocar no ar, backup, atualização e importação
- [LGPD](docs/lgpd/README.md): rascunhos dos documentos de privacidade, para validação por advogado
- [Equipe de agentes](docs/equipe-de-agentes.md): continuar o projeto com o Claude Code
- Decisões do projeto: [briefing](docs/00-briefing.md), [requisitos](docs/02-requisitos.md), [arquitetura](docs/05-arquitetura.md), [dados](docs/06-dados.md), [segurança](docs/08-seguranca.md)

## Se algo der errado

- **Porta em uso (`EADDRINUSE`)**: outra cópia está aberta. Feche o outro terminal.
- **Seed avisa que já há dados**: use `npm run db:seed -- --recriar`. Ele só apaga banco de demonstração.
- **"E-mail ou senha incorretos" em todas as contas**: falta rodar `npm run db:seed`.
- **Muitas tentativas de senha**: espere 15 minutos.

Nunca coloque planilhas, clientes ou senhas reais no repositório. O `.gitignore` já barra `.xlsx`, `.rar` e `.env`.
