# 04 — Notas, custos e margem

> **Informativo.** Não é parecer contábil nem fiscal e **precisa de validação do contador da RRVM** (CRC ativo) antes do uso real.
> O sistema registra notas emitidas em outro lugar: **não emite documento fiscal e não calcula imposto**.
> Regras das seções 1, 2 e 5 são decisões de projeto. Fatos fiscais têm link; sem fonte, "a confirmar". Consulta: 23/12/2026.

## 1. Registro de nota
| Campo | Regra |
|---|---|
| `emitente_cnpj` | obrigatório; permite mais de um estabelecimento |
| `tipo` | `servico` ou `produto` |
| `numero`, `serie` | texto (preserva zeros); série vazia = `''`, nunca nulo |
| `data_emissao` | obrigatória, não futura (America/Sao_Paulo) |
| `cliente_id` | obrigatório; todos os escopos ligados são desse cliente |
| `valor_bruto` | centavos, > 0; nulo só se `origem = importacao` |
| `status` | `valida` ou `cancelada` |
| `cancelada_em`, `motivo_cancelamento`, `nota_substituta_id` | data e motivo obrigatórios ao cancelar; substituta opcional |
| `chave_acesso`, `municipio_emissor`, `anexo`, `observacao` | opcionais |

**Unicidade:** `emitente_cnpj + tipo + serie + numero`, inclusive entre canceladas.

**Nota × escopo (N:N):** tabela `nota_escopo(nota_id, escopo_id, valor_alocado)`.
- Várias notas por escopo e uma nota para vários escopos usam a mesma tabela.
- A soma dos `valor_alocado` é **igual** ao `valor_bruto`. O usuário digita ou pede rateio (seção 2.3).
- Serviço e peça no mesmo escopo: uma nota de cada tipo. Nota conjugada: a confirmar com o contador.

**Faturamento do escopo** (só notas `valida`):
- `faturado = Σ valor_alocado`; `saldo = preço líquido do escopo − faturado`.
- faturado = 0 → `A faturar`; 0 < faturado < preço → `Parcial`; faturado = preço → `Faturado`; faturado > preço → `Acima do contratado`.
- Passar do preço exige justificativa gravada na auditoria. Escopo de preço zero aparece como `Sem valor`.

**Cancelamento:** a nota nunca é apagada. Ao cancelar, sai das somas e o saldo reabre. O cancelamento fiscal acontece no emissor; prazo e forma: a confirmar com o município ou a SEFAZ.

**Importação dos mapas:** eles trazem número e data, **sem valor**. `11/12` vira duas notas com valor nulo: aparecem como "valor não informado", ficam fora das somas e o escopo não recebe situação de faturamento até a Controladoria completar.

## 2. Custo por OS
### 2.1 Fórmulas
Valores em **centavos inteiros**; quantidades também inteiras (minutos, metros, milésimos de unidade).

| Parcela | Fórmula por lançamento |
|---|---|
| Hora-homem | `div(minutos × custo_hora, 60)` |
| Km | `div(metros × valor_km, 1000)` |
| Material | `div(quantidade_milesimos × custo_unitario, 1000)` |
| Despesa | valor do comprovante |

- `custo = Σ parcelas`. Previsto e realizado usam as mesmas fórmulas em lançamentos separados.
- `receita = preço do escopo − desconto`. Na OS, soma dos escopos ativos.
- `margem = receita − custo`; `margem % = margem ÷ receita`. Receita zero: mostrar "sem dados".
- `desvio = realizado − previsto`; `desvio % = desvio ÷ previsto`. Positivo significa que custou mais.
- A tela diz **"margem antes de impostos e custos indiretos"**: não é lucro.
- Custo-hora e valor do km são **copiados para o lançamento**; reajuste futuro não altera OS antiga. O que compõe o custo-hora (encargos, benefícios) o contador define.
- Horas simultâneas de dois técnicos são dois lançamentos. Adicional de hora extra: a confirmar.
- Veículo: ou valor do km, ou combustível como despesa. Lançar os dois conta em dobro; o sistema avisa.
- Tarifa sem cadastro bloqueia o total ("custo incompleto"), nunca vale zero.

### 2.2 Arredondamento
- `div(n, d)`: inteiro mais próximo, **meio centavo para cima**. Em valor negativo, arredonda o módulo e devolve o sinal.
- Arredonda **uma vez por lançamento**; o total soma centavos já arredondados e confere com a tela.
- Percentual guardado em centésimos de ponto (`4400` = 44,00%), calculado do total, nunca pela média.

### 2.3 Rateio
Para nota ou custo da OS dividido entre escopos: proporcional ao preço líquido, arredondando para baixo; os centavos restantes vão um a um às maiores sobras (empate: ordem do código). Se todos os preços forem zero, partes iguais. Ex.: R$ 1.000,00 em três iguais = 333,34 + 333,33 + 333,33.

### 2.4 Exemplo (fictício, conferido por script em Node)
Escopo de R$ 5.000,00 com desconto de R$ 250,00: receita **R$ 4.750,00**.

| Lançamento | Previsto | R$ | Realizado | R$ |
|---|---|---:|---|---:|
| Técnico A, R$ 65,37/h | 16h00 | 1.045,92 | 17h50 | 1.165,77 |
| Técnico B, R$ 42,15/h | 16h00 | 674,40 | 16h50 | 709,53 |
| Km, R$ 1,37/km | 180,0 km | 246,60 | 193,4 km | 264,96 |
| Material, R$ 18,99/un. | 2,5 | 47,48 | 3,25 | 61,72 |
| Despesas | – | 420,00 | – | 457,90 |
| **Custo** | | **2.434,40** | | **2.659,88** |
| **Margem** | 48,75% | **2.315,60** | 44,00% | **2.090,12** |

Desvio: **R$ 225,48 (9,26%)** acima do previsto. Em centavos, serve de caso de teste: 243440, 265988, 231560, 209012, 22548.

## 3. Serviço × mercadoria e retenções: só guardar
- Pela [LC 116/2003](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp116.htm), item 14.01, a manutenção de máquinas é tributada pelo ISS, mas as peças aplicadas seguem para o ICMS. Por isso cada item de proposta e escopo tem `natureza`: `servico` ou `mercadoria`.
- O ISS costuma ser devido onde está o prestador; obras (7.02) e outras exceções seguem o local de execução (art. 3º). Guardar o **município de execução** do escopo.
- A lei municipal pode passar o recolhimento ao cliente (art. 6º). Por isso o ISS retido é informado, não deduzido pelo sistema.
- Enquadramento de inspeção, calibração, laudo e treinamento na lista de serviços: a confirmar.

**Retenções da nota** (`nota_retencao`): `tributo` (ISS, INSS, IRRF, PIS, COFINS, CSLL, outro), `base` opcional, `aliquota` opcional, `valor` em centavos. Tudo **copiado da nota**. `líquido = bruto − Σ retenções`, com aviso se o líquido for negativo. Margem e faturado usam o **bruto**.

| Tributo | Por que pode aparecer | Situação |
|---|---|---|
| INSS | 11% em cessão de mão de obra ou empreitada, inclusive manutenção com equipe à disposição do cliente; material discriminado pode sair da base | [Manual SECONT-ES](https://cge.es.gov.br/media/03_LEGISLACAO/Manuais/manual_pratico_de_retencao_tributaria_do_poder_executivo/manual-pratico-de-retencao-tributaria-3a-edicao-versao-2022.pdf?v=-ay6AmqmSIJakJ_IWaHnBG2ffGcEZ8dXv3_KfEdJZ8Y), que cita a IN RFB 2110/2022 |
| IRRF | 1,5% em serviços profissionais, engenharia entre eles; optante do Simples dispensado | mesmo manual, que cita o RIR/2018, art. 714 |
| PIS/COFINS/CSLL | retenção entre empresas privadas | a confirmar (Lei 10.833/2003; artigos não conferidos) |

O manual orienta órgãos do Espírito Santo e é de 2022/2023: serve para explicar os campos, não para decidir se a RRVM sofre a retenção.

## 4. Reforma tributária (IBS/CBS) em 2026
- Desde 1º/1/2026, NF-e e NFS-e estão entre os documentos com destaque de IBS e CBS por operação; quem cumpre a obrigação acessória fica dispensado de recolher no ano ([Receita, comunicado conjunto](https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2025/dezembro/comunicado-conjunto)).
- Em agosto de 2026 a Receita anunciou a suspensão da obrigatoriedade desses campos para NF-e e outros documentos, que deixam de ser rejeitados sem eles; a notícia **não cita a NFS-e** ([Receita](https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2026/julho/receita-federal-e-cgibs-flexibilizarao-obrigatoriedade-de-informacoes-em-documentos-fiscais)). O ato técnico em si não foi lido: a confirmar.
- A Receita noticiou a NFS-e Nacional obrigatória para ME e EPP do Simples desde 1º/11/2026 ([título consultado, texto não lido](https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2026/agosto/simples-nacional-nfs-e-nacional-sera-obrigatoria-para-me-e-epp-a-partir-de-1o-de-novembro-de-2026)). Vale para a RRVM? Depende do regime.
- **No sistema:** `valor_ibs` e `valor_cbs` opcionais, copiados da nota. Vazio significa "não informado", não zero. Não entram na margem nem no líquido. Alíquotas e regras de 2027 em diante: a confirmar.

## 5. Despesas e adiantamento de viagem
**Despesa:** OS ou escopo, colaborador, data, categoria (hospedagem, alimentação, pedágio, combustível, transporte, outros), valor, fornecedor e CNPJ, número do documento, forma de pagamento (`colaborador`, `empresa`, `adiantamento`), foto do comprovante, situação (`pendente`, `aprovada`, `recusada` com motivo) e quem aprovou.
- Sem comprovante: aceitar só com justificativa e sinalizar. Validade fiscal da foto e prazo de guarda: a confirmar.
- Custo realizado inclui `pendente` e `aprovada`, com o pendente destacado; `recusada` fica fora.

**Adiantamento:** colaborador, OS, data, valor, comprovante da entrega, situação (`aberto`, `acertado`).
- `saldo = adiantado − Σ despesas aprovadas pagas com adiantamento`. Positivo: devolver; negativo: reembolsar.
- Adiantamento **não é custo**; só a despesa é. Somar os dois duplica o valor.
- Reembolso repassado ao cliente: a nota ou documento correto precisa ser definido pelo contador.

## 6. Para o contador da RRVM validar
1. Regime tributário, retenções que se aplicam e código de serviço/município do ISS de cada tipo do catálogo.
2. Peças: nota separada, conjugada ou material do serviço.
3. Composição do custo-hora e do valor do km; hora extra.
4. IBS/CBS: o que a NFS-e do município exige hoje e em 2027.
5. Comprovantes aceitos, prazo de guarda, diárias, reembolso; prazo e forma de cancelar ou substituir nota.

## 7. Painel e adicionais (v2)
Decisões de projeto, sem regra tributária nova. Valores em centavos; datas em America/Sao_Paulo. Exemplos fictícios, salvo a tabela de 2021 em 7.3.
### 7.1 Regras comuns
- **Posição** (carteira, a faturar, tempo parado): foto de hoje. O banco não guarda a foto de dias passados: não mostrar "variação contra o mês anterior".
- **Período** (faturado, vendas, conversão, margem): mês escolhido, pela data de referência de cada número. O mês corrente aparece como "parcial".
- **Cancelado** sai de todas as somas. Cancelar nota em abril reduz o faturado do mês em que ela foi **emitida**, até de mês já fechado; por isso o cartão mostra também quantas foram canceladas.
- **Sem valor** (escopo ou nota importada) nunca vira zero: fica fora da soma e aparece em contador próprio, "N sem valor informado", com link. Nota sem valor **entra** nos tempos, porque tem data.
- Período sem dados = "sem dados". Médias e percentuais: `razao1Casa`; margem: `margem()`, 2 casas. Todo número abre a lista que o compõe, e a lista soma o mesmo valor.
- Margem e custo só para quem tem `custos:ler`; os demais valores, `escopo_valor:ler`, `precos:ler` ou `notas:ler`.
### 7.2 Números do painel
`saldo = escopos.valor_centavos − Σ nota_escopos.valor_centavos` (só notas `valida`). **Escopo aberto**: não cancelado, faturamento não encerrado, valor e alocações informados, saldo > 0. O faturado vem de `escopos_calculados`.

| Número (perfil) | Fórmula e origem | Referência | Fica fora |
|---|---|---|---|
| Carteira aprovada (ambos) | `Σ saldo` dos escopos abertos = futuros + em andamento + a faturar | hoje | total da proposta: somá-lo ao escopo conta duas vezes |
| – Futuros / em andamento | abertos sem `envio_controladoria`, com / sem `futuro` | hoje | |
| A faturar (ambos) | `Σ saldo` dos abertos **com** `envio_controladoria` (situação `a_faturar` ou `parcial`) | hoje | `valor_nao_informado` vai para o contador. Igual à lista padrão de Faturamento |
| Faturado no mês (ambos) | `Σ notas.valor_bruto_centavos`, status `valida`; por serviço ou grupo, `Σ nota_escopos.valor_centavos` | `data_emissao` | retenções não são descontadas; nota sem valor só conta |
| Vendas no mês (diretoria) | `Σ propostas.total_centavos`, estado `aprovada` (contrato: mensal × meses), igual ao indicador `vendas_meta` | `decidida_em` | canceladas; não comparar meta de **vendas** com **faturado** |
| Execução até a nota (ambos) | média de `data da 1ª nota válida − termino`; mostrar também mediana e total de escopos | mês da 1ª nota | cancelado, sem término, complementar; nota antes do término = "antecipada", contada à parte |
| Tempo parado por etapa (ambos) | por escopo: `hoje − início da etapa`; mostrar total, mediana, mais antigo e `Σ saldo` | hoje | cancelado, futuro, complementar, já resolvido |
| Funil (diretoria) | propostas por estado atual: aprovada, recusada, em aberto (com vencidas à parte), cancelada; as partes somam as enviadas | `enviada_em` | rascunho (contador à parte), complementar |
| Conversão (diretoria) | `aprovadas ÷ (aprovadas + recusadas)`, em quantidade e em `total_centavos` | `decidida_em` | em aberto, complementar; cancelada após aprovação em contador à parte |
| Margem planejada (ambos) | `Σ(valor do escopo − previsto) ÷ Σ valor do escopo` | mês do `termino` | ver 7.2.2 |
| Margem realizada (ambos) | `Σ(receita consolidada − realizado) ÷ Σ receita consolidada` | mês do `termino` | ver 7.2.2 |

Funil e conversão usam datas diferentes e não batem entre si: rotular "enviadas no mês" e "decididas no mês". Nova revisão apaga `enviada_em` e `decidida_em`; a proposta conta uma vez, pela última. OS importada não tem proposta: fica fora do funil.

**7.2.1 Etapa do escopo.** Vale a primeira linha verdadeira:

| Etapa | Condição | Início |
|---|---|---|
| (sai da conta) | cancelado, encerrado, `faturado`, `sem_valor` já enviado à Controladoria, ou `valor_nao_informado` com nota válida | – |
| Suporte (devolvido) | `devolucao_suporte` preenchida e nenhuma nota válida | `devolucao_suporte` |
| Controladoria | `envio_controladoria` preenchido | envio ou última nota válida, o mais recente |
| Suporte | `data_liberacao` preenchida | `data_liberacao` |
| Relatório | `termino` preenchido e status diferente de `reagendar` | `termino` |
| Planejamento e execução | as demais | maior entre `data_envio_escopo` e dia 1 do `mes_referencia`; sem data, contar à parte |

Sem cor de meta até a diretoria definir limites. Os prazos já concluídos continuam nos indicadores da Qualidade; não recalcular aqui.

**7.2.2 Margem.** Planejada e realizada usam o **mesmo conjunto**: escopos não cancelados, terminados no mês, com valor, previsto e realizado completos. Mostrar a cobertura ("12 de 20 escopos"). Dividir as somas; nunca tirar média de percentuais. Custo de escopo cancelado aparece à parte. Rótulo: "antes de impostos e custos indiretos".
### 7.3 Adicionais em proposta complementar
Fonte: modelo de proposta da empresa, slides 7 e 8. **Valores de 2021, só exemplo, a confirmar:** hora inspetor R$ 84,70; instrumentista R$ 72,60; auxiliar técnico R$ 30,25; km R$ 1,20. Não entram no código nem no seed como padrão. São **preços ao cliente**: cadastro próprio com vigência, separado de `tarifas_custo`, copiado para o item. Percentuais também são configuráveis. Não são regra de folha de pagamento.

| Adicional | Valor do item | Quantidade |
|---|---|---|
| Hora parada | `div(minutos × preço_hora, 60)` por profissional | minutos parados por causa do cliente, confirmados por uma pessoa; a pausa do atendimento só sugere |
| Km | `div(metros × preço_km, 1000)` | só o deslocamento que não estava no preço |
| Fim de semana | `mulDiv(base, 3000, 10000)`, dividido entre os escopos com `ratear` | base = total líquido da proposta original (texto do slide 7), sem complementares; em contrato, valor do mês |
| Hora extra | `mulDiv(minutos × preço_hora, fator, 600000)` por faixa | segunda a sexta: 120 min a 50%, resto a 100%; sábado: 240 min a 50%, resto a 100%; domingo: 100%. Por profissional e dia |

**Fator da hora extra:** hora **já incluída** no preço cobra só o adicional (5000 ou 10000); hora **não incluída** cobra a hora cheia mais o adicional (15000 ou 20000). A tela exige essa escolha.

**Para não somar duas vezes**
1. A proposta complementar é SPOT, separada, e leva só o adicional. Nunca repete o item original nem altera `valor_centavos` do escopo original; não usar escopo avulso para o mesmo fato.
2. Campo novo `escopo_origem_id` em cada item complementar, copiado para o escopo criado. Vários escopos afetados = um item para cada.
3. Aprovada, gera escopo próprio (serviço com `exige_campo = false`, previsto 0), faturado e cancelado sozinho. Entra **uma vez** em vendas, carteira, a faturar e faturado.
4. `receita consolidada = valor do escopo de origem + Σ valor dos complementares ativos`. O custo já está na origem: não copiar. O complementar não tem linha própria no painel de margem.
5. O mesmo período de um profissional é hora parada **ou** hora extra. O mesmo dia usa os 30% **ou** hora extra; acumular só com justificativa, até a RRVM confirmar.
6. Bloquear repetição de `escopo_origem + tipo + data + profissional` em outra complementar não recusada nem cancelada.
7. O item é gravado como 1 × valor calculado, com a conta na descrição ("100 min × R$ 60,00/h"). Converter minutos em milésimos de hora arredonda duas vezes. No km, `quantidade_milesimos = metros` é exato.

Multa de 50% por cancelamento e despesas de visita frustrada (slide 7) não são calculadas pelo sistema: lançamento manual, após validação jurídica e do contador.
### 7.4 Vencimento e recebimento: recomendação
**Não incluir nesta versão**, nem só o vencimento. Os mapas não trazem esse dado, não há integração com banco ou ERP, e sem baixa diária o sistema mostraria nota paga como vencida. Baixa correta exige parcelas, valor líquido de retenções e recebimento parcial: é o financeiro completo, fora do escopo. A tela diz "faturado não significa recebido".
Reavaliar quando houver um responsável pela baixa ou um arquivo do ERP para importar. Nesse caso: `nota_parcelas(vencimento, valor)` e `nota_recebimentos(data, valor)`, com a situação calculada, nunca digitada.
### 7.5 Casos de teste (contas conferidas por script com as funções de `packages/shared`)
1. **Carteira**, hoje = 15/03/2027: A 5.000,00 em andamento; B 3.000,00 enviado com nota de 1.000,00; C 2.000,00 cancelado; D 1.500,00 enviado com nota sem valor; E enviado sem valor; F 800,00 com 500,00 faturados e encerrado; G 1.200,00 futuro. Carteira **8.200,00** = 1.200,00 + 5.000,00 + 2.000,00; a faturar **2.000,00**; 2 sem valor.
2. **Faturado em março:** notas de 1.000,00 válida, 700,00 cancelada em abril, uma sem valor e 400,00 de abril: **1.000,00**, 1 sem valor, 1 cancelada.
3. **Execução até a nota:** 02/03 a 12/03 (outra nota em 20/03) = 10; 05/03 a 26/03 (a de 06/03 foi cancelada) = 21; 10/03 a 15/03 sem valor = 5; término 20/03 com nota em 18/03 = antecipada. Média **12,0**, mediana **10**.
4. **Etapa**, hoje = 15/03/2027: contrato aprovado em 10/01, mês de referência 2027-03, sem execução: **14 dias** (de 01/03), não 64. Envio em 01/03 com nota parcial em 10/03: Controladoria, **5 dias**.
5. **Conversão:** aprovadas 10.000,00, 4.000,00 e 6.000,00; recusadas 8.000,00 e 2.000,00; uma de 5.000,00 cancelada após aprovação: **60,0%** em quantidade, **66,7%** em valor.
6. **Adicionais** (inspetor 60,00/h, auxiliar 24,00/h, km 1,50): parada de 100 min dos dois = 100,00 + 40,00 = **140,00**; 37,4 km = **56,10**; inspetor, 200 min extras na terça, não incluídos = 180,00 + 160,00 = **340,00** (se incluídos, **140,00**). Complementar: **536,10**. Fim de semana, em outro caso: 30% de 4.750,00 = **1.425,00**.
7. **Margem com complementar:** origem da seção 2.4 mais os 536,10. Planejada **48,75%**; receita consolidada 5.286,10; realizada **2.626,22 (49,68%)**. Escopo de 1.000,00 sem custo lançado fica fora: cobertura 1 de 2.
### 7.6 A confirmar
- **RRVM:** preços atuais e fração mínima de hora; os 30% valem sobre a proposta toda ou só sobre os escopos do fim de semana; se acumulam com hora extra; feriado e virada da meia-noite; se complementar conta na meta de vendas; limites por etapa.
- **Contador:** documento e tratamento fiscal de hora parada, km, multa e reembolso; efeito de cancelar nota de mês fechado.
