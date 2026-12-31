# Relatório de impacto à proteção de dados

> **Rascunho para validação por advogado inscrito na OAB. Não está em vigor.** Trechos entre [colchetes] dependem de decisão ou informação da empresa.

**Responsável:** [nome] · **Aprovado por:** [nome] · **Data:** [data] · **Rever:** uma vez por ano ou quando o sistema mudar

**Por que fazer:** o sistema pode guardar documentos com dados de saúde de funcionários de clientes. A ANPD pode pedir este relatório.

**O que é tratado e por quê:** ver o [registro das operações](05-registro-das-operacoes.md).

**É necessário?** O sistema já limita a coleta: CPF e número de documento são opcionais, não há localização, os dados ocultos das fotos são removidos e o motivo de saúde não é pedido. Falta decidir se documentos com nome precisam mesmo ficar no sistema ou se basta registrar a entrega.

## Riscos
Os níveis são uma avaliação inicial, a ser revista pela RRVM e pelo advogado.

| Risco para a pessoa | Já existe | Nível hoje | O que falta |
|---|---|---|---|
| Documento de saúde visto por quem não devia | Acesso restrito, com registro de cada abertura | Médio | Rever quem tem os perfis de Administração, Planejamento e Suporte |
| Conta usada por outra pessoa | Senha individual, bloqueio após 5 erros, sessão com prazo | **Alto** | Segundo fator, ao menos para Administração e Diretoria |
| Perda do servidor e das cópias juntas | Cópia diária no próprio servidor | **Alto** | Cópia cifrada fora do servidor e teste de restauração dos anexos |
| Invasão do servidor | Conexão cifrada, banco fechado para a internet | Médio | Cifrar o disco e as cópias, atualizar todo mês |
| Celular do técnico perdido | Só as visitas dele ficam no aparelho | Médio | Exigir bloqueio de tela e aviso imediato |
| Assinatura copiada ou contestada | Código de integridade, data, hora e texto aceito | Baixo | Cláusula de aceite eletrônico na proposta |
| Pessoa aparece em foto | Localização e dados ocultos removidos | Baixo | Orientar a equipe |
| Dados guardados além do necessário | Nada é apagado por engano | Médio | Aprovar os prazos e fazer o descarte anual |
| Horas usadas como controle de jornada | Finalidade informada nos termos | Médio | Validar com o advogado trabalhista |

## Conclusão
[A direção decide, com o advogado: seguir, seguir após corrigir os riscos altos ou não tratar certos dados.]
**Sugestão:** não guardar PPP nem laudo com nome no sistema antes de resolver os dois riscos altos.
