/**
 * CONTRATO DA API — única fonte de verdade entre backend e frontend.
 * Regras gerais em docs/05-arquitetura.md, seção "Contrato".
 */
import { z } from 'zod';
import type * as t from './respostas.ts';
import type { Permissao } from './permissoes.ts';
import * as s from './entradas.ts';

export const PREFIXO_API = '/api';
export const COOKIE_SESSAO = 'rrvm_sessao';

type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type Formato = 'json' | 'csv' | 'pdf' | 'arquivo';
export type CampoArquivo = { campo: string; tipos: readonly string[]; maxBytes: number; obrigatorio: boolean };
/** publica = sem login; autenticado = qualquer perfil; lista = basta uma. */
export type Exigencia = 'publica' | 'autenticado' | Permissao | readonly Permissao[];

type Opcoes = {
  /** Aceita o alcance "proprios" (técnico): recurso de outra pessoa → 404. Sem isto, "proprios" → 403. */
  proprios?: true;
  params?: Record<string, z.ZodType<string, string>>;
  query?: z.ZodType;
  corpo?: z.ZodType;
  /** Se presente, o envio é multipart/form-data: parte `dados` (JSON do `corpo`) ANTES das partes de arquivo. */
  arquivos?: readonly CampoArquivo[];
  formato?: Formato;
  /** Regras que o tipo não mostra. */
  nota?: string;
};
export type Rota = Opcoes & { metodo: Metodo; caminho: string; permissao: Exigencia };

/** Marca o tipo da resposta sem custo em execução. */
declare const SAIDA: unique symbol;
type ComSaida<S> = { readonly [SAIDA]?: S };
const rota = <S>() => <const C extends string, O extends Opcoes = Record<never, never>>(metodo: Metodo, caminho: C, permissao: Exigencia, opcoes?: O) =>
  ({ metodo, caminho, permissao, ...opcoes }) as { metodo: Metodo; caminho: C; permissao: Exigencia } & O & ComSaida<S>;

const paginada = <T extends z.ZodRawShape>(q: z.ZodObject<T>) => q.extend(s.zPaginacao.shape);
const MB = 1024 * 1024;
export const TIPOS_IMAGEM = ['image/jpeg', 'image/png', 'image/webp'] as const;
const foto = [{ campo: 'arquivo', tipos: TIPOS_IMAGEM, maxBytes: 10 * MB, obrigatorio: true }] as const;
const pdf = [{ campo: 'arquivo', tipos: ['application/pdf'], maxBytes: 25 * MB, obrigatorio: true }] as const;
const pdfOuFoto = [{ campo: 'arquivo', tipos: ['application/pdf', ...TIPOS_IMAGEM], maxBytes: 25 * MB, obrigatorio: true }] as const;
export const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const mapa = (campo: t.MapaImportacao) => ({ campo, tipos: [TIPO_XLSX], maxBytes: 25 * MB, obrigatorio: false }) as const;
export const MAX_FOTOS_ATENDIMENTO = 30;

export const rotas = {
  /* ---------- Acesso ---------- */
  'saude': rota<t.Saude>()('GET', '/saude', 'publica'),
  'auth.entrar': rota<t.Sessao>()('POST', '/auth/entrar', 'publica', { corpo: s.zLogin, nota: 'Grava o cookie de sessão. Mesma mensagem 401 para senha errada e conta inativa; 5 erros em 15 min → 429 por 15 min.' }),
  'auth.sair': rota<t.Ok>()('POST', '/auth/sair', 'autenticado'),
  'auth.eu': rota<t.Sessao>()('GET', '/auth/eu', 'autenticado', { nota: '401 = não há sessão.' }),
  'auth.trocarSenha': rota<t.Ok>()('POST', '/auth/senha', 'autenticado', { corpo: s.zTrocarSenha, nota: 'Encerra as outras sessões e mantém a atual.' }),
  'painel': rota<t.PainelInicial>()('GET', '/painel', 'autenticado'),
  'busca': rota<t.ResultadoBusca>()('GET', '/busca', 'autenticado', { query: s.zConsultaBusca, nota: 'Até 8 por tipo, só do que o perfil lê. Técnico: só os próprios atendimentos.' }),
  'notificacoes.listar': rota<t.ListaNotificacoes>()('GET', '/notificacoes', 'autenticado', { query: paginada(s.zConsultaNotificacoes), nota: 'Do próprio usuário. A tela consulta a cada 60 s.' }),
  'notificacoes.ler': rota<t.Ok>()('POST', '/notificacoes/:id/lida', 'autenticado'),
  'notificacoes.lerTodas': rota<t.Ok>()('POST', '/notificacoes/lidas', 'autenticado'),

  /* ---------- Clientes e catálogo ---------- */
  'clientes.listar': rota<t.Pagina<t.ClienteLista>>()('GET', '/clientes', 'clientes:ler', { query: paginada(s.zConsultaClientes) }),
  'clientes.csv': rota<t.Arquivo>()('GET', '/clientes.csv', 'clientes:ler', { query: s.zConsultaClientes, formato: 'csv' }),
  'clientes.obter': rota<t.Cliente>()('GET', '/clientes/:id', 'clientes:ler'),
  'clientes.criar': rota<t.Cliente>()('POST', '/clientes', 'clientes:alterar', { corpo: s.zCriarCliente, nota: 'CPF/CNPJ repetido → 409 duplicado. Nome igual sem acento → confirmação cliente_nome_parecido.' }),
  'clientes.atualizar': rota<t.Cliente>()('PUT', '/clientes/:id', 'clientes:alterar', { corpo: s.zAtualizarCliente }),
  'clientes.excluir': rota<t.Ok>()('DELETE', '/clientes/:id', 'clientes:alterar', { nota: 'Só se excluivel; senão 409 em_uso (inativar pelo atualizar).' }),
  'equipamentos.listar': rota<t.Equipamento[]>()('GET', '/clientes/:id/equipamentos', 'clientes:ler', { query: s.zConsultaCadastro }),
  'equipamentos.criar': rota<t.Equipamento>()('POST', '/clientes/:id/equipamentos', 'clientes:alterar', { corpo: s.zCriarEquipamento }),
  'equipamentos.historico': rota<t.HistoricoEquipamento>()('GET', '/equipamentos/:id/historico', 'clientes:ler', { nota: 'Visitas que registraram o equipamento, pelo cadastro ou pelo mesmo número de série no mesmo cliente, e escopos em aberto.' }),
  'equipamentos.atualizar': rota<t.Equipamento>()('PUT', '/equipamentos/:id', 'clientes:alterar', { corpo: s.zAtualizarEquipamento }),
  'servicos.listar': rota<t.Servico[]>()('GET', '/servicos', 'catalogo:ler', { query: s.zConsultaServicos, nota: 'Sem paginação, ordem alfabética.' }),
  'servicos.obter': rota<t.Servico>()('GET', '/servicos/:id', 'catalogo:ler'),
  'servicos.criar': rota<t.Servico>()('POST', '/servicos', 'catalogo:alterar', { corpo: s.zCriarServico, nota: 'Nome repetido → 409 duplicado. Preço sem precos:alterar → 403.' }),
  'servicos.atualizar': rota<t.Servico>()('PUT', '/servicos/:id', 'catalogo:alterar', { corpo: s.zAtualizarServico, nota: 'Não altera escopos já criados.' }),

  /* ---------- Propostas ---------- */
  'propostas.listar': rota<t.Pagina<t.PropostaLista>>()('GET', '/propostas', 'precos:ler', { query: paginada(s.zConsultaPropostas) }),
  'propostas.csv': rota<t.Arquivo>()('GET', '/propostas.csv', 'precos:ler', { query: s.zConsultaPropostas, formato: 'csv' }),
  'propostas.obter': rota<t.Proposta>()('GET', '/propostas/:id', 'precos:ler'),
  'propostas.obterRevisao': rota<t.RevisaoProposta>()('GET', '/propostas/:id/revisoes/:revisao', 'precos:ler', { params: { revisao: z.string().regex(/^\d+$/) } }),
  'propostas.criar': rota<t.Proposta>()('POST', '/propostas', 'precos:alterar', { corpo: s.zCriarProposta, nota: 'Número sequencial sem repetição. Totais com calcularProposta. Desconto maior que o valor → 422.' }),
  'propostas.atualizar': rota<t.Proposta>()('PUT', '/propostas/:id', 'precos:alterar', { corpo: s.zAtualizarProposta, nota: 'Só em rascunho; senão 409 transicao_invalida.' }),
  'propostas.enviar': rota<t.Proposta>()('POST', '/propostas/:id/enviar', 'precos:alterar', { corpo: s.zEnviarProposta, nota: 'Exige 1 item e validade (422). Só registra a data; não envia e-mail.' }),
  'propostas.aprovar': rota<t.Proposta>()('POST', '/propostas/:id/aprovar', 'proposta_decisao:alterar', { corpo: s.zAprovarProposta, nota: 'Cria OS e escopos em uma transação. Já aprovada → 200 com a proposta atual, sem criar nada, qualquer que seja a versao. Vencida → confirmação.' }),
  'propostas.recusar': rota<t.Proposta>()('POST', '/propostas/:id/recusar', 'proposta_decisao:alterar', { corpo: s.zVersaoMotivo }),
  'propostas.novaRevisao': rota<t.Proposta>()('POST', '/propostas/:id/nova-revisao', 'precos:alterar', { corpo: s.zSoVersao }),
  'propostas.cancelar': rota<t.Proposta>()('POST', '/propostas/:id/cancelar', 'proposta_decisao:alterar', { corpo: s.zVersaoMotivo, nota: 'Aprovada: só sem atendimento iniciado, documento ou nota (422); cancela os escopos.' }),
  'propostas.encerrarContrato': rota<t.Proposta>()('POST', '/propostas/:id/encerrar-contrato', 'proposta_decisao:alterar', { corpo: s.zEncerrarContrato, nota: 'A proposta segue aprovada e o valor vendido não muda.' }),

  /* ---------- OS ---------- */
  'os.listar': rota<t.Pagina<t.OsLista>>()('GET', '/os', 'escopos:ler', { query: paginada(s.zConsultaOs) }),
  'os.csv': rota<t.Arquivo>()('GET', '/os.csv', 'escopos:ler', { query: s.zConsultaOs, formato: 'csv' }),
  'os.obter': rota<t.Os>()('GET', '/os/:id', 'escopos:ler'),
  'os.atualizar': rota<t.Os>()('PATCH', '/os/:id', 'escopos:alterar', { corpo: s.zAtualizarOs }),
  'os.linhaTempo': rota<t.EventoLinhaTempo[]>()('GET', '/os/:id/linha-do-tempo', 'escopos:ler', { nota: 'Mais recente primeiro, até 500. Notas só com notas:ler; nunca mostra valores.' }),
  'os.criarEscopo': rota<t.Escopo>()('POST', '/os/:id/escopos', 'escopos:alterar', { corpo: s.zEscopoAvulso, nota: 'Usa a próxima letra livre do número base.' }),
  'os.pdf': rota<t.Arquivo>()('GET', '/os/:id/pdf', 'escopos:ler', { query: s.zConsultaPdfOs, formato: 'pdf' }),

  /* ---------- Escopos ---------- */
  'escopos.listar': rota<t.Pagina<t.EscopoLista>>()('GET', '/escopos', 'escopos:ler', { query: paginada(s.zConsultaEscopos) }),
  'escopos.contagem': rota<t.ContagemStatus>()('GET', '/escopos/contagem', 'escopos:ler', { query: s.zFiltroEscopos, nota: 'Mesmos filtros, ignorando status. Traz todos os 12 status, com 0. total e atrasados não contam cancelados.' }),
  'escopos.csv': rota<t.Arquivo>()('GET', '/escopos.csv', 'escopos:ler', { query: s.zConsultaEscopos, formato: 'csv' }),
  'escopos.obter': rota<t.Escopo>()('GET', '/escopos/:id', 'escopos:ler'),
  'escopos.historico': rota<t.HistoricoCampo[]>()('GET', '/escopos/:id/historico', 'escopos:ler'),
  'escopos.atualizar': rota<t.Escopo>()('PATCH', '/escopos/:id', 'escopos:alterar', { corpo: s.zAtualizarEscopo, nota: 'Permitido após a execução. Atividades novas vão ao checklist só de atendimentos ainda não iniciados. Retratos não mudam.' }),
  'escopos.alterarValor': rota<t.Escopo>()('PUT', '/escopos/:id/valor', 'escopo_valor:alterar', { corpo: s.zValorEscopo, nota: 'Não pode ficar abaixo do faturado (422).' }),
  'escopos.planejar': rota<t.Escopo>()('PATCH', '/escopos/:id/planejamento', 'agenda:alterar', { corpo: s.zPlanejamentoEscopo }),
  'escopos.cancelar': rota<t.Escopo>()('POST', '/escopos/:id/cancelar', 'escopo_cancelar:alterar', { corpo: s.zVersaoMotivo, nota: 'Bloqueado (422) com atendimento em andamento ou pausado, documento enviado ou nota válida.' }),
  'escopos.reativar': rota<t.Escopo>()('POST', '/escopos/:id/reativar', 'administracao:alterar', { corpo: s.zVersaoMotivo }),
  'escopos.liberarTecnicamente': rota<t.Escopo>()('POST', '/escopos/:id/liberacao-tecnica', 'liberacao_tecnica:alterar', { corpo: s.zLiberacaoTecnica, nota: 'Total exige término, data ≥ término, previsto informado e executado ≥ previsto (422). Executado 0 e previsto 0: conclui sem documentos.' }),
  'escopos.desfazerLiberacao': rota<t.Escopo>()('POST', '/escopos/:id/liberacao-tecnica/desfazer', 'liberacao_tecnica:alterar', { corpo: s.zVersaoMotivo, nota: 'Limpa dataLiberacao; documentos ainda não revisados voltam a em_elaboracao. 422 se já enviado à Controladoria.' }),
  'escopos.concluirAdministrativo': rota<t.Escopo>()('POST', '/escopos/:id/concluir-administrativo', 'conclusao_admin:alterar', { corpo: s.zConcluirAdministrativo, nota: 'Só com exigeCampo = false e sem atendimentos válidos (B1).' }),
  'escopos.enviarControladoria': rota<t.Escopo>()('POST', '/escopos/:id/envio-controladoria', 'envio_controladoria:alterar', { corpo: s.zEnvioControladoria, nota: 'Exige alguma liberação técnica. statusSuporte pendencia → confirmação envio_com_pendencia com motivo. Reenviar após devolução troca a data.' }),
  'escopos.desfazerEnvioControladoria': rota<t.Escopo>()('POST', '/escopos/:id/envio-controladoria/desfazer', 'envio_controladoria:alterar', { corpo: s.zVersaoMotivo, nota: '422 se houver nota válida.' }),
  'escopos.enviarCliente': rota<t.Escopo>()('POST', '/escopos/:id/envio-cliente', 'documentos_revisao:alterar', { corpo: s.zEnvioCliente, nota: 'Documentos liberados deste escopo viram enviados. envioCliente do escopo é calculado (RF-404.b).' }),
  'escopos.devolverSuporte': rota<t.FaturamentoLista>()('POST', '/escopos/:id/devolucao-suporte', 'notas:alterar', { corpo: s.zDevolucaoSuporte }),
  'escopos.encerrarFaturamento': rota<t.FaturamentoLista>()('POST', '/escopos/:id/encerrar-faturamento', 'notas:alterar', { corpo: s.zVersaoMotivo }),
  'escopos.reabrirFaturamento': rota<t.FaturamentoLista>()('POST', '/escopos/:id/reabrir-faturamento', 'notas:alterar', { corpo: s.zVersaoMotivo }),

  /* ---------- Planejamento ---------- */
  'agenda': rota<t.Agenda>()('GET', '/agenda', 'agenda:ler', { query: s.zConsultaAgenda, nota: 'Atendimentos que tocam o período, exceto cancelados.' }),
  'atendimentos.listar': rota<t.Pagina<t.AtendimentoLista>>()('GET', '/atendimentos', 'execucao:ler', { query: paginada(s.zConsultaAtendimentos) }),
  'atendimentos.obter': rota<t.Atendimento>()('GET', '/atendimentos/:id', 'execucao:ler'),
  'atendimentos.criar': rota<t.Atendimento>()('POST', '/atendimentos', 'agenda:alterar', { corpo: s.zCriarAtendimento, nota: 'Escopos da mesma OS, ativos e sem dataLiberacao (422). Conflito → confirmação conflito_agenda com motivo. O checklist nasce das atividades dos escopos.' }),
  'atendimentos.atualizar': rota<t.Atendimento>()('PUT', '/atendimentos/:id', 'agenda:alterar', { corpo: s.zAtualizarAtendimento, nota: 'Escopos e datas só mudam em agendado ou encaminhado; equipe e veículo, até concluir.' }),
  'atendimentos.encaminhar': rota<t.Atendimento>()('POST', '/atendimentos/:id/encaminhar', 'agenda:alterar', { corpo: s.zEncaminhar, nota: 'Material aguardando → confirmação material_pendente. O mesmo vale para criar com encaminhar = true.' }),
  'atendimentos.recolher': rota<t.Atendimento>()('POST', '/atendimentos/:id/recolher', 'agenda:alterar', { corpo: s.zSoVersao }),
  'atendimentos.cancelar': rota<t.Atendimento>()('POST', '/atendimentos/:id/cancelar', 'agenda:alterar', { corpo: s.zVersaoMotivo }),
  'atendimentos.reabrir': rota<t.Atendimento>()('POST', '/atendimentos/:id/reabrir', 'agenda:alterar', { corpo: s.zVersaoMotivo, nota: 'Sobe a revisão; o retrato anterior fica e as assinaturas precisam ser colhidas de novo. 422 se algum escopo tem dataLiberacao.' }),
  'atendimentos.apontamentos': rota<t.Apontamento[]>()('GET', '/atendimentos/:id/apontamentos', 'apontamentos:ler'),
  'atendimentos.corrigirApontamento': rota<t.Apontamento>()('PUT', '/atendimentos/:id/apontamentos', 'apontamentos:alterar', { corpo: s.zCorrigirApontamento, nota: 'Também depois de concluído. Despesa cujo valor mudou volta a pendente.' }),
  'atendimentos.anexar': rota<t.Anexo>()('POST', '/atendimentos/:id/anexos', 'agenda:alterar', { corpo: z.strictObject({ finalidade: z.enum(['via_assinada', 'comprovante', 'outro']), legenda: z.string().trim().max(300).nullish().transform((v) => v || null) }), arquivos: pdfOuFoto, nota: 'via_assinada tira o aviso assinatura_pendente e não altera o retrato.' }),
  'atendimentos.retrato': rota<t.RetratoCompleto>()('GET', '/atendimentos/:id/retratos/:revisao', 'execucao:ler', { params: { revisao: z.string().regex(/^\d+$/) } }),
  'atendimentos.pdf': rota<t.Arquivo>()('GET', '/atendimentos/:id/pdf', 'execucao:ler', { proprios: true, query: s.zConsultaRevisao, formato: 'pdf', nota: 'Formulário da OS com assinaturas, sempre sem preços.' }),
  'profissionais.listar': rota<t.Profissional[]>()('GET', '/profissionais', ['agenda:ler', 'custos:ler'], { query: s.zConsultaCadastro, nota: 'Sem paginação, ordem alfabética.' }),
  'profissionais.criar': rota<t.Profissional>()('POST', '/profissionais', 'agenda:alterar', { corpo: s.zCriarProfissional, nota: 'Nome igual sem acento → 409 duplicado.' }),
  'profissionais.atualizar': rota<t.Profissional>()('PUT', '/profissionais/:id', 'agenda:alterar', { corpo: s.zAtualizarProfissional }),
  'veiculos.listar': rota<t.Veiculo[]>()('GET', '/veiculos', ['agenda:ler', 'custos:ler'], { query: s.zConsultaCadastro }),
  'veiculos.criar': rota<t.Veiculo>()('POST', '/veiculos', 'agenda:alterar', { corpo: s.zCriarVeiculo }),
  'veiculos.atualizar': rota<t.Veiculo>()('PUT', '/veiculos/:id', 'agenda:alterar', { corpo: s.zAtualizarVeiculo }),

  /* ---------- Técnico no celular ----------
   * Técnico: só atendimentos já encaminhados em que está na equipe (senão 404). Admin e Planejamento usam as mesmas rotas em qualquer um.
   * Auxiliar: só lê, envia fotos e registra as próprias horas; o resto → 403.
   */
  'campo.listar': rota<t.CampoLista[]>()('GET', '/campo/atendimentos', 'execucao:ler', { proprios: true, query: s.zConsultaCampo, nota: 'Sempre só os da pessoa logada, para qualquer perfil. concluidos: últimos 50.' }),
  'campo.obter': rota<t.CampoAtendimento>()('GET', '/campo/atendimentos/:id', 'execucao:ler', { proprios: true }),
  'campo.iniciar': rota<t.CampoAtendimento>()('POST', '/campo/atendimentos/:id/iniciar', 'execucao:alterar', { proprios: true, corpo: s.zMomentoCampo }),
  'campo.pausar': rota<t.CampoAtendimento>()('POST', '/campo/atendimentos/:id/pausar', 'execucao:alterar', { proprios: true, corpo: s.zPausar }),
  'campo.retomar': rota<t.CampoAtendimento>()('POST', '/campo/atendimentos/:id/retomar', 'execucao:alterar', { proprios: true, corpo: s.zMomentoCampo }),
  'campo.naoRealizado': rota<t.CampoAtendimento>()('POST', '/campo/atendimentos/:id/nao-realizado', 'execucao:alterar', { proprios: true, corpo: s.zNaoRealizado }),
  'campo.salvarRegistro': rota<t.CampoAtendimento>()('PUT', '/campo/atendimentos/:id/registro', 'execucao:alterar', { proprios: true, corpo: s.zSalvarRegistro, nota: 'Em em_andamento ou pausado. Se o conteúdo mudou, as assinaturas da revisão ficam inválidas.' }),
  'campo.concluir': rota<t.CampoAtendimento>()('POST', '/campo/atendimentos/:id/concluir', 'execucao:alterar', { proprios: true, corpo: s.zMomentoCampo, nota: 'Valida com pendenciasParaConcluir (422 com campos), término ≥ início e não futuro; grava o retrato.' }),
  'campo.enviarFoto': rota<t.Anexo>()('POST', '/campo/atendimentos/:id/fotos', 'execucao:alterar', { proprios: true, corpo: s.zFotoCampo, arquivos: foto, nota: `Até ${MAX_FOTOS_ATENDIMENTO} por atendimento, sem contar comprovantes. O servidor remove EXIF/GPS. Foto nova invalida assinaturas, exceto comprovante.` }),
  'campo.removerFoto': rota<t.Ok>()('DELETE', '/campo/atendimentos/:id/fotos/:anexoId', 'execucao:alterar', { proprios: true, nota: 'Antes de concluir. Já removida → 200. Auxiliar só remove as que enviou.' }),
  'campo.registrarOcorrencia': rota<t.Ocorrencia>()('POST', '/campo/atendimentos/:id/ocorrencias', 'execucao:alterar', { proprios: true, corpo: s.zOcorrencia }),
  'campo.salvarApontamento': rota<t.Apontamento>()('PUT', '/campo/atendimentos/:id/apontamentos', 'apontamentos:alterar', { proprios: true, corpo: s.zApontamentoCampo, nota: 'Até concluir. Responsável grava de qualquer um da equipe; auxiliar, só as próprias horas.' }),
  'campo.assinar': rota<t.CampoAtendimento>()('POST', '/campo/atendimentos/:id/assinaturas', 'execucao:alterar', { proprios: true, corpo: s.zAssinatura, nota: 'Substitui a assinatura anterior do mesmo papel. A do cliente apaga a dispensa.' }),
  'campo.dispensarAssinatura': rota<t.CampoAtendimento>()('POST', '/campo/atendimentos/:id/dispensa-assinatura', 'execucao:alterar', { proprios: true, corpo: s.zDispensarAssinatura }),

  /* ---------- Suporte e documentos ---------- */
  'suporte.fila': rota<t.Pagina<t.SuporteLista>>()('GET', '/suporte/escopos', 'documentos:ler', { query: paginada(s.zConsultaSuporte), nota: 'Escopos com liberação técnica parcial ou total, não cancelados.' }),
  'suporte.csv': rota<t.Arquivo>()('GET', '/suporte/escopos.csv', 'documentos:ler', { query: s.zConsultaSuporte, formato: 'csv' }),
  'suporte.responsaveis': rota<t.OpcaoUsuario[]>()('GET', '/suporte/responsaveis', 'documentos:ler', { nota: 'Usuários ativos com perfil suporte ou admin.' }),
  'documentos.listar': rota<t.Pagina<t.Documento>>()('GET', '/documentos', 'documentos:ler', { query: paginada(s.zConsultaDocumentos) }),
  'documentos.obter': rota<t.Documento>()('GET', '/documentos/:id', 'documentos:ler', { proprios: true }),
  'documentos.registrar': rota<t.Documento>()('POST', '/escopos/:id/documentos', 'documentos:alterar', { proprios: true, corpo: s.zRegistrarDocumento, nota: 'Soma das quantidades não canceladas por tipo ≤ executado do tipo (422); não vale para ART.' }),
  'documentos.atualizar': rota<t.Documento>()('PUT', '/documentos/:id', 'documentos:alterar', { corpo: s.zAtualizarDocumento, nota: 'Só em em_elaboracao, aguardando_revisao, em_revisao ou pendente. Dados e situação da ART podem mudar em qualquer estado, menos cancelado.' }),
  'documentos.enviarArquivo': rota<t.Documento>()('POST', '/documentos/:id/arquivos', 'documentos:alterar', { proprios: true, corpo: s.zArquivoDocumento, arquivos: pdf, nota: 'Só em em_elaboracao. Nova revisão; a anterior fica.' }),
  'documentos.corrigir': rota<t.Documento>()('POST', '/documentos/:id/corrigir', 'documentos:alterar', { proprios: true, corpo: s.zCorrigirDocumento, arquivos: pdf, nota: 'pendente → aguardando_revisao com nova revisão. Quem: o destino da pendência (cliente → Suporte) ou Admin.' }),
  'documentos.iniciarRevisao': rota<t.Documento>()('POST', '/documentos/:id/iniciar-revisao', 'documentos_revisao:alterar', { corpo: s.zIniciarRevisao }),
  'documentos.apontarPendencia': rota<t.Documento>()('POST', '/documentos/:id/pendencia', 'documentos_revisao:alterar', { corpo: s.zPendenciaDocumento }),
  'documentos.liberar': rota<t.Documento>()('POST', '/documentos/:id/liberar', 'documentos_revisao:alterar', { corpo: s.zLiberarDocumento, nota: 'Exige arquivo anexado e data ≥ início da revisão (422). A revisão liberada fica imutável.' }),
  'documentos.reabrir': rota<t.Documento>()('POST', '/documentos/:id/reabrir', 'documentos_revisao:alterar', { corpo: s.zVersaoMotivo, nota: 'Para trocar o arquivo: reabrir, apontar pendência e corrigir.' }),
  'documentos.cancelar': rota<t.Documento>()('POST', '/documentos/:id/cancelar', 'documentos:alterar', { corpo: s.zVersaoMotivo }),
  'anexos.baixar': rota<t.Arquivo>()('GET', '/anexos/:id', 'autenticado', { query: s.zConsultaAnexo, formato: 'arquivo', nota: 'Vale a permissão do dono do anexo; sem ela, 404. Sensível é auditado. Cache-Control: private, no-store.' }),

  /* ---------- Controladoria ---------- */
  'faturamento.listar': rota<t.Pagina<t.FaturamentoLista>>()('GET', '/faturamento', 'escopo_valor:ler', { query: paginada(s.zConsultaFaturamento), nota: 'Escopos com envioControladoria. Sem filtro de situação: a_faturar, parcial e valor_nao_informado.' }),
  'faturamento.csv': rota<t.Arquivo>()('GET', '/faturamento.csv', 'escopo_valor:ler', { query: s.zConsultaFaturamento, formato: 'csv' }),
  'notas.listar': rota<t.Pagina<t.NotaLista>>()('GET', '/notas', 'notas:ler', { query: paginada(s.zConsultaNotas) }),
  'notas.csv': rota<t.Arquivo>()('GET', '/notas.csv', 'notas:ler', { query: s.zConsultaNotas, formato: 'csv' }),
  'notas.obter': rota<t.Nota>()('GET', '/notas/:id', 'notas:ler'),
  'notas.criar': rota<t.Nota>()('POST', '/notas', 'notas:alterar', { corpo: s.zCriarNota, nota: 'Emitente + tipo + série + número repetido → 409 duplicado. Mesmo número para outro cliente → confirmação. Acima do saldo → 422. Escopos do mesmo cliente, já enviados à Controladoria.' }),
  'notas.atualizar': rota<t.Nota>()('PUT', '/notas/:id', 'notas:alterar', { corpo: s.zAtualizarNota, nota: 'Só válida. É por aqui que se completa a nota importada sem valor.' }),
  'notas.cancelar': rota<t.Nota>()('POST', '/notas/:id/cancelar', 'notas:alterar', { corpo: s.zCancelarNota }),
  'notas.anexar': rota<t.Nota>()('POST', '/notas/:id/anexo', 'notas:alterar', { arquivos: pdf, nota: 'Sem parte `dados`. Substitui o anexo visível; o anterior é guardado.' }),
  'despesas.listar': rota<t.Pagina<t.DespesaLista>>()('GET', '/despesas', 'apontamentos:ler', { query: paginada(s.zConsultaDespesas) }),
  'despesas.csv': rota<t.Arquivo>()('GET', '/despesas.csv', 'apontamentos:ler', { query: s.zConsultaDespesas, formato: 'csv' }),
  'despesas.aprovar': rota<t.DespesaLista>()('POST', '/despesas/:id/aprovar', 'custos:alterar', { nota: 'Aprovar e recusar valem a partir de qualquer situação.' }),
  'despesas.recusar': rota<t.DespesaLista>()('POST', '/despesas/:id/recusar', 'custos:alterar', { corpo: s.zRecusarDespesa }),
  'custos.listar': rota<t.Pagina<t.CustoLista>>()('GET', '/custos/escopos', 'custos:ler', { query: paginada(s.zConsultaCustos) }),
  'custos.csv': rota<t.Arquivo>()('GET', '/custos/escopos.csv', 'custos:ler', { query: s.zConsultaCustos, formato: 'csv' }),
  'custos.obterEscopo': rota<t.CustoEscopo>()('GET', '/custos/escopos/:id', 'custos:ler'),
  'custos.obterOs': rota<t.CustoOs>()('GET', '/custos/os/:id', 'custos:ler'),
  'custos.salvarLancamentos': rota<t.CustoEscopo>()('PUT', '/custos/escopos/:id/lancamentos', 'custos:alterar', { corpo: s.zLancamentosCusto }),
  'custos.ratear': rota<t.CustoEscopo[]>()('PUT', '/custos/atendimentos/:id/rateio', 'custos:alterar', { corpo: s.zRateioAtendimento, nota: 'Devolve os escopos do atendimento. Centavos divididos com ratear().' }),
  'custos.listarTarifas': rota<t.Tarifa[]>()('GET', '/custos/tarifas', 'custos:ler'),
  'custos.criarTarifa': rota<t.Tarifa>()('POST', '/custos/tarifas', 'custos:alterar', { corpo: s.zTarifa, nota: 'Vale a vigente na data do apontamento, copiada para ele. Sem edição: cria-se outra vigência. Mesma vigência → 409. Apontamento sem tarifa recebe a nova, se couber; os que já têm não mudam.' }),

  /* ---------- Qualidade ---------- */
  'indicadores.painel': rota<t.PainelIndicadores>()('GET', '/indicadores/painel', 'indicadores:ler', { query: s.zConsultaPainel, nota: 'Os 21, cada um no período que contém o mês.' }),
  'indicadores.historico': rota<t.HistoricoIndicador>()('GET', '/indicadores/:codigo/historico', 'indicadores:ler', { params: { codigo: s.zCodigoIndicador }, query: s.zConsultaHistoricoIndicador, nota: 'quantidade = nº de períodos, do mais antigo ao mais novo, com a faixa vigente em cada um.' }),
  'indicadores.composicao': rota<t.Pagina<t.ItemComposicao>>()('GET', '/indicadores/:codigo/composicao', 'indicadores:ler', { params: { codigo: s.zCodigoIndicador }, query: paginada(s.zConsultaComposicao), nota: 'Só automáticos (manual → 422). Os incluídos reproduzem o valor.' }),
  'indicadores.composicaoCsv': rota<t.Arquivo>()('GET', '/indicadores/:codigo/composicao.csv', 'indicadores:ler', { params: { codigo: s.zCodigoIndicador }, query: s.zConsultaComposicao, formato: 'csv' }),
  'indicadores.lancar': rota<t.ValorIndicador>()('PUT', '/indicadores/:codigo/lancamentos/:periodo', 'lancamentos:alterar', { params: { codigo: s.zCodigoIndicador, periodo: s.zPeriodo }, corpo: s.zLancamentoIndicador, nota: 'Só manuais, com período da periodicidade certa e não futuro (422).' }),
  'indicadores.faixas': rota<t.VigenciaFaixa[]>()('GET', '/indicadores/:codigo/faixas', 'indicadores:ler', { params: { codigo: s.zCodigoIndicador }, nota: 'Mais recente primeiro.' }),
  'indicadores.novaFaixa': rota<t.VigenciaFaixa[]>()('POST', '/indicadores/:codigo/faixas', 'lancamentos:alterar', { params: { codigo: s.zCodigoIndicador }, corpo: s.zNovaFaixa }),
  'metas.listar': rota<t.MetaVendas[]>()('GET', '/metas-vendas', 'meta_vendas:ler', { query: s.zConsultaAno, nota: 'Sempre 12 meses.' }),
  'metas.salvar': rota<t.MetaVendas>()('PUT', '/metas-vendas/:mes', 'meta_vendas:alterar', { params: { mes: s.zMes }, corpo: s.zMetaVendas, nota: 'Motivo obrigatório ao trocar meta existente (422).' }),

  /* ---------- Administração ---------- */
  'usuarios.listar': rota<t.Usuario[]>()('GET', '/usuarios', 'administracao:ler', { query: s.zConsultaCadastro }),
  'usuarios.criar': rota<t.Usuario>()('POST', '/usuarios', 'administracao:alterar', { corpo: s.zCriarUsuario, nota: 'Obriga a trocar a senha no primeiro acesso. E-mail repetido → 409 duplicado.' }),
  'usuarios.atualizar': rota<t.Usuario>()('PUT', '/usuarios/:id', 'administracao:alterar', { corpo: s.zAtualizarUsuario, nota: 'Inativar encerra as sessões. O último admin ativo não perde o perfil nem é inativado (422).' }),
  'usuarios.redefinirSenha': rota<t.Ok>()('POST', '/usuarios/:id/senha', 'administracao:alterar', { corpo: s.zRedefinirSenha, nota: 'Encerra as sessões e obriga a trocar.' }),
  'configuracao.obter': rota<t.Configuracao>()('GET', '/configuracao', ['administracao:ler', 'notas:alterar'], { nota: 'Controladoria usa o CNPJ emitente padrão.' }),
  'configuracao.salvar': rota<t.Configuracao>()('PUT', '/configuracao', 'administracao:alterar', { corpo: s.zConfiguracao }),
  'auditoria.listar': rota<t.Pagina<t.RegistroAuditoria>>()('GET', '/auditoria', 'auditoria:ler', { query: paginada(s.zConsultaAuditoria), nota: 'Mais recente primeiro.' }),
  'auditoria.csv': rota<t.Arquivo>()('GET', '/auditoria.csv', 'auditoria:ler', { query: s.zConsultaAuditoria, formato: 'csv' }),
  'importacoes.listar': rota<t.Importacao[]>()('GET', '/importacoes', 'administracao:ler'),
  'importacoes.simular': rota<t.Importacao>()('POST', '/importacoes', 'administracao:alterar', { corpo: s.zSimularImportacao, arquivos: [mapa('comercial'), mapa('planejamento'), mapa('suporte'), mapa('controladoria')], nota: 'Ao menos um arquivo. Responde logo com estado simulando.' }),
  'importacoes.obter': rota<t.ImportacaoDetalhe>()('GET', '/importacoes/:id', 'administracao:ler'),
  'importacoes.linhas': rota<t.Pagina<t.LinhaImportacao>>()('GET', '/importacoes/:id/linhas', 'administracao:ler', { query: paginada(s.zConsultaLinhasImportacao) }),
  'importacoes.unificar': rota<t.ImportacaoDetalhe>()('PUT', '/importacoes/:id/unificacoes', 'administracao:alterar', { corpo: s.zUnificacoes, nota: 'Altera só os grupos enviados.' }),
  'importacoes.confirmar': rota<t.Importacao>()('POST', '/importacoes/:id/confirmar', 'administracao:alterar', { nota: 'Só simulada e com todas as unificações decididas (422). Repetir não duplica. Linhas "revisar" não são gravadas.' }),
  'importacoes.descartar': rota<t.Importacao>()('POST', '/importacoes/:id/descartar', 'administracao:alterar'),
} satisfies Record<string, Rota>;

export type NomeRota = keyof typeof rotas;
type R<N extends NomeRota> = (typeof rotas)[N];
type NomesParams<C extends string> = C extends `${string}:${infer P}/${infer Resto}` ? P | NomesParams<Resto> : C extends `${string}:${infer P}` ? SemExtensao<P> : never;
type SemExtensao<P extends string> = P extends `${infer A}.${string}` ? A : P;
export type ParamsDe<N extends NomeRota> = { [K in NomesParams<R<N>['caminho']>]: string };
export type SaidaDe<N extends NomeRota> = R<N> extends ComSaida<infer S> ? S : never;
/** Como o backend recebe (já validado). */
export type QueryDe<N extends NomeRota> = R<N> extends { query: infer Q extends z.ZodType } ? z.output<Q> : undefined;
export type CorpoDe<N extends NomeRota> = R<N> extends { corpo: infer Q extends z.ZodType } ? z.output<Q> : undefined;
/** Como o frontend envia. */
export type EntradaQuery<N extends NomeRota> = R<N> extends { query: infer Q extends z.ZodType } ? z.input<Q> : undefined;
export type EntradaCorpo<N extends NomeRota> = R<N> extends { corpo: infer Q extends z.ZodType } ? z.input<Q> : undefined;

export const nomesParams = (caminho: string): string[] => [...caminho.matchAll(/:([a-zA-Z]+)/g)].map((m) => m[1]!);
/** Parâmetros do caminho: UUID, salvo se a rota disser outra coisa. */
export const esquemaParams = (r: Rota): z.ZodType<Record<string, string>> =>
  z.object(Object.fromEntries(nomesParams(r.caminho).map((n) => [n, r.params?.[n] ?? s.zId])));

/** Monta "/api/...": listas viram "a,b"; vazio, null e undefined são omitidos. Nunca ponha dado pessoal na query. */
export function montarUrl(nome: NomeRota, params: Record<string, string> = {}, query: Record<string, unknown> = {}): string {
  const caminho = rotas[nome].caminho.replace(/:([a-zA-Z]+)/g, (_, n: string) => {
    if (!params[n]) throw new Error(`Falta o parâmetro ${n} em ${nome}`);
    return encodeURIComponent(params[n]);
  });
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v != null && v !== '' && !(Array.isArray(v) && v.length === 0)) q.set(k, String(v));
  return PREFIXO_API + caminho + (q.size ? `?${q}` : '');
}
