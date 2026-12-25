# Equipe de agentes

Os 13 arquivos de `.claude/agents` são **subagentes do Claude Code**. Cada um tem uma especialidade e sabe quais arquivos pode mudar. Eles ajudam a **construir** o sistema; não rodam dentro dele.

## Começar

1. Instale o Claude Code e entre na sua conta: [guia oficial](https://code.claude.com/docs/en/quickstart).
2. No terminal, entre na pasta do projeto e digite `claude`.
3. Faça o pedido em português.

Não há nada a cadastrar: o Claude Code lê os agentes da pasta do projeto. Se você criar ou editar um deles, a mudança vale em segundos.

## Quem faz o quê

| Agente | Use para | Pode mudar |
|---|---|---|
| `orquestrador` | Planejar uma etapa, dividir tarefas, decidir conflitos | `docs/00-briefing.md` |
| `pesquisador` | Buscar normas, mercado e soluções, com fonte | `docs/01-pesquisa.md` |
| `analista-requisitos` | Transformar a ideia em requisitos testáveis | `docs/02-requisitos.md` |
| `advogado` | Riscos de LGPD, assinatura, contrato | `docs/03-juridico.md` |
| `contador` | Notas, custos e retenções | `docs/04-contabil.md` |
| `engenheiro-software` | Arquitetura, contrato das rotas e regras puras | `packages/shared`, raiz, `docs/05-arquitetura.md` |
| `engenheiro-dados` | Banco, migrações, seed e importador | `apps/api/src/db`, `apps/api/src/importador`, `docs/06-dados.md` |
| `backend` | API, permissões e PDFs | `apps/api`, menos as duas pastas acima |
| `frontend` | Telas | `apps/web` |
| `testador` | Testar como cada perfil e tentar quebrar | `e2e`, `docs/07-testes.md` |
| `qualidade-seguranca` | Revisar segurança e código | `docs/08-seguranca.md` |
| `documentador` | README, manual e implantação | README e guias |
| `marketing` | Comunicação do sistema | `docs/09-marketing.md` |

O advogado e o contador apontam dúvidas e riscos. **Não substituem** profissional com OAB ou CRC.

## Três formas de chamar

| Forma | Exemplo |
|---|---|
| Pelo nome, no pedido | `Use o subagente backend para corrigir o filtro de notas` |
| Com `@`, para garantir qual será usado | `@agent-backend corrija o filtro de notas` |
| Sessão inteira com um agente | `claude --agent orquestrador` |

Sem citar nome, o Claude escolhe pela descrição de cada agente. Para tarefas grandes, abra com o orquestrador: ele pode chamar os outros.

## Ordem para uma funcionalidade nova

1. **orquestrador**: plano e decisão no briefing
2. **pesquisador**, **advogado** ou **contador**: só se houver dúvida externa
3. **analista-requisitos**: requisito com critério de aceite
4. **engenheiro-software**: rota e regra em `packages/shared`
5. **engenheiro-dados**: migração, se o banco mudar
6. **backend** e **frontend**: podem trabalhar ao mesmo tempo, porque dependem só do contrato
7. **testador** e **qualidade-seguranca**: conferem; quem escreveu corrige
8. **documentador** e, se for lançar, **marketing**

Para corrigir um defeito pequeno, bastam o agente da área e o `testador`.

## Exemplos de pedidos

Planejar:
> Use o orquestrador para planejar o envio automático de e-mail quando um documento é liberado. Quero o plano e as perguntas antes de qualquer código.

Funcionalidade completa:
> Use os agentes na ordem de docs/equipe-de-agentes.md para criar um filtro por cidade na Agenda. Rode os testes no fim e me mostre o resultado.

Defeito:
> Use o testador para reproduzir: no celular, a foto some depois de girar a tela. Depois, use o frontend para corrigir e o testador para conferir.

Dados:
> Use o engenheiro-dados para incluir o campo "setor" no equipamento, com migração nova.

Revisão:
> Use o qualidade-seguranca para revisar o que mudou desde o último commit.

## O que saber

- **O subagente não vê a sua conversa.** Ele recebe a tarefa e lê o projeto. Escreva no pedido o que importa.
- **`docs/00-briefing.md` é a memória da equipe.** Decisão nova vai para lá, senão o próximo agente não sabe.
- **"Pode mudar" é uma instrução, não uma trava.** Confira com `git diff` antes de aceitar.
- **Mais agentes gastam mais uso da sua conta.** Peça só os necessários.
- **Feche cada etapa com um commit**, depois de `npm run typecheck`, `npm test` e `npm run e2e`.
- **Não entregue dados reais** de clientes aos agentes nem ao repositório.

## Mudar ou criar um agente

Cada arquivo tem um cabeçalho e as instruções. Só `name` e `description` são obrigatórios:

```markdown
---
name: financeiro
description: Cuida do módulo financeiro. Use para contas a pagar e a receber.
---

Você é o responsável pelo financeiro do Sistema RRVM. Leia `docs/00-briefing.md` antes de tudo.
```

Opcionais úteis: `tools` limita as ferramentas (ex.: `tools: Read, Grep, Glob` deixa só leitura) e `model` escolhe o modelo. Sem eles, o agente herda os da conversa. Se um agente novo não aparecer, reinicie o Claude Code.

Fonte: [documentação oficial de subagentes](https://code.claude.com/docs/en/sub-agents), consultada em 23/12/2026.
