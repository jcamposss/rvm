# Registro das operações, base legal e descarte

> **Rascunho para validação por advogado inscrito na OAB. Não está em vigor.** Trechos entre [colchetes] dependem de decisão ou informação da empresa.

**Controladora:** [razão social, CNPJ, endereço] · **Contato:** [canal] · **Revisado em:** [data]

## Operações
Os artigos são da LGPD (Lei 13.709/2018). As bases são **prováveis**; o advogado deve confirmar cada uma.

| Operação | Dados e pessoas | Base legal provável | Quem acessa |
|---|---|---|---|
| Propostas e contato com clientes | Contatos: nome, cargo, telefone, e-mail. Cliente: CNPJ ou CPF, opcional | Legítimo interesse (art. 7º, IX); contrato, se o titular for parte (art. 7º, V) | Conforme o perfil |
| Agenda e atendimento | Técnicos: nome, função, registro, visitas | Contrato (art. 7º, V) | Escritório. O técnico vê só as visitas dele |
| Assinatura da ordem de serviço | Quem assina: nome, cargo, documento opcional, traço, IP, aparelho, data e hora | Exercício de direitos (art. 7º, VI); legítimo interesse (art. 7º, IX) | Escritório e técnico da visita |
| Fotos do serviço | Em regra, nenhuma pessoa | Contrato ou legítimo interesse (art. 7º, V e IX) | Escritório e técnico da visita |
| Horas, quilometragem e despesas | Técnicos | Contrato (art. 7º, V); obrigação legal (art. 7º, II) | Perfis com permissão de custos e o próprio técnico |
| Documentos de saúde e segurança do trabalho | Funcionários de clientes. **Pode haver dado de saúde** | Obrigação legal (art. 11, II, "a"); exercício de direitos (art. 11, II, "d") | Administração, Planejamento, Suporte e técnico responsável |
| Acesso e segurança | Usuários: nome, e-mail, senha embaralhada, IP, navegador, alterações feitas | Legítimo interesse (art. 7º, IX); obrigação legal, se couber | Administração e perfis com acesso à auditoria |

**Onde fica:** servidor contratado na União Europeia [país]. **Transferência internacional:** art. 33, I, com base no reconhecimento de adequação da União Europeia (Resolução CD/ANPD 32/2026).
**Proteção:** conexão cifrada, perfis de acesso, registro de alterações, cópia diária no mesmo servidor. Pendências no [índice](README.md).

Para cada uso por legítimo interesse, o advogado deve registrar a finalidade, a necessidade e o equilíbrio com os direitos da pessoa.

## Regra de descarte
Os prazos são sugestões; o advogado e o contador devem aprovar. **O sistema não apaga por prazo.**

| Dado | Prazo sugerido | Ao vencer |
|---|---|---|
| Proposta, ordem de serviço, assinatura e fotos | 10 anos após o encerramento | Apagar ou anonimizar |
| Relatórios de inspeção e calibração | Mínimo de 10 anos, ou a vida útil do equipamento se a norma exigir | Decisão do responsável técnico |
| Notas e comprovantes | [prazo do contador] | Apagar |
| Horas e despesas do técnico | Vigência do contrato + 5 anos | Apagar ou anonimizar |
| PPP e documentos de saúde | [a confirmar; não apagar até lá] | Decisão com o advogado |
| Contato que saiu do cliente | [até 1 ano sem uso] | Tirar do cadastro |
| Usuário desligado | Inativar no mesmo dia | Manter o nome nos registros que ele fez |
| Registro de alterações | Igual ao documento a que se refere | [a definir] |
| Sessões vencidas | Apagadas quando o sistema reinicia | Automático |
| Tentativas de entrada | 30 dias, apagadas quando o sistema reinicia | Automático |
| Cópias de segurança | Cerca de 7 dias | Automático |

**Como descartar:** uma vez por ano, [responsável] lista o que venceu, [direção] aprova, e a lista do que foi apagado fica guardada, sem os dados. Suspenda o descarte se houver processo, fiscalização ou pedido em aberto. O dado apagado some das cópias de segurança depois de cerca de 7 dias.

## Registro de acessos
Já existe no sistema, em **Auditoria**. Ele grava:
- entradas, saídas e tentativas com erro;
- criação, alteração e exclusão, com autor, data, motivo e valores de antes e depois;
- exportações e PDFs gerados;
- abertura de documentos restritos.

O sistema não permite alterar nem apagar esses registros. Quem administra o servidor tem acesso técnico ao banco e deve ser pessoa de confiança, com acordo de sigilo.
**Rotina sugerida:** uma vez por mês, [responsável] confere tentativas com erro, exportações e documentos restritos abertos, e inativa quem não usa mais o sistema.
O Marco Civil da Internet (Lei 12.965/2014, art. 15) prevê 6 meses de guarda de registros para certos serviços. **Se vale para este sistema interno, a confirmar.**
