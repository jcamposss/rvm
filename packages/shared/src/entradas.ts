import { z } from 'zod';
import * as e from './enums.ts';
import { cnpjValido, cpfCnpjValido, limparDocumento } from './cadastro.ts';
import { hojeSP, RE_PERIODO } from './datas.ts';
import { CODIGOS_INDICADOR, validarFaixas } from './indicadores.ts';

/* ---------- Blocos comuns ----------
 * Corpos são z.strictObject: campo desconhecido (ex.: "status") dá 400.
 * PUT substitui o recurso inteiro: opcional ausente, null ou '' grava null.
 * PATCH altera só o que veio: ausente = não mexe; null = limpa.
 */
export const zId = z.uuid('Identificador inválido');
export const zVersao = z.int().min(0);
const texto = (max: number, min = 1) => z.string().trim().min(min, min > 1 ? `Escreva pelo menos ${min} caracteres` : 'Campo obrigatório').max(max, `Máximo de ${max} caracteres`);
const textoOpc = (max: number) => z.string().trim().max(max, `Máximo de ${max} caracteres`).nullish().transform((v) => v || null);
const textoPatch = (max: number) => z.string().trim().max(max).nullable().transform((v) => v || null).optional();
export const zMotivo = texto(500, 5);
/** 1900 a 2199: fora disso é erro de digitação, e o banco não aceita o ano 0. */
export const zData = z.iso.date('Data inválida').refine((d) => d >= '1900' && d < '2200', 'Data inválida');
export const zDataPassada = zData.refine((d) => d <= hojeSP(), 'A data não pode ser futura');
export const zMes = z.string().regex(/^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/, 'Mês inválido');
const zHora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Hora inválida');
/** Instante ISO com fuso (Z ou ±hh:mm). */
const zInstante = z.iso.datetime({ offset: true, error: 'Data e hora inválidas' }).refine((d) => d >= '1900' && d < '2200', 'Data e hora inválidas');
const zCentavos = z.int().min(0).max(100_000_000_000);
const zBp = z.int().min(0).max(10_000);
const zInteiro = z.int().min(0).max(1_000_000);
const zMilesimos = z.int().min(1).max(1_000_000_000);
const opc = <T extends z.ZodType>(s: T) => s.nullish().transform((v) => v ?? null);
const idsUnicos = z.array(zId).max(50).refine((l) => new Set(l).size === l.length, 'Há itens repetidos');
const zCnpj = z.string().transform(limparDocumento).refine(cnpjValido, 'CNPJ inválido');
const zCpfCnpj = z.string().transform(limparDocumento).refine(cpfCnpjValido, 'CPF ou CNPJ inválido');
const documentoOpc = (s: typeof zCpfCnpj | typeof zCnpj) => z.union([z.literal('').transform(() => null), z.null(), s]).optional().transform((v) => v ?? null);

/** Argumentos de .refine() reaproveitados em mais de um corpo. */
type Regra<T> = [(v: T) => boolean, { path: string[]; message: string }];

/** Quantidades por tipo: null = não informado, 0 = zero de verdade. */
export const zQuantidades = z.strictObject({
  relatorio: opc(zInteiro), certificado: opc(zInteiro), laudo: opc(zInteiro), art: opc(zInteiro),
});
export const zDesconto = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('percentual'), valor: zBp }), // centésimos de ponto: 500 = 5%
  z.strictObject({ tipo: z.literal('valor'), valor: zCentavos }),
]);

/** Códigos que podem vir em 409 confirmacao_necessaria. Reenvie o mesmo corpo com eles em `confirmacoes`. */
export const CONFIRMACOES = [
  'cliente_nome_parecido', 'proposta_vencida', 'conflito_agenda', 'material_pendente', 'envio_com_pendencia', 'nota_numero_outro_cliente',
] as const;
export type CodigoConfirmacao = (typeof CONFIRMACOES)[number];
const confirmavel = { confirmacoes: z.array(z.enum(CONFIRMACOES)).default([]), motivoConfirmacao: textoOpc(500) };

const versionado = { versao: zVersao };
export const zVersaoMotivo = z.strictObject({ ...versionado, motivo: zMotivo });
export const zSoVersao = z.strictObject(versionado);

/* ---------- Consultas (query string) ---------- */
const lista = <T extends readonly [string, ...string[]]>(v: T) =>
  z.union([z.array(z.enum(v)), z.string().transform((s) => s.split(',').filter(Boolean)).pipe(z.array(z.enum(v)))]);
const zBool = z.union([z.boolean(), z.stringbool({ truthy: ['true', '1'], falsy: ['false', '0'] })]);
const direcao = z.enum(['asc', 'desc']);
export const zPaginacao = z.object({
  pagina: z.coerce.number<number | string>().int().min(1).default(1),
  porPagina: z.coerce.number<number | string>().int().min(1).max(100).default(25),
});
const ordenavel = <T extends readonly [string, ...string[]]>(campos: T, padrao: T[number], dir: 'asc' | 'desc') =>
  ({ ordenar: z.enum(campos).default(padrao as never), direcao: direcao.default(dir) });
const busca = { q: z.string().trim().max(100).optional() };
const periodo = { de: zData.optional(), ate: zData.optional() };

export const zConsultaClientes = z.object({ ...busca, ativo: zBool.optional(), ...ordenavel(['razaoSocial', 'criadoEm'], 'razaoSocial', 'asc') });
export const zConsultaCadastro = z.object({ ...busca, ativo: zBool.optional() });
export const zConsultaServicos = z.object({ ...busca, ativo: zBool.optional(), grupo: z.enum(e.GRUPOS_SERVICO).optional() });
export const zConsultaPropostas = z.object({
  ...busca, estado: lista(e.ESTADOS_PROPOSTA).optional(), tipo: z.enum(e.TIPOS_PROPOSTA).optional(), clienteId: zId.optional(),
  /** Período da criação (data em São Paulo). */ ...periodo, vencida: zBool.optional(),
  ...ordenavel(['numero', 'criadoEm', 'validade', 'cliente'], 'numero', 'desc'),
});
/** Filtros da fila. `contagem` ignora `status`, por isso a contagem de cada status bate com a lista filtrada por ele. */
export const zFiltroEscopos = z.object({
  ...busca, // código ERP, cliente, nº de OS (sistema ou papel)
  status: lista(e.STATUS).optional(), // sem filtro, cancelados ficam fora
  statusSuporte: lista(e.STATUS_SUPORTE).optional(),
  material: lista(e.MATERIAIS).optional(),
  clienteId: zId.optional(), osId: zId.optional(), propostaId: zId.optional(), servicoId: zId.optional(), profissionalId: zId.optional(),
  grupo: z.enum(e.GRUPOS_SERVICO).optional(), tipo: z.enum(e.TIPOS_PROPOSTA).optional(),
  /** Padrão "sim": esconde serviços sem campo (RF-201.d). Com osId ou propostaId, o padrão vira "todos". */
  exigeCampo: z.enum(['sim', 'nao', 'todos']).optional(),
  /** Inclui meses de contrato a mais de 30 dias. Com osId ou propostaId, sempre incluídos. */
  incluirFuturos: zBool.default(false),
  atrasado: zBool.optional(),
  /** Qual data o período de/ate filtra. */
  campoData: z.enum(['dataEnvioEscopo', 'inicio', 'termino', 'dataLiberacao']).default('dataEnvioEscopo'), ...periodo,
});
const ordemEscopos = ordenavel(['codigo', 'cliente', 'dataEnvioEscopo', 'inicio', 'termino', 'dataLiberacao'], 'dataEnvioEscopo', 'desc');
export const zConsultaEscopos = zFiltroEscopos.extend(ordemEscopos);
export const zConsultaOs = z.object({
  ...busca, clienteId: zId.optional(), aberta: zBool.optional(), assinaturaPendente: zBool.optional(), ...periodo,
  ...ordenavel(['numero', 'criadoEm', 'cliente'], 'numero', 'desc'),
});
export const zConsultaAtendimentos = z.object({
  ...busca, estado: lista(e.ESTADOS_ATENDIMENTO).optional(), osId: zId.optional(), escopoId: zId.optional(),
  profissionalId: zId.optional(), veiculoId: zId.optional(), /** Sobreposição com as datas planejadas. */ ...periodo,
  ...ordenavel(['dataInicio', 'criadoEm'], 'dataInicio', 'desc'),
});
export const zConsultaAgenda = z.object({ de: zData, ate: zData, profissionalId: zId.optional(), veiculoId: zId.optional() })
  .refine((v) => v.de <= v.ate && Date.parse(v.ate) - Date.parse(v.de) <= 62 * 86_400_000, 'Período inválido (máximo de 62 dias)');
export const zConsultaCampo = z.object({
  /** abertos = encaminhado, em_andamento, pausado (por data). concluidos = concluido e nao_realizado, mais recentes primeiro. */
  situacao: z.enum(['abertos', 'concluidos']).default('abertos'),
});
export const zConsultaSuporte = z.object({
  ...busca, statusSuporte: lista(e.STATUS_SUPORTE).optional(), responsavelId: zId.optional(), clienteId: zId.optional(),
  /** a_revisar: há documento aguardando ou em revisão; com_pendencia: há documento pendente; a_enviar_cliente; a_enviar_controladoria; encerrados: os dois envios feitos. */
  etapa: z.enum(['a_revisar', 'com_pendencia', 'a_enviar_cliente', 'a_enviar_controladoria', 'encerrados']).optional(),
  ...ordenavel(['diasParado', 'dataLiberacao', 'cliente', 'codigo'], 'diasParado', 'desc'),
});
export const zConsultaDocumentos = z.object({
  ...busca, tipo: z.enum(e.TIPOS_DOCUMENTO).optional(), estado: lista(e.ESTADOS_DOCUMENTO).optional(), escopoId: zId.optional(), osId: zId.optional(),
  responsavelId: zId.optional(), ...ordenavel(['criadoEm', 'numero'], 'criadoEm', 'desc'),
});
export const zConsultaFaturamento = z.object({
  ...busca, situacao: lista(e.SITUACOES_FATURAMENTO).optional(), clienteId: zId.optional(), /** Data do envio à Controladoria. */ ...periodo,
  ...ordenavel(['envioControladoria', 'cliente', 'codigo'], 'envioControladoria', 'asc'),
});
export const zConsultaNotas = z.object({
  ...busca, clienteId: zId.optional(), escopoId: zId.optional(), status: z.enum(e.STATUS_NOTA).optional(), semValor: zBool.optional(), ...periodo,
  ...ordenavel(['dataEmissao', 'numero', 'cliente'], 'dataEmissao', 'desc'),
});
export const zConsultaDespesas = z.object({
  situacao: lista(e.SITUACOES_DESPESA).optional(), profissionalId: zId.optional(), osId: zId.optional(), ...periodo,
  ...ordenavel(['data'], 'data', 'desc'),
});
export const zConsultaCustos = z.object({
  ...busca, clienteId: zId.optional(), incompleto: zBool.optional(), /** Término do escopo. */ ...periodo,
  ...ordenavel(['codigo', 'cliente', 'termino', 'desvio'], 'termino', 'desc'),
});
export const zConsultaPainel = z.object({ /** Padrão: mês corrente. */ mes: zMes.optional() });
export const zConsultaHistoricoIndicador = z.object({ ate: zMes.optional(), quantidade: z.coerce.number<number | string>().int().min(1).max(36).default(12) });
export const zPeriodo = z.string().regex(RE_PERIODO, 'Período inválido').regex(/^(19|20|21)/, 'Período inválido');
export const zConsultaComposicao = z.object({ periodo: zPeriodo, incluidos: zBool.optional() });
export const zConsultaAno = z.object({ ano: z.coerce.number<number | string>().int().min(2020).max(2100) });
export const zConsultaAuditoria = z.object({
  entidade: z.enum(e.ENTIDADES).optional(), entidadeId: z.string().max(80).optional(), usuarioId: zId.optional(), ...periodo,
});
export const zConsultaBusca = z.object({ q: z.string().trim().min(2).max(100) });
export const zConsultaNotificacoes = z.object({ naoLidas: zBool.default(false) });
export const zConsultaPdfOs = z.object({ /** Exige precos:ler ou escopo_valor:ler; sem isso, 403. */ precos: zBool.default(false) });
export const zConsultaRevisao = z.object({ /** Padrão: último retrato; sem retrato, o registro atual com a marca "não concluído". */ revisao: z.coerce.number<number | string>().int().min(1).optional() });
export const zConsultaAnexo = z.object({ /** true: Content-Disposition attachment. */ baixar: zBool.default(false) });
export const zConsultaLinhasImportacao = z.object({ situacao: z.enum(['criado', 'atualizado', 'ignorado', 'revisar']).optional(), comProblema: zBool.optional(), ...busca });

/* ---------- Acesso e usuários ---------- */
export const zSenha = z.string().min(10, 'A senha precisa de pelo menos 10 caracteres').max(200);
export const zEmail = z.email('E-mail inválido').max(200).transform((s) => s.toLowerCase());
export const zLogin = z.strictObject({ email: zEmail, senha: z.string().min(1).max(200) });
export const zTrocarSenha = z.strictObject({ atual: z.string().min(1).max(200), nova: zSenha });
const usuario = {
  nome: texto(120), email: zEmail, perfis: z.array(z.enum(e.PERFIS)).min(1, 'Escolha ao menos um perfil'),
  /** Com perfil técnico e sem profissional, a API cria um com o mesmo nome. */
  profissionalId: opc(zId),
};
export const zCriarUsuario = z.strictObject({ ...usuario, senhaInicial: zSenha });
export const zAtualizarUsuario = z.strictObject({ ...versionado, ...usuario, ativo: z.boolean() });
export const zRedefinirSenha = z.strictObject({ senhaInicial: zSenha });
export const zConfiguracao = z.strictObject({
  ...versionado,
  /** Só aceita valor maior que o último número usado. */
  proximoNumeroProposta: z.int().min(1).max(9_999_999),
  proximoNumeroOs: z.int().min(1).max(9_999_999),
  empresa: z.strictObject({
    razaoSocial: texto(200), cnpj: documentoOpc(zCnpj), endereco: textoOpc(300), telefone: textoOpc(40), email: textoOpc(200),
  }),
  /** Texto exibido a quem assina. Mudar o texto cria nova versão; assinaturas antigas guardam a sua. */
  textoAceite: texto(2000, 20),
});

/* ---------- Cadastros ---------- */
const zEndereco = z.strictObject({
  id: opc(zId), rotulo: textoOpc(60), logradouro: texto(200), numero: textoOpc(20), complemento: textoOpc(100), bairro: textoOpc(100),
  cidade: texto(100), uf: z.enum(e.UFS), cep: textoOpc(9), principal: z.boolean().default(false),
});
const zContato = z.strictObject({
  id: opc(zId), nome: texto(120), cargo: textoOpc(100), telefone: textoOpc(40), email: z.union([z.literal('').transform(() => null), z.null(), zEmail]).optional().transform((v) => v ?? null),
  principal: z.boolean().default(false),
});
/** Endereços e contatos: a lista enviada substitui a atual (itens com id são atualizados; os ausentes, inativados). */
const cliente = {
  razaoSocial: texto(200), nomeFantasia: textoOpc(200), cpfCnpj: documentoOpc(zCpfCnpj), observacao: textoOpc(2000),
  enderecos: z.array(zEndereco).max(30).default([]), contatos: z.array(zContato).max(50).default([]),
};
export const zCriarCliente = z.strictObject({ ...cliente, ...confirmavel });
export const zAtualizarCliente = z.strictObject({ ...versionado, ...cliente, ativo: z.boolean(), ...confirmavel });
/** Por item da proposta, por escopo e por visita. */
export const MAX_EQUIPAMENTOS = 300;
const equipamento = {
  nome: texto(200), serie: textoOpc(100), marca: textoOpc(100), modelo: textoOpc(100), patrimonio: textoOpc(100), acessorios: textoOpc(500),
  nr13: opc(z.strictObject({
    tipo: z.enum(e.TIPOS_NR13), categoria: textoOpc(20), pmta: textoOpc(40), ano: opc(z.int().min(1900).max(2100)), fluidoClasse: textoOpc(100),
    proximaInspecaoExterna: opc(zData), proximaInspecaoInterna: opc(zData),
  })),
};
/** origemRegistroId: linha digitada pelo técnico que deu origem ao cadastro; o histórico passa a contar aquela visita. */
export const zCriarEquipamento = z.strictObject({ ...equipamento, origemRegistroId: opc(zId) });
export const zAtualizarEquipamento = z.strictObject({ ...versionado, ...equipamento, ativo: z.boolean() });

const zMaterialModelo = z.strictObject({ descricao: texto(200), quantidadeMilesimos: zMilesimos, unidade: texto(20), /** Multiplica pela quantidade cotada. */ porUnidade: z.boolean().optional() });
const modeloTecnico = {
  atividades: z.array(z.strictObject({ texto: texto(300), obrigatoria: z.boolean().default(true) })).max(100).default([]),
  materiais: z.array(zMaterialModelo).max(100).default([]),
  ferramentas: z.array(texto(200)).max(100).default([]),
  epis: z.array(texto(200)).max(100).default([]),
  instrumentos: z.array(texto(200)).max(100).default([]),
  profissionais: z.array(z.strictObject({ funcao: texto(100), quantidade: z.int().min(1).max(100) })).max(30).default([]),
};
export const zModeloTecnico = z.strictObject(modeloTecnico);
export const zModeloEscopo = z.strictObject({
  ...modeloTecnico,
  diasPlanejados: opc(z.int().min(0).max(3650)),
  previsto: zQuantidades,
  /** Documentos multiplicados pela quantidade cotada. */ previstoPorUnidade: z.array(z.enum(['relatorio', 'certificado', 'laudo', 'art'])).max(4).optional(),
});
const servico = {
  nome: texto(120), grupo: z.enum(e.GRUPOS_SERVICO), natureza: z.enum(e.NATUREZAS).default('servico'), exigeCampo: z.boolean(), exigeArt: z.boolean().default(false),
  /** Enviar exige precos:alterar. Ausente = não altera; null = limpa. */
  precoPadraoCentavos: zCentavos.nullable().optional(), modelo: zModeloEscopo,
};
export const zCriarServico = z.strictObject(servico);
export const zAtualizarServico = z.strictObject({ ...versionado, ...servico, ativo: z.boolean() });
const profissional = { nome: texto(120), funcao: textoOpc(100), registro: textoOpc(60) };
export const zCriarProfissional = z.strictObject(profissional);
export const zAtualizarProfissional = z.strictObject({ ...versionado, ...profissional, ativo: z.boolean() });
const veiculo = { descricao: texto(120), placa: textoOpc(10) };
export const zCriarVeiculo = z.strictObject(veiculo);
export const zAtualizarVeiculo = z.strictObject({ ...versionado, ...veiculo, ativo: z.boolean() });

/* ---------- Comercial ---------- */
const zEquipamentoIds = z.array(zId).max(MAX_EQUIPAMENTOS);
const zItemProposta = z.strictObject({
  id: opc(zId), servicoId: zId, descricao: textoOpc(1000), quantidadeMilesimos: zMilesimos.default(1000), unitarioCentavos: zCentavos,
  desconto: opc(zDesconto), natureza: z.enum(e.NATUREZAS).default('servico'), municipioExecucao: textoOpc(120),
  /** null = usar os do modelo do serviço, pela quantidade. */
  previsto: opc(zQuantidades), diasPlanejados: opc(z.int().min(0).max(3650)),
  /** null = usar o do serviço. Tirar EPI ou atividade obrigatória exige motivoEscopo. */ escopo: opc(zModeloTecnico), motivoEscopo: textoOpc(500),
  /** Equipamentos do cliente que este item atende. Vão para o escopo e chegam escolhidos ao técnico. */ equipamentoIds: zEquipamentoIds.default([]),
});
const proposta = {
  clienteId: zId, contatoId: opc(zId), enderecoId: opc(zId), tipo: z.enum(e.TIPOS_PROPOSTA), validade: opc(zData),
  /** Obrigatório em CONTRATO; proibido em SPOT. */
  contrato: opc(z.strictObject({ mesInicial: zMes, meses: z.int().min(1).max(60) })),
  desconto: opc(zDesconto), itens: z.array(zItemProposta).max(100).default([]), observacao: textoOpc(2000), condicoes: textoOpc(4000),
};
const contratoCoerente = [(p: { tipo: string; contrato: unknown }) => (p.tipo === 'CONTRATO') === (p.contrato != null),
  { path: ['contrato'], message: 'Informe mês inicial e quantidade de meses só em CONTRATO' }] satisfies Regra<{ tipo: string; contrato: unknown }>;
export const zCriarProposta = z.strictObject(proposta).refine(...contratoCoerente);
export const zAtualizarProposta = z.strictObject({ ...versionado, ...proposta }).refine(...contratoCoerente);
export const zEnviarProposta = z.strictObject({ ...versionado, data: zDataPassada.optional() });
export const zAprovarProposta = z.strictObject({ ...versionado, ...confirmavel });
export const zEncerrarContrato = z.strictObject({ ...versionado, /** Cancela este mês e os seguintes que não tiverem execução. */ aPartirDe: zMes, motivo: zMotivo });

/** Dados técnicos do escopo. Modelo em lista: a lista enviada substitui a atual. */
export const zAtualizarEscopo = z.strictObject({
  ...versionado, motivo: zMotivo,
  descricao: textoPatch(2000), observacao: textoPatch(2000), municipioExecucao: textoPatch(120), natureza: z.enum(e.NATUREZAS).optional(),
  grupo: z.enum(e.GRUPOS_SERVICO).optional(), exigeCampo: z.boolean().optional(), exigeArt: z.boolean().optional(),
  dataEnvioEscopo: zDataPassada.optional(), diasPlanejados: z.int().min(0).max(3650).nullable().optional(), previsto: zQuantidades.optional(),
  atividades: zModeloEscopo.shape.atividades.unwrap().optional(), materiais: zModeloEscopo.shape.materiais.unwrap().optional(),
  ferramentas: zModeloEscopo.shape.ferramentas.unwrap().optional(), epis: zModeloEscopo.shape.epis.unwrap().optional(),
  instrumentos: zModeloEscopo.shape.instrumentos.unwrap().optional(), profissionais: zModeloEscopo.shape.profissionais.unwrap().optional(), equipamentoIds: zEquipamentoIds.optional(),
});
export const zValorEscopo = z.strictObject({ ...versionado, valorCentavos: zCentavos, motivo: zMotivo });
export const zPlanejamentoEscopo = z.strictObject({
  ...versionado, material: z.enum(e.MATERIAIS).optional(), /** Números de OS de papel. */ osPapel: z.array(texto(30)).max(30).optional(),
  observacaoPlanejamento: textoPatch(2000),
});
export const zEscopoAvulso = z.strictObject({
  servicoId: zId, descricao: textoOpc(1000), motivo: zMotivo, previsto: opc(zQuantidades), diasPlanejados: opc(z.int().min(0).max(3650)),
  /** Só com escopo_valor:alterar; senão 403. */ valorCentavos: opc(zCentavos),
});
export const zAtualizarOs = z.strictObject({
  ...versionado, contatoId: zId.nullable().optional(), enderecoId: zId.nullable().optional(), observacao: textoPatch(2000),
});

/* ---------- Planejamento ---------- */
const atendimento = {
  escopoIds: idsUnicos.min(1, 'Escolha ao menos um escopo'), responsavelId: zId, auxiliarIds: idsUnicos.default([]), veiculoId: opc(zId),
  dataInicio: zData, dataFim: zData, horaInicio: opc(zHora), horaFim: opc(zHora), observacao: textoOpc(2000),
};
type AgendaDatas = { dataInicio: string; dataFim: string; horaInicio: string | null; horaFim: string | null; responsavelId: string; auxiliarIds: string[] };
const agendaCoerente = (v: AgendaDatas, ctx: z.RefinementCtx) => {
  const erro = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
  if (v.dataFim < v.dataInicio) erro('dataFim', 'O término não pode ser antes do início');
  if (v.dataFim === v.dataInicio && v.horaInicio && v.horaFim && v.horaFim <= v.horaInicio) erro('horaFim', 'A hora final deve ser depois da inicial');
  if (v.auxiliarIds.includes(v.responsavelId)) erro('auxiliarIds', 'O responsável não pode ser também auxiliar');
};
export const zCriarAtendimento = z.strictObject({ osId: zId, ...atendimento, /** Encaminha na mesma operação. */ encaminhar: z.boolean().default(false), ...confirmavel }).superRefine(agendaCoerente);
export const zAtualizarAtendimento = z.strictObject({ ...versionado, ...atendimento, ...confirmavel }).superRefine(agendaCoerente);
export const zEncaminhar = z.strictObject({ ...versionado, ...confirmavel });
export const zLiberacaoTecnica = z.discriminatedUnion('tipo', [
  z.strictObject({ ...versionado, tipo: z.literal('parcial'), documentoIds: idsUnicos.min(1), motivo: textoOpc(500) }),
  /** Total: leva todos os documentos em elaboração. Motivo obrigatório se executado > previsto (422 sem ele). */
  z.strictObject({ ...versionado, tipo: z.literal('total'), data: zDataPassada, motivo: textoOpc(500) }),
]);
export const zConcluirAdministrativo = z.strictObject({ ...versionado, data: zDataPassada, observacao: textoOpc(500) });

/* ---------- Técnico no celular ----------
 * clientRequestId: UUID gerado no aparelho para cada envio. Repetir o mesmo devolve a mesma resposta, sem repetir o efeito.
 */
const envio = { clientRequestId: zId };
const envioVersionado = { ...envio, ...versionado };
/** Aceita rascunho incompleto; o que falta para concluir sai de `pendenciasParaConcluir`. Ids dos itens são gerados no aparelho. */
const dadosEquipamentoCampo = { equipamentoId: opc(zId), nome: textoOpc(200), serie: textoOpc(100), marca: textoOpc(100), modelo: textoOpc(100), patrimonio: textoOpc(100), acessorios: textoOpc(500) };
export const zRegistroCampo = z.strictObject({
  /** Formato antigo, de um só equipamento por visita. Leia com equipamentosDoRegistro. */ equipamento: z.strictObject(dadosEquipamentoCampo),
  /** atendido: null = ainda não respondido. */
  equipamentos: z.array(z.strictObject({ id: zId, ...dadosEquipamentoCampo, atendido: z.boolean().nullable().default(null), observacao: textoOpc(1000) })).max(MAX_EQUIPAMENTOS).default([]),
  relatoCliente: textoOpc(4000),
  tiposServico: z.array(z.enum(e.TIPOS_SERVICO_OS)).max(10).default([]), tipoServicoOutro: textoOpc(200),
  descricao: textoOpc(8000), observacoes: textoOpc(4000),
  checklist: z.array(z.strictObject({ id: zId, concluido: z.boolean(), observacao: textoOpc(500) })).max(500).default([]),
  testes: z.array(z.strictObject({ teste: z.enum(e.TESTES), quantidade: z.int().min(1).max(100_000), outro: textoOpc(200) })).max(100).default([]),
  avarias: z.array(z.strictObject({ id: zId, tipo: z.enum(e.TIPOS_AVARIA), descricao: textoOpc(2000), anexoIds: z.array(zId).max(30).default([]) })).max(100).default([]),
  materiaisUsados: z.array(z.strictObject({ id: zId, descricao: texto(200), quantidadeMilesimos: zMilesimos, unidade: texto(20) })).max(100).default([]),
  executados: z.array(z.strictObject({ escopoId: zId, ...zQuantidades.shape })).max(50).default([]),
});
export const zSalvarRegistro = z.strictObject({ ...envioVersionado, registro: zRegistroCampo });
/** `em` = horário que vale. Se diferente de `emAparelho` em mais de 1 minuto, exige motivoCorrecao. */
const momento = { em: zInstante, emAparelho: zInstante, motivoCorrecao: textoOpc(500) };
const horarioCoerente = [(v: { em: string; emAparelho: string; motivoCorrecao: string | null }) =>
  Math.abs(Date.parse(v.em) - Date.parse(v.emAparelho)) <= 60_000 || (v.motivoCorrecao?.length ?? 0) >= 5,
  { path: ['motivoCorrecao'], message: 'Explique a correção do horário' }] satisfies Regra<{ em: string; emAparelho: string; motivoCorrecao: string | null }>;
export const zMomentoCampo = z.strictObject({ ...envioVersionado, ...momento }).refine(...horarioCoerente);
export const zPausar = z.strictObject({ ...envioVersionado, ...momento, motivo: zMotivo }).refine(...horarioCoerente);
export const zNaoRealizado = z.strictObject({ ...envioVersionado, motivo: zMotivo });
export const zOcorrencia = z.strictObject({ ...envio, tipo: z.enum(e.TIPOS_OCORRENCIA), texto: texto(2000), em: zInstante });
export const zFotoCampo = z.strictObject({
  ...envio, /** Id do anexo, gerado no aparelho, para o registro já poder apontar para ele. */ id: zId,
  finalidade: z.enum(['foto', 'checklist', 'avaria', 'comprovante']), legenda: textoOpc(300), tiradaEm: opc(zInstante),
  /** Item do checklist, quando finalidade = checklist. */ checklistId: opc(zId),
});
const zHoras = z.strictObject({ id: zId, inicio: zInstante, fim: zInstante }).refine((h) => Date.parse(h.fim) > Date.parse(h.inicio), { path: ['fim'], message: 'O fim deve ser depois do início' });
const zDeslocamento = z.strictObject({ id: zId, data: zData, veiculoId: opc(zId), kmInicialMetros: z.int().min(0), kmFinalMetros: z.int().min(0), observacao: textoOpc(300) })
  .refine((d) => d.kmFinalMetros >= d.kmInicialMetros, { path: ['kmFinalMetros'], message: 'Km final menor que o inicial' });
const zDespesa = z.strictObject({
  id: zId, data: zData, categoria: z.enum(e.CATEGORIAS_DESPESA), valorDespesaCentavos: zCentavos.min(1), descricao: textoOpc(300), fornecedor: textoOpc(200),
  fornecedorCnpj: documentoOpc(zCnpj), documentoNumero: textoOpc(60), formaPagamento: z.enum(e.FORMAS_PAGAMENTO), comprovanteId: opc(zId),
  justificativaSemComprovante: textoOpc(300),
}).refine((d) => d.comprovanteId || d.justificativaSemComprovante, { path: ['comprovanteId'], message: 'Anexe o comprovante ou justifique a falta' });
/** Conjunto de UM profissional no atendimento: a lista enviada substitui a dele. `versao` é a do conjunto (0 = ainda não existe). */
const apontamento = {
  profissionalId: zId, ...versionado, horas: z.array(zHoras).max(200).default([]),
  deslocamentos: z.array(zDeslocamento).max(100).default([]), despesas: z.array(zDespesa).max(100).default([]),
};
export const zApontamentoCampo = z.strictObject({ ...envio, ...apontamento });
export const zCorrigirApontamento = z.strictObject({ ...apontamento, motivo: zMotivo });
const zPng = z.string().max(400_000, 'Assinatura grande demais').regex(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/, 'Assinatura inválida');
/** `versao` = versão do atendimento que a pessoa viu ao assinar. */
export const zAssinatura = z.strictObject({
  ...envioVersionado, papel: z.enum(['tecnico', 'cliente']), nome: texto(120), cargo: textoOpc(100), documento: textoOpc(30),
  imagemPng: zPng, emAparelho: zInstante, offline: z.boolean(), textoAceiteVersao: z.int().min(1),
});
export const zDispensarAssinatura = z.strictObject({ ...envioVersionado, tipo: z.enum(e.DISPENSAS_ASSINATURA), observacao: texto(500, 5) });

/* ---------- Suporte ---------- */
const zArt = z.strictObject({
  numero: texto(40), uf: z.enum(e.UFS), tipo: z.enum(e.TIPOS_ART), profissional: texto(120), registroProfissional: textoOpc(40),
  dataRegistro: opc(zData), dataInicio: opc(zData), dataTermino: opc(zData), dataBaixa: opc(zData), situacao: z.enum(e.SITUACOES_ART),
});
const documento = {
  numero: textoOpc(60), titulo: textoOpc(200), quantidade: z.int().min(1, 'A quantidade mínima é 1').max(100_000), sensivel: z.boolean().default(false),
  /** Obrigatório se tipo = art; proibido nos demais. */ art: opc(zArt),
};
const artCoerente = [(d: { tipo: string; art: unknown }) => (d.tipo === 'art') === (d.art != null), { path: ['art'], message: 'Dados da ART só para o tipo ART' }] satisfies Regra<{ tipo: string; art: unknown }>;
export const zRegistrarDocumento = z.strictObject({ tipo: z.enum(e.TIPOS_DOCUMENTO), ...documento, /** Obrigatório para o técnico. */ atendimentoId: opc(zId) }).refine(...artCoerente);
export const zAtualizarDocumento = z.strictObject({ ...versionado, ...documento });
export const zArquivoDocumento = z.strictObject({ ...versionado, /** Obrigatório a partir da 2ª revisão. */ motivo: textoOpc(500) });
export const zCorrigirDocumento = z.strictObject({ ...versionado, motivo: zMotivo, quantidade: z.int().min(1).max(100_000).optional() });
export const zIniciarRevisao = z.strictObject({ ...versionado, /** Padrão: usuário logado. */ responsavelId: zId.optional(), data: zDataPassada.optional() });
export const zPendenciaDocumento = z.strictObject({ ...versionado, destino: z.enum(e.DESTINOS_PENDENCIA), motivo: zMotivo });
export const zLiberarDocumento = z.strictObject({ ...versionado, data: zDataPassada.optional() });
export const zEnvioCliente = z.strictObject({ documentoIds: idsUnicos.min(1), data: zDataPassada });
export const zEnvioControladoria = z.strictObject({ ...versionado, data: zDataPassada, observacao: textoOpc(500), ...confirmavel });

/* ---------- Controladoria ---------- */
export const zDevolucaoSuporte = z.strictObject({ ...versionado, data: zDataPassada, observacao: textoOpc(500) });
const nota = {
  /** Padrão na tela: CNPJ da configuração. */ emitenteCnpj: zCnpj, tipo: z.enum(e.TIPOS_NOTA), numero: texto(30), serie: z.string().trim().max(10).default(''),
  dataEmissao: zDataPassada, clienteId: zId, municipioEmissor: textoOpc(120), chaveAcesso: textoOpc(100),
  valorBrutoCentavos: zCentavos.min(1), valorIbsCentavos: opc(zCentavos), valorCbsCentavos: opc(zCentavos),
  retencoes: z.array(z.strictObject({ tributo: z.enum(e.TRIBUTOS), descricao: textoOpc(60), baseCentavos: opc(zCentavos), aliquotaBp: opc(zBp), valorCentavos: zCentavos })).max(20).default([]),
  alocacoes: z.array(z.strictObject({ escopoId: zId, valorCentavos: zCentavos })).min(1, 'Escolha ao menos um escopo').max(100), observacao: textoOpc(1000),
};
const somaFecha = [(n: { valorBrutoCentavos: number; alocacoes: { escopoId: string; valorCentavos: number }[] }) =>
  n.alocacoes.reduce((s, a) => s + a.valorCentavos, 0) === n.valorBrutoCentavos && new Set(n.alocacoes.map((a) => a.escopoId)).size === n.alocacoes.length,
  { path: ['alocacoes'], message: 'A soma por escopo deve ser igual ao valor da nota, sem repetir escopo' }] satisfies Regra<{ valorBrutoCentavos: number; alocacoes: { escopoId: string; valorCentavos: number }[] }>;
export const zCriarNota = z.strictObject({ ...nota, ...confirmavel }).refine(...somaFecha);
export const zAtualizarNota = z.strictObject({ ...versionado, ...nota, motivo: zMotivo, ...confirmavel }).refine(...somaFecha);
export const zCancelarNota = z.strictObject({ ...versionado, data: zDataPassada, motivo: zMotivo, notaSubstitutaId: opc(zId) });
export const zTarifa = z.strictObject({
  tipo: z.enum(['hora', 'km']), /** hora: null = padrão de todos sem tarifa própria. km: sempre null. */ profissionalId: opc(zId),
  valorCentavos: zCentavos.min(1), vigenciaInicio: zData,
}).refine((t) => t.tipo === 'hora' || t.profissionalId == null, { path: ['profissionalId'], message: 'Km não tem profissional' });
const zLancamentoCusto = z.strictObject({
  id: opc(zId), tipo: z.enum(e.TIPOS_CUSTO), descricao: texto(200), /** Minutos, metros, milésimos ou 1 (despesa). */ quantidade: z.int().min(1).max(1_000_000_000),
  tarifaCentavos: opc(zCentavos),
});
/** Substitui os lançamentos digitados. Horas, km e despesas realizados vêm dos apontamentos e não entram aqui. */
export const zLancamentosCusto = z.strictObject({
  ...versionado, previstos: z.array(zLancamentoCusto).max(200),
  /** Materiais realizados: inclui os informados pelo técnico (mesmo id), agora com tarifa. */
  materiaisRealizados: z.array(zLancamentoCusto.extend({ tipo: z.literal('material') })).max(200),
});
/** Partes por escopo em Bp; soma 10000. Lista vazia volta ao rateio igual. */
export const zRateioAtendimento = z.strictObject({ ...versionado, partes: z.array(z.strictObject({ escopoId: zId, parteBp: zBp })).max(50) })
  .refine((r) => r.partes.length === 0 || r.partes.reduce((s, p) => s + p.parteBp, 0) === 10_000, { path: ['partes'], message: 'A soma deve ser 100%' });
export const zRecusarDespesa = z.strictObject({ motivo: zMotivo });

/* ---------- Qualidade ---------- */
export const zLancamentoIndicador = z.strictObject({
  valor: z.number().min(0).max(1_000_000).multipleOf(0.1, 'Use no máximo 1 casa decimal'), observacao: textoOpc(500),
  /** Obrigatório quando já existe valor no período (422 sem ele). */ motivo: textoOpc(500), /** null = primeiro lançamento. */ versao: zVersao.nullable(),
});
const zLimite = z.strictObject({ valor: z.number().min(0).max(1_000_000), inclui: z.boolean() });
export const zFaixas = z.strictObject({ sentido: z.enum(['menor', 'maior']), a: zLimite, b: opc(zLimite), c: opc(zLimite) }).superRefine((f, ctx) => {
  const erro = validarFaixas(f);
  if (erro) ctx.addIssue({ code: 'custom', message: erro });
});
export const zNovaFaixa = z.strictObject({ /** Mesmo mês de uma vigência existente a substitui. */ vigenciaInicio: zMes, faixas: zFaixas, aConfirmar: z.boolean().default(false), motivo: zMotivo });
export const zMetaVendas = z.strictObject({ valorCentavos: zCentavos.min(1), motivo: textoOpc(500), versao: zVersao.nullable() });
export const zCodigoIndicador = z.enum(CODIGOS_INDICADOR);

/* ---------- Importador ---------- */
export const zSimularImportacao = z.strictObject({ ano: z.int().min(2025).max(2027) });
/** Une as grafias em um nome. destinoId aponta para cadastro existente; null cria um com `nome`. */
export const zUnificacoes = z.strictObject({ grupos: z.array(z.strictObject({ id: zId, aceito: z.boolean(), nome: texto(200), destinoId: opc(zId), grafias: z.array(z.string()).min(1) })).max(2000) });
