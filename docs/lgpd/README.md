# LGPD: documentos da RRVM

> **Rascunho para validação por advogado inscrito na OAB. Não está em vigor.** Trechos entre [colchetes] dependem de decisão ou informação da empresa.

Os textos descrevem o que o sistema faz hoje. Se o sistema mudar, os documentos precisam ser revistos.

| Assunto | Onde está | Para quem | Prioridade |
|---|---|---|---|
| Política de privacidade | [01](01-politica-de-privacidade.md) | Clientes, técnicos e equipe | **1ª** |
| Canal de contato e pedido do titular | [02](02-canal-e-pedidos.md) | Quem atende os pedidos na RRVM | **1ª** |
| Plano para vazamento | [03](03-plano-de-vazamento.md) | Quem decide e quem cuida do sistema | **1ª** |
| Termos de uso e prova da ciência | [04](04-termos-de-uso.md) | Quem tem login no sistema | 2ª |
| Base legal, registro das operações e descarte | [05](05-registro-das-operacoes.md) | Direção, advogado e ANPD, se pedir | 2ª |
| Acordo com fornecedores | [06](06-fornecedores.md) | Direção e advogado | 2ª |
| Relatório de impacto | [07](07-relatorio-de-impacto.md) | Direção, advogado e ANPD, se pedir | 3ª |
| Registro de acessos | [05](05-registro-das-operacoes.md#registro-de-acessos) | Administrador do sistema | Já existe no sistema |
| Autorização dos pais | Não se aplica | | O sistema é de uso profissional, por adultos. Rever se houver aprendiz menor de idade |

## Decisões que faltam
1. Quem é o encarregado, ou se a RRVM usará só um canal de contato (possível para agente de pequeno porte, se ela se enquadrar).
2. Qual e-mail e telefone receberão os pedidos.
3. Quem decide e quem comunica em caso de vazamento, com substituto.
4. Por quanto tempo guardar cada tipo de documento.
5. Em quais serviços a RRVM trata dados de funcionários a mando do cliente (operadora) e em quais decide por conta própria (controladora).

## O que falta no sistema ou no servidor
- Cópia de segurança **fora do servidor** e cifrada. Hoje as cópias ficam só no próprio servidor.
- Teste de restauração dos anexos (o do banco já foi feito).
- Segundo fator de acesso, ao menos para Administração e Diretoria.
- Tela com a política de privacidade e registro da ciência de cada usuário. Só fazer depois que o texto for validado.
- Descarte por prazo. Hoje nada é apagado sozinho, exceto sessões vencidas e registros técnicos.

Base jurídica e fontes: [docs/03-juridico.md](../03-juridico.md). Segurança: [docs/08-seguranca.md](../08-seguranca.md).
