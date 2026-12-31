/**
 * Esquema do banco. Roda igual em PGlite e PostgreSQL 16. Resumo e convenções em docs/06-dados.md.
 * Mudou aqui: `npm run db:generate` e commite a pasta drizzle/. Funções, gatilhos e a visão ficam nas migrações escritas à mão (0000 e 0002).
 */
import {
  type CodigoIndicador, CODIGOS_INDICADOR, type Desconto, type Faixas, type HistoricoCampo, type Importacao, type LinhaImportacao, type MapaImportacao,
  type ModeloEscopo, type ModeloTecnico, type Proposta, type Quantidades, type RegistroCampo,
} from '@rrvm/shared';
import * as e from '@rrvm/shared';
import { type SQL, sql } from 'drizzle-orm';
import {
  type AnyPgColumn, bigint, boolean, check, date, index, integer, jsonb, numeric, pgTable, pgView, primaryKey, text, timestamp, unique, uniqueIndex, uuid,
} from 'drizzle-orm/pg-core';

/* ---------- Blocos comuns ---------- */
const id = () => uuid('id').primaryKey().defaultRandom();
const instante = (nome: string) => timestamp(nome, { withTimezone: true, precision: 3 });
const criadoEm = () => instante('criado_em').notNull().defaultNow();
/** Tabelas editáveis: começam na versão 1; cada gravação soma 1. */
const editavel = () => ({
  criadoEm: criadoEm(),
  atualizadoEm: instante('atualizado_em').notNull().defaultNow().$onUpdate(() => new Date()),
  versao: integer('versao').notNull().default(1),
});
const centavos = (nome: string) => bigint(nome, { mode: 'number' });
const dia = (nome: string) => date(nome, { mode: 'string' });
/** Coluna gerada para busca sem acento nem maiúsculas. Compare com normalizarTexto(q). */
const busca = (nome: string, expr: SQL) => text(nome).notNull().generatedAlwaysAs(expr);

const lista = (v: readonly string[]) => sql.raw(v.map((x) => `'${x.replace(/'/g, "''")}'`).join(', '));
const um = (nome: string, c: AnyPgColumn, valores: readonly string[]) => check(nome, sql`${c} in (${lista(valores)})`);
const naoNegativo = (nome: string, ...cs: AnyPgColumn[]) => check(nome, sql.join(cs.map((c) => sql`coalesce(${c}, 0) >= 0`), sql` and `));
const mesValido = (nome: string, c: AnyPgColumn) => check(nome, sql`${c} ~ '^\\d{4}-(0[1-9]|1[0-2])$'`);

/* ---------- Acesso ---------- */
export const usuarios = pgTable('usuarios', {
  id: id(), nome: text('nome').notNull(), email: text('email').notNull().unique(), /** Ver db/senha.ts. */ senhaHash: text('senha_hash').notNull(),
  trocarSenha: boolean('trocar_senha').notNull().default(true), profissionalId: uuid('profissional_id').unique().references(() => profissionais.id),
  ativo: boolean('ativo').notNull().default(true), ultimoAcesso: instante('ultimo_acesso'), ...editavel(),
}, (t) => [check('usuarios_email_minusculo', sql`${t.email} = lower(${t.email})`)]);

export const usuarioPerfis = pgTable('usuario_perfis', {
  usuarioId: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }), perfil: text('perfil', { enum: e.PERFIS }).notNull(),
}, (t) => [primaryKey({ columns: [t.usuarioId, t.perfil] }), um('usuario_perfis_perfil', t.perfil, e.PERFIS)]);

export const sessoes = pgTable('sessoes', {
  id: id(), /** SHA-256 do token; o token só existe no cookie. */ tokenHash: text('token_hash').notNull().unique(),
  usuarioId: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }),
  criadoEm: criadoEm(), ultimoUsoEm: instante('ultimo_uso_em').notNull().defaultNow(), expiraEm: instante('expira_em').notNull(), ip: text('ip'), navegador: text('navegador'),
}, (t) => [index('sessoes_usuario').on(t.usuarioId), index('sessoes_expira').on(t.expiraEm)]);

export const tentativasLogin = pgTable('tentativas_login', {
  id: id(), email: text('email').notNull(), ip: text('ip'), sucesso: boolean('sucesso').notNull(), em: instante('em').notNull().defaultNow(),
}, (t) => [index('tentativas_login_email').on(t.email, t.em)]);

export const textosAceite = pgTable('textos_aceite', {
  versao: integer('versao').primaryKey(), texto: text('texto').notNull(), autorId: uuid('autor_id').references(() => usuarios.id), criadoEm: criadoEm(),
});

/** Uma linha só (id = 1). Para numerar: select ... for update, use o próximo e some 1, tudo na mesma transação. */
export const configuracoes = pgTable('configuracoes', {
  id: integer('id').primaryKey().default(1), proximoNumeroProposta: integer('proximo_numero_proposta').notNull().default(1), proximoNumeroOs: integer('proximo_numero_os').notNull().default(1),
  razaoSocial: text('razao_social').notNull(), cnpj: text('cnpj'), endereco: text('endereco'), telefone: text('telefone'), email: text('email'),
  textoAceiteVersao: integer('texto_aceite_versao').notNull().references(() => textosAceite.versao), ...editavel(),
}, (t) => [check('configuracoes_unica', sql`${t.id} = 1`), check('configuracoes_numeros', sql`${t.proximoNumeroProposta} > 0 and ${t.proximoNumeroOs} > 0`)]);

export const ACOES_AUDITORIA = ['criar', 'alterar', 'excluir', 'transicao', 'entrar', 'entrar_falhou', 'sair', 'exportar', 'acessar_sensivel'] as const;
/** Só inclusão (gatilho). Nunca grave senha, imagem de assinatura ou token em antes/depois. */
export const auditoria = pgTable('auditoria', {
  id: id(), em: instante('em').notNull().defaultNow(), usuarioId: uuid('usuario_id').references(() => usuarios.id), /** Nome na época. */ usuarioNome: text('usuario_nome'),
  acao: text('acao', { enum: ACOES_AUDITORIA }).notNull(), entidade: text('entidade', { enum: e.ENTIDADES }).notNull(), entidadeId: text('entidade_id'),
  resumo: text('resumo').notNull(), motivo: text('motivo'), antes: jsonb('antes').$type<Record<string, unknown>>(), depois: jsonb('depois').$type<Record<string, unknown>>(), ip: text('ip'),
}, (t) => [
  um('auditoria_acao', t.acao, ACOES_AUDITORIA), um('auditoria_entidade', t.entidade, e.ENTIDADES),
  index('auditoria_em').on(t.em.desc(), t.id), index('auditoria_entidade_id').on(t.entidade, t.entidadeId, t.em), index('auditoria_usuario').on(t.usuarioId, t.em),
]);

export const notificacoes = pgTable('notificacoes', {
  id: id(), usuarioId: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }), tipo: text('tipo', { enum: e.TIPOS_NOTIFICACAO }).notNull(),
  titulo: text('titulo').notNull(), texto: text('texto'), link: text('link'), lidaEm: instante('lida_em'), criadoEm: criadoEm(),
}, (t) => [um('notificacoes_tipo', t.tipo, e.TIPOS_NOTIFICACAO), index('notificacoes_usuario').on(t.usuarioId, t.criadoEm.desc())]);

/** Só respostas de sucesso, gravadas na transação do efeito. Limpar após 30 dias. */
export const requisicoesIdempotentes = pgTable('requisicoes_idempotentes', {
  usuarioId: uuid('usuario_id').notNull().references(() => usuarios.id, { onDelete: 'cascade' }), clientRequestId: uuid('client_request_id').notNull(),
  rota: text('rota').notNull(), resposta: jsonb('resposta').$type<unknown>().notNull(), criadoEm: criadoEm(),
}, (t) => [primaryKey({ columns: [t.usuarioId, t.clientRequestId] }), index('requisicoes_idempotentes_criado').on(t.criadoEm)]);

/* ---------- Cadastros ---------- */
export const clientes = pgTable('clientes', {
  id: id(), razaoSocial: text('razao_social').notNull(), nomeFantasia: text('nome_fantasia'), /** Sem máscara. */ cpfCnpj: text('cpf_cnpj').unique(), observacao: text('observacao'),
  ativo: boolean('ativo').notNull().default(true), importado: boolean('importado').notNull().default(false),
  razaoBusca: busca('razao_busca', sql`sem_acento(razao_social)`), busca: busca('busca', sql`sem_acento(razao_social || ' ' || coalesce(nome_fantasia, '') || ' ' || coalesce(cpf_cnpj, ''))`),
  ...editavel(),
}, (t) => [index('clientes_razao').on(t.razaoBusca), check('clientes_cpf_cnpj', sql`${t.cpfCnpj} ~ '^(\\d{11}|[0-9A-Z]{12}\\d{2})$'`)]);

/** Fora da lista enviada = ativo false (OS antigas ainda apontam para eles). */
export const clienteEnderecos = pgTable('cliente_enderecos', {
  id: id(), clienteId: uuid('cliente_id').notNull().references(() => clientes.id, { onDelete: 'cascade' }), rotulo: text('rotulo'), logradouro: text('logradouro').notNull(),
  numero: text('numero'), complemento: text('complemento'), bairro: text('bairro'), cidade: text('cidade').notNull(), uf: text('uf', { enum: e.UFS }).notNull(), cep: text('cep'),
  principal: boolean('principal').notNull().default(false), ativo: boolean('ativo').notNull().default(true), criadoEm: criadoEm(),
}, (t) => [index('cliente_enderecos_cliente').on(t.clienteId), um('cliente_enderecos_uf', t.uf, e.UFS)]);

export const clienteContatos = pgTable('cliente_contatos', {
  id: id(), clienteId: uuid('cliente_id').notNull().references(() => clientes.id, { onDelete: 'cascade' }), nome: text('nome').notNull(), cargo: text('cargo'), telefone: text('telefone'),
  email: text('email'), principal: boolean('principal').notNull().default(false), ativo: boolean('ativo').notNull().default(true), criadoEm: criadoEm(),
}, (t) => [index('cliente_contatos_cliente').on(t.clienteId)]);

export const equipamentos = pgTable('equipamentos', {
  id: id(), clienteId: uuid('cliente_id').notNull().references(() => clientes.id, { onDelete: 'cascade' }), nome: text('nome').notNull(), serie: text('serie'), marca: text('marca'),
  modelo: text('modelo'), patrimonio: text('patrimonio'), acessorios: text('acessorios'),
  /** null = sem dados de NR-13. */ nr13Tipo: text('nr13_tipo', { enum: e.TIPOS_NR13 }), nr13Categoria: text('nr13_categoria'), nr13Pmta: text('nr13_pmta'), nr13Ano: integer('nr13_ano'),
  nr13FluidoClasse: text('nr13_fluido_classe'), nr13ProximaExterna: dia('nr13_proxima_externa'), nr13ProximaInterna: dia('nr13_proxima_interna'),
  busca: busca('busca', sql`sem_acento(nome || ' ' || coalesce(serie, '') || ' ' || coalesce(marca, '') || ' ' || coalesce(modelo, '') || ' ' || coalesce(patrimonio, ''))`),
  /** Linha digitada em campo que deu origem ao cadastro (registros_campo.registro.equipamentos[].id). */ origemRegistroId: uuid('origem_registro_id'),
  ativo: boolean('ativo').notNull().default(true), ...editavel(),
}, (t) => [
  index('equipamentos_cliente').on(t.clienteId), um('equipamentos_nr13_tipo', t.nr13Tipo, e.TIPOS_NR13),
  check('equipamentos_nr13', sql`${t.nr13Tipo} is not null or num_nonnulls(${t.nr13Categoria}, ${t.nr13Pmta}, ${t.nr13Ano}, ${t.nr13FluidoClasse}, ${t.nr13ProximaExterna}, ${t.nr13ProximaInterna}) = 0`),
]);

export const servicos = pgTable('servicos', {
  id: id(), nome: text('nome').notNull(), nomeBusca: busca('nome_busca', sql`sem_acento(nome)`).unique(),
  /** Nome usado nos mapas em Excel. O importador liga por aqui, mesmo que o serviço seja renomeado. */ nomeMapa: text('nome_mapa').unique(),
  grupo: text('grupo', { enum: e.GRUPOS_SERVICO }).notNull(), natureza: text('natureza', { enum: e.NATUREZAS }).notNull().default('servico'),
  exigeCampo: boolean('exige_campo').notNull(), exigeArt: boolean('exige_art').notNull().default(false), precoPadraoCentavos: centavos('preco_padrao_centavos'),
  modelo: jsonb('modelo').$type<ModeloEscopo>().notNull(), ativo: boolean('ativo').notNull().default(true), ...editavel(),
}, (t) => [um('servicos_grupo', t.grupo, e.GRUPOS_SERVICO), um('servicos_natureza', t.natureza, e.NATUREZAS), naoNegativo('servicos_preco', t.precoPadraoCentavos)]);

export const profissionais = pgTable('profissionais', {
  id: id(), nome: text('nome').notNull(), nomeBusca: busca('nome_busca', sql`sem_acento(nome)`).unique(), funcao: text('funcao'), registro: text('registro'),
  ativo: boolean('ativo').notNull().default(true), importado: boolean('importado').notNull().default(false), ...editavel(),
});

export const veiculos = pgTable('veiculos', {
  id: id(), descricao: text('descricao').notNull(), placa: text('placa').unique(), ativo: boolean('ativo').notNull().default(true), ...editavel(),
});

/* ---------- Comercial ---------- */
const descontoColunas = () => ({ descontoTipo: text('desconto_tipo', { enum: ['percentual', 'valor'] }).$type<Desconto['tipo']>(), descontoValor: centavos('desconto_valor') });
const descontoValido = (nome: string, t: { descontoTipo: AnyPgColumn; descontoValor: AnyPgColumn }) => check(nome,
  sql`num_nonnulls(${t.descontoTipo}, ${t.descontoValor}) in (0, 2) and coalesce(${t.descontoValor}, 0) >= 0 and (${t.descontoTipo} is null or ${t.descontoTipo} = 'valor' or (${t.descontoTipo} = 'percentual' and ${t.descontoValor} <= 10000))`);

export const propostas = pgTable('propostas', {
  id: id(), numero: integer('numero').notNull().unique(), revisao: integer('revisao').notNull().default(1), clienteId: uuid('cliente_id').notNull().references(() => clientes.id),
  contatoId: uuid('contato_id').references(() => clienteContatos.id), enderecoId: uuid('endereco_id').references(() => clienteEnderecos.id),
  tipo: text('tipo', { enum: e.TIPOS_PROPOSTA }).notNull(), estado: text('estado', { enum: e.ESTADOS_PROPOSTA }).notNull().default('rascunho'), validade: dia('validade'),
  contratoMesInicial: text('contrato_mes_inicial'), contratoMeses: integer('contrato_meses'), ...descontoColunas(),
  /** Totais de calcularProposta(), gravados junto com os itens. descontoCentavos soma itens + geral. */
  subtotalCentavos: centavos('subtotal_centavos').notNull().default(0), descontoCentavos: centavos('desconto_centavos').notNull().default(0),
  totalMensalCentavos: centavos('total_mensal_centavos').notNull().default(0), totalCentavos: centavos('total_centavos').notNull().default(0),
  observacao: text('observacao'), condicoes: text('condicoes'), motivo: text('motivo'), enviadaEm: dia('enviada_em'),
  /** Aprovação ou recusa. Não apague ao cancelar. */ decididaEm: instante('decidida_em'), canceladaEm: instante('cancelada_em'),
  autorId: uuid('autor_id').notNull().references(() => usuarios.id), ...editavel(),
}, (t) => [
  um('propostas_tipo', t.tipo, e.TIPOS_PROPOSTA), um('propostas_estado', t.estado, e.ESTADOS_PROPOSTA), descontoValido('propostas_desconto', t),
  check('propostas_contrato', sql`(${t.tipo} = 'CONTRATO' and num_nonnulls(${t.contratoMesInicial}, ${t.contratoMeses}) = 2 and ${t.contratoMeses} between 1 and 60) or (${t.tipo} = 'SPOT' and num_nonnulls(${t.contratoMesInicial}, ${t.contratoMeses}) = 0)`),
  mesValido('propostas_mes', t.contratoMesInicial),
  check('propostas_totais', sql`${t.descontoCentavos} >= 0 and ${t.totalMensalCentavos} = ${t.subtotalCentavos} - ${t.descontoCentavos} and ${t.totalMensalCentavos} >= 0 and ${t.totalCentavos} = ${t.totalMensalCentavos} * coalesce(${t.contratoMeses}, 1)`),
  check('propostas_datas_estado', sql`(${t.estado} not in ('enviada', 'aprovada', 'recusada') or ${t.enviadaEm} is not null) and (${t.estado} not in ('aprovada', 'recusada') or ${t.decididaEm} is not null) and (${t.estado} <> 'cancelada' or ${t.canceladaEm} is not null) and (${t.estado} not in ('recusada', 'cancelada') or ${t.motivo} is not null)`),
  index('propostas_cliente').on(t.clienteId), index('propostas_estado_criado').on(t.estado, t.criadoEm), index('propostas_decidida').on(t.decididaEm),
]);

export const propostaItens = pgTable('proposta_itens', {
  id: id(), propostaId: uuid('proposta_id').notNull().references(() => propostas.id, { onDelete: 'cascade' }), /** 0 = letra A. */ ordem: integer('ordem').notNull(),
  servicoId: uuid('servico_id').notNull().references(() => servicos.id), descricao: text('descricao'), quantidadeMilesimos: centavos('quantidade_milesimos').notNull(),
  unitarioCentavos: centavos('unitario_centavos').notNull(), ...descontoColunas(), natureza: text('natureza', { enum: e.NATUREZAS }).notNull().default('servico'),
  municipioExecucao: text('municipio_execucao'), /** null = usar o do modelo. */ previsto: jsonb('previsto').$type<Quantidades>(), diasPlanejados: integer('dias_planejados'),
  /** null = usar o do serviço. */ escopo: jsonb('escopo').$type<ModeloTecnico>(), motivoEscopo: text('motivo_escopo'),
  /** Do cliente da proposta. Lista, e não tabela: equipamento não é excluído, e a regra confere o cliente. */ equipamentoIds: uuid('equipamento_ids').array().notNull().default([]),
  subtotalCentavos: centavos('subtotal_centavos').notNull(), descontoItemCentavos: centavos('desconto_item_centavos').notNull(),
  descontoRateadoCentavos: centavos('desconto_rateado_centavos').notNull(), liquidoCentavos: centavos('liquido_centavos').notNull(),
}, (t) => [
  index('proposta_itens_proposta').on(t.propostaId, t.ordem), index('proposta_itens_servico').on(t.servicoId), um('proposta_itens_natureza', t.natureza, e.NATUREZAS), descontoValido('proposta_itens_desconto', t),
  check('proposta_itens_valores', sql`${t.quantidadeMilesimos} > 0 and ${t.unitarioCentavos} >= 0 and ${t.descontoItemCentavos} >= 0 and ${t.descontoRateadoCentavos} >= 0 and ${t.liquidoCentavos} >= 0 and ${t.liquidoCentavos} = ${t.subtotalCentavos} - ${t.descontoItemCentavos} - ${t.descontoRateadoCentavos}`),
]);

/** Só inclusão (gatilho): retrato da revisão que foi substituída. */
export const propostaRevisoes = pgTable('proposta_revisoes', {
  id: id(), propostaId: uuid('proposta_id').notNull().references(() => propostas.id), revisao: integer('revisao').notNull(), estado: text('estado', { enum: e.ESTADOS_PROPOSTA }).notNull(),
  totalCentavos: centavos('total_centavos').notNull(), conteudo: jsonb('conteudo').$type<Proposta>().notNull(), autorId: uuid('autor_id').references(() => usuarios.id), criadaEm: instante('criada_em').notNull().defaultNow(),
}, (t) => [unique('proposta_revisoes_unica').on(t.propostaId, t.revisao), um('proposta_revisoes_estado', t.estado, e.ESTADOS_PROPOSTA)]);

export const ordensServico = pgTable('ordens_servico', {
  id: id(), /** Sequencial; na tela, numeroOs(). */ numero: integer('numero').notNull().unique(), /** Número da proposta ou parte numérica do ERP importado. */ codigoBase: text('codigo_base').notNull(),
  clienteId: uuid('cliente_id').notNull().references(() => clientes.id), propostaId: uuid('proposta_id').unique().references(() => propostas.id),
  contatoId: uuid('contato_id').references(() => clienteContatos.id), enderecoId: uuid('endereco_id').references(() => clienteEnderecos.id),
  tipo: text('tipo', { enum: e.TIPOS_PROPOSTA }).notNull(), observacao: text('observacao'), importada: boolean('importada').notNull().default(false), /** Ano do mapa, só nas importadas. */ anoMapa: integer('ano_mapa'), ...editavel(),
}, (t) => [
  um('ordens_servico_tipo', t.tipo, e.TIPOS_PROPOSTA), index('ordens_servico_cliente').on(t.clienteId), index('ordens_servico_base').on(t.codigoBase),
  check('ordens_servico_importada', sql`${t.importada} = (${t.anoMapa} is not null)`),
]);

export const escopos = pgTable('escopos', {
  id: id(), osId: uuid('os_id').notNull().references(() => ordensServico.id), propostaItemId: uuid('proposta_item_id').references(() => propostaItens.id),
  codigo: text('codigo').notNull(), ano: integer('ano').notNull(), /** 0 = A. Próxima letra livre = maior + 1 na OS. */ indice: integer('indice').notNull().default(0),
  servicoId: uuid('servico_id').notNull().references(() => servicos.id), grupo: text('grupo', { enum: e.GRUPOS_SERVICO }).notNull(), natureza: text('natureza', { enum: e.NATUREZAS }).notNull().default('servico'),
  exigeCampo: boolean('exige_campo').notNull(), exigeArt: boolean('exige_art').notNull().default(false), descricao: text('descricao'), municipioExecucao: text('municipio_execucao'),
  mesReferencia: text('mes_referencia'), dataEnvioEscopo: dia('data_envio_escopo'), diasPlanejados: integer('dias_planejados'),
  previstoRelatorio: integer('previsto_relatorio'), previstoCertificado: integer('previsto_certificado'), previstoLaudo: integer('previsto_laudo'), previstoArt: integer('previsto_art'),
  atividades: jsonb('atividades').$type<ModeloEscopo['atividades']>().notNull().default([]), materiais: jsonb('materiais').$type<ModeloEscopo['materiais']>().notNull().default([]),
  ferramentas: jsonb('ferramentas').$type<string[]>().notNull().default([]), epis: jsonb('epis').$type<string[]>().notNull().default([]), instrumentos: jsonb('instrumentos').$type<string[]>().notNull().default([]),
  profissionais: jsonb('profissionais').$type<ModeloEscopo['profissionais']>().notNull().default([]),
  /** null = valor não informado (importado). */ valorCentavos: centavos('valor_centavos'),
  /** Copiados do item na aprovação; o Planejamento pode mudar. */ equipamentoIds: uuid('equipamento_ids').array().notNull().default([]),
  observacao: text('observacao'), observacaoPlanejamento: text('observacao_planejamento'), motivoAvulso: text('motivo_avulso'),
  material: text('material', { enum: e.MATERIAIS }).notNull().default('nao_aplicavel'),
  /** Liberação técnica total. */ dataLiberacao: dia('data_liberacao'), conclusaoAdministrativa: dia('conclusao_administrativa'),
  envioControladoria: dia('envio_controladoria'), devolucaoSuporte: dia('devolucao_suporte'),
  encerramentoFaturamentoEm: instante('encerramento_faturamento_em'), encerramentoFaturamentoMotivo: text('encerramento_faturamento_motivo'), encerramentoFaturamentoPor: uuid('encerramento_faturamento_por').references(() => usuarios.id),
  canceladoEm: instante('cancelado_em'), canceladoMotivo: text('cancelado_motivo'), canceladoPor: uuid('cancelado_por').references(() => usuarios.id),
  importado: boolean('importado').notNull().default(false),
  /** Do importador: conteúdo gravado e versão que ele deixou. Versão diferente = alguém editou, e a planilha não sobrescreve. */ importacaoHash: text('importacao_hash'), importacaoVersao: integer('importacao_versao'),
  /** Versão do conjunto de custos (CustoEscopo.versao). */ custosVersao: integer('custos_versao').notNull().default(1), ...editavel(),
}, (t) => [
  unique('escopos_codigo_ano').on(t.codigo, t.ano), um('escopos_grupo', t.grupo, e.GRUPOS_SERVICO), um('escopos_natureza', t.natureza, e.NATUREZAS), um('escopos_material', t.material, e.MATERIAIS),
  mesValido('escopos_mes', t.mesReferencia), naoNegativo('escopos_quantidades', t.previstoRelatorio, t.previstoCertificado, t.previstoLaudo, t.previstoArt, t.valorCentavos, t.diasPlanejados),
  check('escopos_cancelamento', sql`(${t.canceladoEm} is null) = (${t.canceladoMotivo} is null)`),
  check('escopos_encerramento', sql`(${t.encerramentoFaturamentoEm} is null) = (${t.encerramentoFaturamentoMotivo} is null)`),
  check('escopos_administrativo', sql`${t.conclusaoAdministrativa} is null or not ${t.exigeCampo}`),
  index('escopos_os').on(t.osId), index('escopos_servico').on(t.servicoId), index('escopos_item').on(t.propostaItemId), index('escopos_envio').on(t.dataEnvioEscopo), index('escopos_liberacao').on(t.dataLiberacao), index('escopos_controladoria').on(t.envioControladoria),
  index('escopos_equipamentos').using('gin', t.equipamentoIds),
]);

/** Números de OS de papel: N:N com escopo. */
export const escopoOsPapel = pgTable('escopo_os_papel', {
  escopoId: uuid('escopo_id').notNull().references(() => escopos.id, { onDelete: 'cascade' }), numero: text('numero').notNull(),
}, (t) => [primaryKey({ columns: [t.escopoId, t.numero] }), index('escopo_os_papel_numero').on(t.numero)]);

/** Só inclusão (gatilho). */
export const escopoHistorico = pgTable('escopo_historico', {
  id: id(), escopoId: uuid('escopo_id').notNull().references(() => escopos.id), em: instante('em').notNull().defaultNow(), autorId: uuid('autor_id').references(() => usuarios.id),
  motivo: text('motivo'), alteracoes: jsonb('alteracoes').$type<HistoricoCampo['alteracoes']>().notNull(),
}, (t) => [index('escopo_historico_escopo').on(t.escopoId, t.em)]);

/* ---------- Campo ---------- */
export const atendimentos = pgTable('atendimentos', {
  id: id(), osId: uuid('os_id').notNull().references(() => ordensServico.id), estado: text('estado', { enum: e.ESTADOS_ATENDIMENTO }).notNull().default('agendado'),
  veiculoId: uuid('veiculo_id').references(() => veiculos.id), dataInicio: dia('data_inicio').notNull(), dataFim: dia('data_fim').notNull(), /** HH:MM */ horaInicio: text('hora_inicio'), horaFim: text('hora_fim'),
  observacao: text('observacao'), /** De cancelado ou não realizado. */ motivo: text('motivo'), inicioReal: instante('inicio_real'), terminoReal: instante('termino_real'),
  /** Sobe ao reabrir. */ revisao: integer('revisao').notNull().default(1), motivoReabertura: text('motivo_reabertura'),
  dispensaTipo: text('dispensa_tipo', { enum: e.DISPENSAS_ASSINATURA }), dispensaObservacao: text('dispensa_observacao'), dispensaEm: instante('dispensa_em'), dispensaPor: uuid('dispensa_por').references(() => usuarios.id),
  /** Rateio de custo entre escopos (atendimento_escopos.parte_bp). */ rateioManual: boolean('rateio_manual').notNull().default(false), rateioVersao: integer('rateio_versao').notNull().default(1),
  importado: boolean('importado').notNull().default(false), criadoPor: uuid('criado_por').references(() => usuarios.id), ...editavel(),
}, (t) => [
  um('atendimentos_estado', t.estado, e.ESTADOS_ATENDIMENTO), um('atendimentos_dispensa_tipo', t.dispensaTipo, e.DISPENSAS_ASSINATURA),
  check('atendimentos_datas', sql`${t.dataFim} >= ${t.dataInicio} and (${t.terminoReal} is null or ${t.terminoReal} >= ${t.inicioReal})`),
  check('atendimentos_horas', sql`coalesce(${t.horaInicio}, '00:00') ~ '^([01]\\d|2[0-3]):[0-5]\\d$' and coalesce(${t.horaFim}, '00:00') ~ '^([01]\\d|2[0-3]):[0-5]\\d$'`),
  check('atendimentos_estado_datas', sql`(${t.estado} not in ('em_andamento', 'pausado', 'concluido') or ${t.inicioReal} is not null) and (${t.estado} <> 'concluido' or ${t.terminoReal} is not null) and (${t.estado} not in ('nao_realizado', 'cancelado') or ${t.motivo} is not null)`),
  check('atendimentos_dispensa', sql`num_nonnulls(${t.dispensaTipo}, ${t.dispensaObservacao}, ${t.dispensaEm}) in (0, 3)`),
  index('atendimentos_os').on(t.osId), index('atendimentos_periodo').on(t.dataInicio, t.dataFim), index('atendimentos_estado_idx').on(t.estado), index('atendimentos_veiculo').on(t.veiculoId, t.dataInicio),
]);

/** Responsável e auxiliares. Um só responsável por atendimento (índice único). */
export const atendimentoEquipe = pgTable('atendimento_equipe', {
  atendimentoId: uuid('atendimento_id').notNull().references(() => atendimentos.id, { onDelete: 'cascade' }), profissionalId: uuid('profissional_id').notNull().references(() => profissionais.id),
  papel: text('papel', { enum: ['responsavel', 'auxiliar'] }).notNull(),
}, (t) => [
  primaryKey({ columns: [t.atendimentoId, t.profissionalId] }), um('atendimento_equipe_papel', t.papel, ['responsavel', 'auxiliar']),
  uniqueIndex('atendimento_equipe_responsavel').on(t.atendimentoId).where(sql`papel = 'responsavel'`), index('atendimento_equipe_profissional').on(t.profissionalId),
]);

/** Gatilho: o escopo tem de ser da mesma OS do atendimento. Executado é preenchido ao concluir. */
export const atendimentoEscopos = pgTable('atendimento_escopos', {
  atendimentoId: uuid('atendimento_id').notNull().references(() => atendimentos.id, { onDelete: 'cascade' }), escopoId: uuid('escopo_id').notNull().references(() => escopos.id),
  executadoRelatorio: integer('executado_relatorio'), executadoCertificado: integer('executado_certificado'), executadoLaudo: integer('executado_laudo'), executadoArt: integer('executado_art'),
  /** null = rateio igual. */ parteBp: integer('parte_bp'),
}, (t) => [
  primaryKey({ columns: [t.atendimentoId, t.escopoId] }), index('atendimento_escopos_escopo').on(t.escopoId),
  naoNegativo('atendimento_escopos_executado', t.executadoRelatorio, t.executadoCertificado, t.executadoLaudo, t.executadoArt), check('atendimento_escopos_parte', sql`${t.parteBp} between 0 and 10000`),
]);

/** Definição dos itens; o que foi marcado fica em registros_campo.registro.checklist. */
export const atendimentoChecklist = pgTable('atendimento_checklist', {
  id: id(), atendimentoId: uuid('atendimento_id').notNull().references(() => atendimentos.id, { onDelete: 'cascade' }), escopoId: uuid('escopo_id').notNull().references(() => escopos.id),
  ordem: integer('ordem').notNull(), texto: text('texto').notNull(), obrigatoria: boolean('obrigatoria').notNull().default(true),
}, (t) => [index('atendimento_checklist_atendimento').on(t.atendimentoId, t.ordem)]);

export const atendimentoPausas = pgTable('atendimento_pausas', {
  id: id(), atendimentoId: uuid('atendimento_id').notNull().references(() => atendimentos.id, { onDelete: 'cascade' }), inicio: instante('inicio').notNull(), fim: instante('fim'), motivo: text('motivo').notNull(),
}, (t) => [
  check('atendimento_pausas_ordem', sql`${t.fim} is null or ${t.fim} >= ${t.inicio}`), index('atendimento_pausas_atendimento').on(t.atendimentoId),
  uniqueIndex('atendimento_pausas_aberta').on(t.atendimentoId).where(sql`fim is null`),
]);

export const registrosCampo = pgTable('registros_campo', {
  atendimentoId: uuid('atendimento_id').primaryKey().references(() => atendimentos.id, { onDelete: 'cascade' }), registro: jsonb('registro').$type<RegistroCampo>().notNull(),
  atualizadoEm: instante('atualizado_em').notNull().defaultNow().$onUpdate(() => new Date()), atualizadoPor: uuid('atualizado_por').references(() => usuarios.id),
});

export const ocorrencias = pgTable('ocorrencias', {
  id: id(), atendimentoId: uuid('atendimento_id').notNull().references(() => atendimentos.id), tipo: text('tipo', { enum: e.TIPOS_OCORRENCIA }).notNull(), texto: text('texto').notNull(),
  em: instante('em').notNull(), autorId: uuid('autor_id').notNull().references(() => usuarios.id), criadoEm: criadoEm(),
}, (t) => [um('ocorrencias_tipo', t.tipo, e.TIPOS_OCORRENCIA), index('ocorrencias_atendimento').on(t.atendimentoId), index('ocorrencias_em').on(t.em)]);

/** Conjunto de um profissional no atendimento. Sem linha = versão 0. */
export const apontamentos = pgTable('apontamentos', {
  id: id(), atendimentoId: uuid('atendimento_id').notNull().references(() => atendimentos.id), profissionalId: uuid('profissional_id').notNull().references(() => profissionais.id), ...editavel(),
}, (t) => [unique('apontamentos_unico').on(t.atendimentoId, t.profissionalId), index('apontamentos_profissional').on(t.profissionalId)]);

export const apontamentoHoras = pgTable('apontamento_horas', {
  id: id(), apontamentoId: uuid('apontamento_id').notNull().references(() => apontamentos.id, { onDelete: 'cascade' }), inicio: instante('inicio').notNull(), fim: instante('fim').notNull(),
  /** Copiada da vigente na data; null = falta tarifa (nunca zero). */ tarifaCentavos: centavos('tarifa_centavos'),
}, (t) => [check('apontamento_horas_ordem', sql`${t.fim} > ${t.inicio}`), index('apontamento_horas_apontamento').on(t.apontamentoId), naoNegativo('apontamento_horas_tarifa', t.tarifaCentavos)]);

export const deslocamentos = pgTable('deslocamentos', {
  id: id(), apontamentoId: uuid('apontamento_id').notNull().references(() => apontamentos.id, { onDelete: 'cascade' }), data: dia('data').notNull(), veiculoId: uuid('veiculo_id').references(() => veiculos.id),
  kmInicialMetros: centavos('km_inicial_metros').notNull(), kmFinalMetros: centavos('km_final_metros').notNull(), observacao: text('observacao'), tarifaCentavos: centavos('tarifa_centavos'),
}, (t) => [check('deslocamentos_km', sql`${t.kmInicialMetros} >= 0 and ${t.kmFinalMetros} >= ${t.kmInicialMetros}`), index('deslocamentos_apontamento').on(t.apontamentoId), naoNegativo('deslocamentos_tarifa', t.tarifaCentavos)]);

export const despesas = pgTable('despesas', {
  id: id(), apontamentoId: uuid('apontamento_id').notNull().references(() => apontamentos.id, { onDelete: 'cascade' }), data: dia('data').notNull(), categoria: text('categoria', { enum: e.CATEGORIAS_DESPESA }).notNull(),
  valorCentavos: centavos('valor_centavos').notNull(), descricao: text('descricao'), fornecedor: text('fornecedor'), fornecedorCnpj: text('fornecedor_cnpj'), documentoNumero: text('documento_numero'),
  formaPagamento: text('forma_pagamento', { enum: e.FORMAS_PAGAMENTO }).notNull(), comprovanteId: uuid('comprovante_id').references(() => anexos.id), justificativaSemComprovante: text('justificativa_sem_comprovante'),
  situacao: text('situacao', { enum: e.SITUACOES_DESPESA }).notNull().default('pendente'), motivoRecusa: text('motivo_recusa'), decididaPor: uuid('decidida_por').references(() => usuarios.id), decididaEm: instante('decidida_em'),
}, (t) => [
  um('despesas_categoria', t.categoria, e.CATEGORIAS_DESPESA), um('despesas_forma', t.formaPagamento, e.FORMAS_PAGAMENTO), um('despesas_situacao', t.situacao, e.SITUACOES_DESPESA),
  check('despesas_valor', sql`${t.valorCentavos} > 0`), check('despesas_comprovante', sql`num_nonnulls(${t.comprovanteId}, ${t.justificativaSemComprovante}) >= 1`),
  check('despesas_recusa', sql`(${t.situacao} = 'recusada') = (${t.motivoRecusa} is not null)`), index('despesas_apontamento').on(t.apontamentoId), index('despesas_situacao_data').on(t.situacao, t.data),
]);

/** Substituir = marcar substituida_em e incluir outra. Gatilho impede mudar o resto e apagar. Válida = conteudo_sha256 igual ao do registro atual. */
export const assinaturas = pgTable('assinaturas', {
  id: id(), atendimentoId: uuid('atendimento_id').notNull().references(() => atendimentos.id), revisao: integer('revisao').notNull(), papel: text('papel', { enum: ['tecnico', 'cliente'] }).notNull(),
  nome: text('nome').notNull(), cargo: text('cargo'), documento: text('documento'), /** Imagem PNG (finalidade assinatura). */ anexoId: uuid('anexo_id').notNull().references(() => anexos.id),
  colhidaPor: uuid('colhida_por').notNull().references(() => usuarios.id), emAparelho: instante('em_aparelho').notNull(), emServidor: instante('em_servidor').notNull().defaultNow(), offline: boolean('offline').notNull(),
  textoAceiteVersao: integer('texto_aceite_versao').notNull().references(() => textosAceite.versao), /** Do registro e das fotos ao assinar. */ conteudoSha256: text('conteudo_sha256').notNull(),
  ip: text('ip'), navegador: text('navegador'), substituidaEm: instante('substituida_em'),
}, (t) => [um('assinaturas_papel', t.papel, ['tecnico', 'cliente']), uniqueIndex('assinaturas_atual').on(t.atendimentoId, t.revisao, t.papel).where(sql`substituida_em is null`)]);

/** Só inclusão (gatilho). `conteudo` é o texto exato sobre o qual o SHA-256 foi calculado. */
export const retratos = pgTable('retratos', {
  id: id(), atendimentoId: uuid('atendimento_id').notNull().references(() => atendimentos.id), revisao: integer('revisao').notNull(), conteudo: text('conteudo').notNull(), sha256: text('sha256').notNull(),
  motivoReabertura: text('motivo_reabertura'), autorId: uuid('autor_id').notNull().references(() => usuarios.id), criadoEm: criadoEm(),
}, (t) => [unique('retratos_unico').on(t.atendimentoId, t.revisao), check('retratos_sha256', sql`${t.sha256} = encode(sha256(convert_to(${t.conteudo}, 'UTF8')), 'hex')`)]);

/** "assinatura" só existe no banco: não aparece nas listas de anexos da API. */
export const FINALIDADES_ANEXO_BANCO = [...e.FINALIDADES_ANEXO, 'assinatura'] as const;
/** Arquivos ficam em DATA_DIR/anexos/<caminho>. Exatamente um dono. */
export const anexos = pgTable('anexos', {
  id: id(), finalidade: text('finalidade', { enum: FINALIDADES_ANEXO_BANCO }).notNull(), nome: text('nome').notNull(), tipo: text('tipo').notNull(), tamanho: integer('tamanho').notNull(), sha256: text('sha256').notNull(),
  caminho: text('caminho').notNull().unique(), legenda: text('legenda'), tiradaEm: instante('tirada_em'), checklistId: uuid('checklist_id').references(() => atendimentoChecklist.id, { onDelete: 'set null' }),
  atendimentoId: uuid('atendimento_id').references(() => atendimentos.id), documentoId: uuid('documento_id').references(() => documentos.id), notaId: uuid('nota_id').references(() => notas.id),
  enviadoPor: uuid('enviado_por').notNull().references(() => usuarios.id), criadoEm: criadoEm(), /** Foto removida ou anexo de nota substituído. */ removidoEm: instante('removido_em'),
}, (t) => [
  um('anexos_finalidade', t.finalidade, FINALIDADES_ANEXO_BANCO), check('anexos_dono', sql`num_nonnulls(${t.atendimentoId}, ${t.documentoId}, ${t.notaId}) = 1`), check('anexos_tamanho', sql`${t.tamanho} > 0`),
  index('anexos_atendimento').on(t.atendimentoId), index('anexos_documento').on(t.documentoId), index('anexos_nota').on(t.notaId),
]);

/* ---------- Suporte ---------- */
export const documentos = pgTable('documentos', {
  id: id(), escopoId: uuid('escopo_id').notNull().references(() => escopos.id), atendimentoId: uuid('atendimento_id').references(() => atendimentos.id), tipo: text('tipo', { enum: e.TIPOS_DOCUMENTO }).notNull(),
  numero: text('numero'), titulo: text('titulo'), quantidade: integer('quantidade').notNull(), estado: text('estado', { enum: e.ESTADOS_DOCUMENTO }).notNull().default('em_elaboracao'), sensivel: boolean('sensivel').notNull().default(false),
  /** 0 = ainda sem arquivo. */ revisaoAtual: integer('revisao_atual').notNull().default(0), responsavelRevisaoId: uuid('responsavel_revisao_id').references(() => usuarios.id),
  inicioRevisao: dia('inicio_revisao'), terminoRevisao: dia('termino_revisao'),
  /** Primeiras datas: reabrir não as limpa. */ liberacaoTecnicaEm: dia('liberacao_tecnica_em'), liberadoEm: dia('liberado_em'), enviadoClienteEm: dia('enviado_cliente_em'),
  motivoCancelamento: text('motivo_cancelamento'), importado: boolean('importado').notNull().default(false), criadoPor: uuid('criado_por').references(() => usuarios.id), ...editavel(),
}, (t) => [
  um('documentos_tipo', t.tipo, e.TIPOS_DOCUMENTO), um('documentos_estado', t.estado, e.ESTADOS_DOCUMENTO), check('documentos_quantidade', sql`${t.quantidade} > 0`),
  check('documentos_revisao_datas', sql`${t.terminoRevisao} is null or ${t.inicioRevisao} is null or ${t.terminoRevisao} >= ${t.inicioRevisao}`),
  check('documentos_datas_estado', sql`(${t.estado} not in ('aguardando_revisao', 'em_revisao', 'pendente', 'liberado', 'enviado') or ${t.liberacaoTecnicaEm} is not null) and (${t.estado} not in ('liberado', 'enviado') or ${t.liberadoEm} is not null) and (${t.estado} <> 'enviado' or ${t.enviadoClienteEm} is not null) and (${t.estado} <> 'cancelado' or ${t.motivoCancelamento} is not null)`),
  index('documentos_escopo').on(t.escopoId), index('documentos_estado_idx').on(t.estado), index('documentos_atendimento').on(t.atendimentoId), index('documentos_tecnica').on(t.liberacaoTecnicaEm), index('documentos_liberado').on(t.liberadoEm),
]);

/** Gatilho: nunca é apagada e, depois de liberada, não muda. */
export const documentoRevisoes = pgTable('documento_revisoes', {
  id: id(), documentoId: uuid('documento_id').notNull().references(() => documentos.id), revisao: integer('revisao').notNull(), anexoId: uuid('anexo_id').notNull().unique().references(() => anexos.id),
  motivo: text('motivo'), autorId: uuid('autor_id').notNull().references(() => usuarios.id), criadaEm: instante('criada_em').notNull().defaultNow(), liberadaEm: instante('liberada_em'),
}, (t) => [unique('documento_revisoes_unica').on(t.documentoId, t.revisao)]);

export const documentoPendencias = pgTable('documento_pendencias', {
  id: id(), documentoId: uuid('documento_id').notNull().references(() => documentos.id), motivo: text('motivo').notNull(), destino: text('destino', { enum: e.DESTINOS_PENDENCIA }).notNull(),
  abertaEm: instante('aberta_em').notNull().defaultNow(), autorId: uuid('autor_id').notNull().references(() => usuarios.id), resolvidaEm: instante('resolvida_em'), resolvidaPor: uuid('resolvida_por').references(() => usuarios.id),
}, (t) => [um('documento_pendencias_destino', t.destino, e.DESTINOS_PENDENCIA), index('documento_pendencias_documento').on(t.documentoId), uniqueIndex('documento_pendencias_aberta').on(t.documentoId).where(sql`resolvida_em is null`)]);

export const arts = pgTable('arts', {
  documentoId: uuid('documento_id').primaryKey().references(() => documentos.id), numero: text('numero').notNull(), uf: text('uf', { enum: e.UFS }).notNull(), tipo: text('tipo', { enum: e.TIPOS_ART }).notNull(),
  profissional: text('profissional').notNull(), registroProfissional: text('registro_profissional'), dataRegistro: dia('data_registro'), dataInicio: dia('data_inicio'), dataTermino: dia('data_termino'), dataBaixa: dia('data_baixa'),
  situacao: text('situacao', { enum: e.SITUACOES_ART }).notNull(),
}, (t) => [um('arts_uf', t.uf, e.UFS), um('arts_tipo', t.tipo, e.TIPOS_ART), um('arts_situacao', t.situacao, e.SITUACOES_ART)]);

/* ---------- Controladoria ---------- */
export const notas = pgTable('notas', {
  id: id(), /** null só na importada. */ emitenteCnpj: text('emitente_cnpj'), tipo: text('tipo', { enum: e.TIPOS_NOTA }).notNull(), serie: text('serie').notNull().default(''), numero: text('numero').notNull(),
  dataEmissao: dia('data_emissao').notNull(), clienteId: uuid('cliente_id').notNull().references(() => clientes.id), municipioEmissor: text('municipio_emissor'), chaveAcesso: text('chave_acesso'),
  valorBrutoCentavos: centavos('valor_bruto_centavos'), valorIbsCentavos: centavos('valor_ibs_centavos'), valorCbsCentavos: centavos('valor_cbs_centavos'), observacao: text('observacao'),
  status: text('status', { enum: e.STATUS_NOTA }).notNull().default('valida'), canceladaEm: dia('cancelada_em'), canceladaMotivo: text('cancelada_motivo'), canceladaPor: uuid('cancelada_por').references(() => usuarios.id),
  notaSubstitutaId: uuid('nota_substituta_id').references((): AnyPgColumn => notas.id), importada: boolean('importada').notNull().default(false), ...editavel(),
}, (t) => [
  um('notas_tipo', t.tipo, e.TIPOS_NOTA), um('notas_status', t.status, e.STATUS_NOTA), unique('notas_numero_unico').on(t.emitenteCnpj, t.tipo, t.serie, t.numero).nullsNotDistinct(),
  check('notas_importada', sql`${t.importada} or (${t.emitenteCnpj} is not null and ${t.valorBrutoCentavos} is not null)`), check('notas_valor', sql`coalesce(${t.valorBrutoCentavos}, 1) > 0`),
  check('notas_cancelamento', sql`(${t.status} = 'cancelada') = (${t.canceladaEm} is not null) and (${t.canceladaEm} is null) = (${t.canceladaMotivo} is null)`),
  index('notas_cliente').on(t.clienteId), index('notas_emissao').on(t.dataEmissao), index('notas_numero').on(t.numero),
]);

/** A soma dos valores é igual ao bruto da nota (validado na API). null só em nota importada. */
export const notaEscopos = pgTable('nota_escopos', {
  notaId: uuid('nota_id').notNull().references(() => notas.id), escopoId: uuid('escopo_id').notNull().references(() => escopos.id), valorCentavos: centavos('valor_centavos'),
}, (t) => [primaryKey({ columns: [t.notaId, t.escopoId] }), index('nota_escopos_escopo').on(t.escopoId), naoNegativo('nota_escopos_valor', t.valorCentavos)]);

export const notaRetencoes = pgTable('nota_retencoes', {
  id: id(), notaId: uuid('nota_id').notNull().references(() => notas.id, { onDelete: 'cascade' }), ordem: integer('ordem').notNull().default(0), tributo: text('tributo', { enum: e.TRIBUTOS }).notNull(), descricao: text('descricao'),
  baseCentavos: centavos('base_centavos'), aliquotaBp: integer('aliquota_bp'), valorCentavos: centavos('valor_centavos').notNull(),
}, (t) => [um('nota_retencoes_tributo', t.tributo, e.TRIBUTOS), index('nota_retencoes_nota').on(t.notaId), naoNegativo('nota_retencoes_valores', t.baseCentavos, t.aliquotaBp, t.valorCentavos)]);

/** Sem edição: nova vigência = nova linha. */
export const tarifasCusto = pgTable('tarifas_custo', {
  id: id(), tipo: text('tipo', { enum: ['hora', 'km'] }).notNull(), /** null = padrão. */ profissionalId: uuid('profissional_id').references(() => profissionais.id), valorCentavos: centavos('valor_centavos').notNull(),
  vigenciaInicio: dia('vigencia_inicio').notNull(), autorId: uuid('autor_id').notNull().references(() => usuarios.id), criadoEm: criadoEm(),
}, (t) => [
  um('tarifas_custo_tipo', t.tipo, ['hora', 'km']), check('tarifas_custo_valor', sql`${t.valorCentavos} > 0`), check('tarifas_custo_km', sql`${t.tipo} = 'hora' or ${t.profissionalId} is null`),
  unique('tarifas_custo_vigencia').on(t.tipo, t.profissionalId, t.vigenciaInicio).nullsNotDistinct(),
]);

/** Só o que é digitado: previstos (todos os tipos) e materiais realizados. Horas, km e despesas realizados vêm dos apontamentos. */
export const lancamentosCusto = pgTable('lancamentos_custo', {
  /** Material informado pelo técnico: mesmo id do item em registro.materiaisUsados. */ id: id(), escopoId: uuid('escopo_id').notNull().references(() => escopos.id), fase: text('fase', { enum: ['previsto', 'realizado'] }).notNull(),
  tipo: text('tipo', { enum: e.TIPOS_CUSTO }).notNull(), descricao: text('descricao').notNull(), quantidade: centavos('quantidade').notNull(), tarifaCentavos: centavos('tarifa_centavos'),
  data: dia('data'), atendimentoId: uuid('atendimento_id').references(() => atendimentos.id), ordem: integer('ordem').notNull().default(0), criadoEm: criadoEm(),
}, (t) => [
  um('lancamentos_custo_fase', t.fase, ['previsto', 'realizado']), um('lancamentos_custo_tipo', t.tipo, e.TIPOS_CUSTO), check('lancamentos_custo_quantidade', sql`${t.quantidade} > 0`),
  check('lancamentos_custo_realizado', sql`${t.fase} = 'previsto' or ${t.tipo} = 'material'`), naoNegativo('lancamentos_custo_tarifa', t.tarifaCentavos), index('lancamentos_custo_escopo').on(t.escopoId, t.fase),
]);

/* ---------- Qualidade ---------- */
/** Vale a maior vigência <= mês do período. autor null = valor inicial do sistema. */
export const indicadorFaixas = pgTable('indicador_faixas', {
  id: id(), codigo: text('codigo').$type<CodigoIndicador>().notNull(), vigenciaInicio: text('vigencia_inicio').notNull(), faixas: jsonb('faixas').$type<Faixas>().notNull(), aConfirmar: boolean('a_confirmar').notNull(),
  motivo: text('motivo'), autorId: uuid('autor_id').references(() => usuarios.id), criadoEm: criadoEm(),
}, (t) => [unique('indicador_faixas_vigencia').on(t.codigo, t.vigenciaInicio), um('indicador_faixas_codigo', t.codigo, CODIGOS_INDICADOR), mesValido('indicador_faixas_mes', t.vigenciaInicio)]);

export const indicadorLancamentos = pgTable('indicador_lancamentos', {
  id: id(), codigo: text('codigo').$type<CodigoIndicador>().notNull(), periodo: text('periodo').notNull(), valor: numeric('valor', { precision: 9, scale: 1, mode: 'number' }).notNull(), observacao: text('observacao'),
  autorId: uuid('autor_id').notNull().references(() => usuarios.id), ...editavel(),
}, (t) => [
  unique('indicador_lancamentos_periodo').on(t.codigo, t.periodo), um('indicador_lancamentos_codigo', t.codigo, CODIGOS_INDICADOR), naoNegativo('indicador_lancamentos_valor', t.valor),
  check('indicador_lancamentos_periodo_valido', sql`${t.periodo} ~ '^\\d{4}(-(0[1-9]|1[0-2])|-T[1-4]|-S[12])?$'`),
]);

/** Só inclusão (gatilho): correções de lançamento manual. */
export const indicadorCorrecoes = pgTable('indicador_correcoes', {
  id: id(), lancamentoId: uuid('lancamento_id').notNull().references(() => indicadorLancamentos.id), em: instante('em').notNull().defaultNow(), autorId: uuid('autor_id').notNull().references(() => usuarios.id),
  motivo: text('motivo').notNull(), alteracoes: jsonb('alteracoes').$type<HistoricoCampo['alteracoes']>().notNull(),
}, (t) => [index('indicador_correcoes_lancamento').on(t.lancamentoId)]);

export const metasVendas = pgTable('metas_vendas', {
  mes: text('mes').primaryKey(), valorCentavos: centavos('valor_centavos').notNull(), autorId: uuid('autor_id').notNull().references(() => usuarios.id), ...editavel(),
}, (t) => [mesValido('metas_vendas_mes', t.mes), check('metas_vendas_valor', sql`${t.valorCentavos} > 0`)]);

/* ---------- Importação ---------- */
export const ESTADOS_IMPORTACAO = ['simulando', 'simulada', 'gravando', 'confirmada', 'descartada', 'falhou'] as const satisfies readonly Importacao['estado'][];
export const MAPAS = ['comercial', 'planejamento', 'suporte', 'controladoria'] as const satisfies readonly MapaImportacao[];
export const SITUACOES_LINHA = ['criado', 'atualizado', 'ignorado', 'revisar'] as const satisfies readonly LinhaImportacao['situacao'][];
export const TIPOS_UNIFICACAO = ['cliente', 'profissional', 'responsavel_suporte'] as const;

export const importacoes = pgTable('importacoes', {
  id: id(), ano: integer('ano').notNull(), estado: text('estado', { enum: ESTADOS_IMPORTACAO }).notNull().default('simulando'), erro: text('erro'), arquivos: jsonb('arquivos').$type<Importacao['arquivos']>().notNull().default([]),
  resumo: jsonb('resumo').$type<Importacao['resumo']>().notNull().default({ criados: 0, atualizados: 0, ignorados: 0, revisar: 0, problemas: 0 }),
  autorId: uuid('autor_id').notNull().references(() => usuarios.id), criadaEm: instante('criada_em').notNull().defaultNow(), confirmadaEm: instante('confirmada_em'),
}, (t) => [um('importacoes_estado', t.estado, ESTADOS_IMPORTACAO)]);

export const importacaoLinhas = pgTable('importacao_linhas', {
  id: id(), importacaoId: uuid('importacao_id').notNull().references(() => importacoes.id, { onDelete: 'cascade' }), mapa: text('mapa', { enum: MAPAS }).notNull(), /** Só para a pessoa achar no Excel; nunca liga dados. */ linha: integer('linha').notNull(),
  codigo: text('codigo'), situacao: text('situacao', { enum: SITUACOES_LINHA }).notNull(), problemas: jsonb('problemas').$type<LinhaImportacao['problemas']>().notNull().default([]), /** Valores já limpos. */ dados: jsonb('dados').$type<unknown>().notNull(),
}, (t) => [unique('importacao_linhas_unica').on(t.importacaoId, t.mapa, t.linha), um('importacao_linhas_mapa', t.mapa, MAPAS), um('importacao_linhas_situacao', t.situacao, SITUACOES_LINHA), index('importacao_linhas_codigo').on(t.importacaoId, t.codigo)]);

export const importacaoUnificacoes = pgTable('importacao_unificacoes', {
  id: id(), importacaoId: uuid('importacao_id').notNull().references(() => importacoes.id, { onDelete: 'cascade' }), tipo: text('tipo', { enum: TIPOS_UNIFICACAO }).notNull(), grafias: jsonb('grafias').$type<string[]>().notNull(), /** Todas as sugeridas: a pessoa pode tirar e devolver. */ grafiasSugeridas: jsonb('grafias_sugeridas').$type<string[]>().notNull(),
  nomeSugerido: text('nome_sugerido').notNull(), /** Cadastro existente do tipo. */ destinoId: uuid('destino_id'), /** null = ainda sem decisão. */ aceito: boolean('aceito'),
}, (t) => [um('importacao_unificacoes_tipo', t.tipo, TIPOS_UNIFICACAO), index('importacao_unificacoes_importacao').on(t.importacaoId)]);

/** O que cada grafia já confirmada significa: repetir o arquivo não recria cadastros. */
export const importacaoApelidos = pgTable('importacao_apelidos', {
  tipo: text('tipo', { enum: TIPOS_UNIFICACAO }).notNull(), /** normalizarTexto(). */ grafia: text('grafia').notNull(), destinoId: uuid('destino_id').notNull(), criadoEm: criadoEm(),
}, (t) => [primaryKey({ columns: [t.tipo, t.grafia] }), um('importacao_apelidos_tipo', t.tipo, TIPOS_UNIFICACAO)]);

/* ---------- Visão ---------- */
/**
 * Tudo que é calculado no escopo, para filtrar, ordenar e paginar no banco. Mesmas regras de shared/status.ts; o teste compara as duas.
 * "Hoje" é São Paulo; em teste, `set local rrvm.hoje = '2026-07-15'` fixa a data. Uma linha por escopo.
 */
export const escoposCalculados = pgView('escopos_calculados', {
  escopoId: uuid('escopo_id').notNull(), previsto: integer('previsto'), executado: integer('executado'), liberado: integer('liberado').notNull(),
  inicio: dia('inicio'), termino: dia('termino'), dataPlanejada: dia('data_planejada'), atrasado: boolean('atrasado').notNull(), diasTrabalhados: integer('dias_trabalhados'),
  envioCliente: dia('envio_cliente'), /** Primeira liberação técnica, parcial ou total. */ primeiraLiberacao: dia('primeira_liberacao'), statusEscopo: text('status_escopo', { enum: e.STATUS_ESCOPO }), statusSuporte: text('status_suporte', { enum: e.STATUS_SUPORTE }), status: text('status', { enum: e.STATUS }).notNull(),
  faturadoCentavos: centavos('faturado_centavos').notNull(), situacaoFaturamento: text('situacao_faturamento', { enum: e.SITUACOES_FATURAMENTO }).notNull(), futuro: boolean('futuro').notNull(),
}).existing();
