/**
 * Respostas da API.
 * Campo com `?`: AUSENTE quando o perfil não pode vê-lo (ex.: valores). `null`: não informado. Nunca use 0 para dizer "não sei".
 * Datas: Data = 'AAAA-MM-DD' em São Paulo; Instante = ISO UTC. Dinheiro: centavos. Percentual: Bp (100 = 1%).
 */
import type * as e from './enums.ts';
import type { Data, Mes, ChavePeriodo, Periodicidade } from './datas.ts';
import type { Quantidades } from './status.ts';
import type { Desconto, ItemCalculado, PropostaCalculada } from './dinheiro.ts';
import type { CodigoIndicador, Faixa, Faixas, MotivoExclusao, Unidade } from './indicadores.ts';
import type { EquipamentoCampo, RegistroCampo } from './campo.ts';
import type { EquipamentoRef } from './equipamento.ts';
import type { CodigoConfirmacao } from './entradas.ts';

export type Id = string;
export type Instante = string;
export type Pagina<T> = { itens: T[]; total: number; pagina: number; porPagina: number };
export type Ok = { ok: true };
/** Download (csv, pdf, anexo): abra com <a href={montarUrl(...)}>, não com fetch de JSON. */
export type Arquivo = { readonly arquivo: true };
export type Ref = { id: Id; nome: string };

/* ---------- Erros ---------- */
export const STATUS_ERRO = {
  validacao: 400, nao_autenticado: 401, sem_permissao: 403, nao_encontrado: 404,
  versao_desatualizada: 409, transicao_invalida: 409, confirmacao_necessaria: 409, duplicado: 409, em_uso: 409,
  arquivo_grande: 413, tipo_arquivo: 415, regra_violada: 422, muitas_tentativas: 429, interno: 500, nao_implementado: 501,
} as const;
export type CodigoErro = keyof typeof STATUS_ERRO;
export type PedidoConfirmacao = { codigo: CodigoConfirmacao; mensagem: string; exigeMotivo: boolean; /** Ex.: atendimentos em conflito, clientes parecidos. */ itens: { id: Id; texto: string }[] };
export type RespostaErro = {
  erro: {
    codigo: CodigoErro;
    /** Pronta para mostrar ao usuário, em português. */
    mensagem: string;
    /** Em validacao e regra_violada: caminho do campo com pontos ("itens.0.unitarioCentavos"). */
    campos?: { caminho: string; mensagem: string }[];
    /** Em confirmacao_necessaria: tudo que falta confirmar, de uma vez. */
    confirmacoes?: PedidoConfirmacao[];
    /** Em versao_desatualizada: o recurso atual, no mesmo formato da rota de leitura dele. */
    atual?: unknown;
    requisicaoId: string;
  };
};
/** Situação que o sistema mostra junto do recurso, sem bloquear. Recalculada a cada leitura. */
export type Aviso = { codigo: CodigoAviso; mensagem: string };
export type CodigoAviso =
  | 'atrasado' | 'revisar_escopo' | 'reagendar_apos_liberacao' | 'sem_art' | 'assinatura_pendente' | 'material_pendente' | 'conflito_agenda'
  | 'horas_sobrepostas' | 'km_e_combustivel' | 'despesa_sem_comprovante' | 'custo_incompleto' | 'liquido_negativo' | 'previsto_vazio'
  | 'documentos_menos_que_executado' | 'proposta_vencida' | 'inspecao_nr13_proxima' | 'inspecao_nr13_vencida';

/* ---------- Acesso ---------- */
export type Sessao = { id: Id; nome: string; email: string; perfis: e.Perfil[]; profissionalId: Id | null; /** Senha inicial: as demais rotas dão 403 até trocar. */ trocarSenha: boolean };
export type Usuario = { id: Id; nome: string; email: string; perfis: e.Perfil[]; profissional: Ref | null; ativo: boolean; ultimoAcesso: Instante | null; versao: number };
export type OpcaoUsuario = { id: Id; nome: string; perfis: e.Perfil[] };
export type Configuracao = {
  proximoNumeroProposta: number; proximoNumeroOs: number;
  empresa: { razaoSocial: string; cnpj: string | null; endereco: string | null; telefone: string | null; email: string | null };
  textoAceite: string; textoAceiteVersao: number; versao: number;
};

/* ---------- Cadastros ---------- */
export type Endereco = { id: Id; rotulo: string | null; logradouro: string; numero: string | null; complemento: string | null; bairro: string | null; cidade: string; uf: e.Uf; cep: string | null; principal: boolean };
export type Contato = { id: Id; nome: string; cargo: string | null; telefone: string | null; email: string | null; principal: boolean };
export type ClienteLista = { id: Id; razaoSocial: string; nomeFantasia: string | null; cpfCnpj: string | null; cidade: string | null; uf: e.Uf | null; contatoPrincipal: string | null; telefone: string | null; ativo: boolean };
export type Cliente = { id: Id; razaoSocial: string; nomeFantasia: string | null; cpfCnpj: string | null; observacao: string | null; enderecos: Endereco[]; contatos: Contato[]; ativo: boolean; /** Pode ser excluído (sem proposta, OS ou nota). */ excluivel: boolean; criadoEm: Instante; versao: number };
export type DadosNr13 = { tipo: e.TipoNr13; categoria: string | null; pmta: string | null; ano: number | null; fluidoClasse: string | null; proximaInspecaoExterna: Data | null; proximaInspecaoInterna: Data | null };
export type Equipamento = { id: Id; clienteId: Id; nome: string; serie: string | null; marca: string | null; modelo: string | null; patrimonio: string | null; acessorios: string | null; nr13: DadosNr13 | null; ativo: boolean; avisos: Aviso[]; versao: number };
/** Histórico: uma linha por visita em que o técnico registrou o equipamento. */
export type VisitaEquipamento = {
  atendimentoId: Id; os: { id: Id; numero: string }; data: Data; estado: e.EstadoAtendimento; responsavel: string; servicos: { codigo: string; nome: string }[];
  atendido: boolean | null; observacao: string | null; descricao: string | null; /** serie = o técnico digitou, e o número de série bate. */ vinculo: 'cadastro' | 'serie'; fotos: number; /** documentos:ler. Da visita inteira. */ documentos?: { tipo: e.TipoDocumento; quantidade: number }[];
};
export type HistoricoEquipamento = {
  equipamento: Equipamento; cliente: Ref; visitas: VisitaEquipamento[];
  /** Escopos não cancelados que ainda vão atender o equipamento. */ abertos: { id: Id; codigo: string; servico: string; status: e.Status; dataPlanejada: Data | null }[];
};
/** O que se faz e com o quê. porUnidade só existe no serviço e no item da proposta: no escopo a conta já foi feita. */
export type ModeloTecnico = {
  atividades: { texto: string; obrigatoria: boolean }[]; materiais: { descricao: string; quantidadeMilesimos: number; unidade: string; porUnidade?: boolean }[];
  ferramentas: string[]; epis: string[]; instrumentos: string[]; profissionais: { funcao: string; quantidade: number }[];
};
export type ModeloEscopo = ModeloTecnico & {
  diasPlanejados: number | null; previsto: Quantidades; /** Documentos multiplicados pela quantidade cotada. */ previstoPorUnidade?: (keyof Quantidades)[];
};
export type Servico = { id: Id; nome: string; grupo: e.GrupoServico; natureza: e.Natureza; exigeCampo: boolean; exigeArt: boolean; /** precos:ler */ precoPadraoCentavos?: number | null; modelo: ModeloEscopo; ativo: boolean; versao: number };
export type Profissional = { id: Id; nome: string; funcao: string | null; registro: string | null; temAcesso: boolean; ativo: boolean; versao: number };
export type Veiculo = { id: Id; descricao: string; placa: string | null; ativo: boolean; versao: number };

/* ---------- Comercial ---------- */
export type PropostaLista = { id: Id; numero: number; revisao: number; cliente: Ref; tipo: e.TipoProposta; estado: e.EstadoProposta; vencida: boolean; validade: Data | null; criadoEm: Instante; enviadaEm: Data | null; decididaEm: Instante | null; qtdItens: number; totalCentavos: number };
export type ItemProposta = ItemCalculado & {
  id: Id; servico: Ref; descricao: string | null; quantidadeMilesimos: number; unitarioCentavos: number; desconto: Desconto | null; natureza: e.Natureza;
  municipioExecucao: string | null; previsto: Quantidades | null; diasPlanejados: number | null;
  /** null = o do serviço, sem ajuste. */ escopo: ModeloTecnico | null; motivoEscopo: string | null;
  /** O que a aprovação cria (ou criaria hoje). Ausente em revisões guardadas antes deste campo existir. */ escopoPronto?: Omit<ModeloEscopo, 'previstoPorUnidade'>;
  /** Ausente em revisões antigas. */ equipamentos?: EquipamentoRef[];
};
export type Proposta = Omit<PropostaLista, 'qtdItens' | 'totalCentavos'> & Omit<PropostaCalculada, 'itens'> & {
  contatoId: Id | null; enderecoId: Id | null; contrato: { mesInicial: Mes; meses: number } | null; desconto: Desconto | null; itens: ItemProposta[];
  observacao: string | null; condicoes: string | null; /** Motivo da recusa ou do cancelamento. */ motivo: string | null; os: { id: Id; numero: string } | null;
  revisoes: { revisao: number; criadaEm: Instante; estado: e.EstadoProposta; totalCentavos: number }[]; autor: string; avisos: Aviso[]; versao: number;
};
/** Retrato somente leitura de uma revisão anterior. */
export type RevisaoProposta = { propostaId: Id; numero: number; revisao: number; criadaEm: Instante; conteudo: Proposta };

/* ---------- OS e escopo ---------- */
export type EscopoLista = {
  id: Id; codigo: string; ano: number; os: { id: Id; numero: string }; cliente: Ref; servico: Ref; grupo: e.GrupoServico; tipo: e.TipoProposta; mesReferencia: Mes | null;
  exigeCampo: boolean; importado: boolean;
  /** Calculados. */ status: e.Status; statusEscopo: e.StatusEscopo | null; statusSuporte: e.StatusSuporte | null; atrasado: boolean;
  material: e.Material; osPapel: string[]; tecnicos: string[];
  dataEnvioEscopo: Data | null; dataPlanejada: Data | null; inicio: Data | null; termino: Data | null; dataLiberacao: Data | null; envioCliente: Data | null; envioControladoria: Data | null;
  diasPlanejados: number | null; diasTrabalhados: number | null; /** Somas sem ART. */ previsto: number | null; executado: number | null; liberado: number;
  /** escopo_valor:ler */ valorCentavos?: number | null; versao: number;
};
export type Escopo = Omit<EscopoLista, 'previsto' | 'executado' | 'liberado'> & ModeloEscopo & {
  proposta: { id: Id; numero: number } | null; descricao: string | null; natureza: e.Natureza; municipioExecucao: string | null; exigeArt: boolean;
  executado: Quantidades; liberado: Quantidades; previstoTotal: number | null; executadoTotal: number | null; liberadoTotal: number;
  /** Do cliente, que este escopo atende. */ equipamentos: EquipamentoRef[]; observacao: string | null; observacaoPlanejamento: string | null; motivoAvulso: string | null; devolucaoSuporte: Data | null;
  /** notas:ler em qualquer alcance. */ situacaoFaturamento?: e.SituacaoFaturamento;
  cancelamento: { em: Instante; motivo: string; autor: string } | null; conclusaoAdministrativa: Data | null; avisos: Aviso[];
};
export type HistoricoCampo = { em: Instante; autor: string; motivo: string | null; /** Campos de valor são omitidos sem permissão. */ alteracoes: { campo: string; rotulo: string; antes: string | null; depois: string | null }[] };
export type OsLista = { id: Id; numero: string; codigoBase: string; cliente: Ref; proposta: { id: Id; numero: number } | null; tipo: e.TipoProposta; criadoEm: Instante; escopos: number; escoposFinalizados: number; assinaturaPendente: boolean; importada: boolean };
export type Os = Omit<OsLista, 'escopos'> & {
  contato: Contato | null; endereco: Endereco | null; observacao: string | null; escopos: EscopoLista[]; atendimentos: AtendimentoLista[]; documentos: Documento[];
  /** notas:ler */ notas?: NotaLista[]; /** precos:ler */ totais?: { subtotalCentavos: number; descontoCentavos: number; totalCentavos: number } | null; avisos: Aviso[]; versao: number;
};
export type EventoLinhaTempo = { em: Instante; autor: string; tipo: 'proposta' | 'escopo' | 'atendimento' | 'documento' | 'nota' | 'ocorrencia' | 'os'; titulo: string; detalhe: string | null; escopoCodigo: string | null };
export type ContagemStatus = { porStatus: Record<e.Status, number>; atrasados: number; total: number };

/* ---------- Atendimento ---------- */
export type AtendimentoLista = {
  id: Id; os: { id: Id; numero: string }; cliente: Ref; escopos: { id: Id; codigo: string; servico: string }[]; estado: e.EstadoAtendimento;
  responsavel: Ref; auxiliares: Ref[]; veiculo: Ref | null; dataInicio: Data; dataFim: Data; horaInicio: string | null; horaFim: string | null;
  inicioReal: Instante | null; terminoReal: Instante | null; importado: boolean; assinaturaPendente: boolean; avisos: Aviso[]; versao: number;
};
export type Agenda = { itens: AtendimentoLista[]; /** Profissionais e veículos ativos, para as linhas da agenda. */ profissionais: Ref[]; veiculos: Ref[] };
export type Anexo = { id: Id; finalidade: e.FinalidadeAnexo; nome: string; tipo: string; tamanho: number; sha256: string; legenda: string | null; tiradaEm: Instante | null; checklistId: Id | null; enviadoPor: string; criadoEm: Instante; /** Caminho para baixar, com sessão. */ url: string };
export type Assinatura = {
  id: Id; papel: 'tecnico' | 'cliente'; nome: string; cargo: string | null; documento: string | null; url: string; colhidaPor: string; emAparelho: Instante; emServidor: Instante; offline: boolean;
  textoAceiteVersao: number; /** Falsa quando o registro mudou depois. */ valida: boolean; revisao: number;
};
export type Dispensa = { tipo: e.DispensaAssinatura; observacao: string; em: Instante; autor: string };
export type Horas = { id: Id; inicio: Instante; fim: Instante };
export type Deslocamento = { id: Id; data: Data; veiculoId: Id | null; kmInicialMetros: number; kmFinalMetros: number; observacao: string | null };
export type DespesaCampo = {
  id: Id; data: Data; categoria: e.CategoriaDespesa; valorDespesaCentavos: number; descricao: string | null; fornecedor: string | null; fornecedorCnpj: string | null; documentoNumero: string | null;
  formaPagamento: e.FormaPagamento; comprovanteId: Id | null; justificativaSemComprovante: string | null; situacao: e.SituacaoDespesa; motivoRecusa: string | null;
};
export type Apontamento = { profissional: Ref; horas: Horas[]; deslocamentos: Deslocamento[]; despesas: DespesaCampo[]; avisos: Aviso[]; versao: number };
export type Ocorrencia = { id: Id; tipo: e.TipoOcorrencia; texto: string; em: Instante; autor: string };
export type Execucao = {
  registro: RegistroCampo; checklist: { id: Id; escopoId: Id; texto: string; obrigatoria: boolean }[]; ocorrencias: Ocorrencia[]; pausas: { inicio: Instante; fim: Instante | null; motivo: string }[];
  fotos: Anexo[]; assinaturas: Assinatura[]; dispensaCliente: Dispensa | null;
  /** Revisão corrente: começa em 1 e sobe ao reabrir. */ revisao: number; retratos: Retrato[];
};
/** Cópia imutável feita ao concluir. */
export type Retrato = { revisao: number; sha256: string; criadoEm: Instante; autor: string; motivoReabertura: string | null };
export type RetratoCompleto = Retrato & { conteudo: ConteudoRetrato };
/** O que é congelado: sem preços, horas, km ou despesas. SHA-256 calculado sobre o JSON gravado (texto exato). */
export type ConteudoRetrato = {
  revisao: number; os: string; cliente: Pick<Cliente, 'razaoSocial' | 'cpfCnpj'>; endereco: Endereco | null; contato: Contato | null;
  responsavel: string; auxiliares: string[]; inicioReal: Instante; terminoReal: Instante;
  escopos: { codigo: string; servico: string; descricao: string | null }[]; registro: RegistroCampo; checklist: Execucao['checklist'];
  fotos: { id: Id; sha256: string; legenda: string | null }[]; assinaturas: (Omit<Assinatura, 'url' | 'valida'> & { sha256: string; ip: string | null; navegador: string | null })[]; dispensaCliente: Dispensa | null; textoAceite: string;
};
export type Atendimento = AtendimentoLista & Execucao & {
  observacao: string | null; motivo: string | null; conflitos: { atendimentoId: Id; texto: string }[]; /** apontamentos:ler */ apontamentos?: Apontamento[]; viaAssinada: Anexo | null; outrosAnexos: Anexo[];
  /** cadastroId: equipamento do cliente a que a linha corresponde; null = ainda não cadastrado. */ equipamentos: (EquipamentoCampo & { previsto: boolean; cadastroId: Id | null })[];
};

/* ---------- Campo (técnico): nunca traz preço, desconto, valor de escopo ou nota ---------- */
export type CampoLista = Omit<AtendimentoLista, 'importado'> & { papel: 'responsavel' | 'auxiliar' | null; cidade: string | null };
/** Tudo que a tela precisa para funcionar sem internet depois de aberta uma vez. */
export type CampoAtendimento = CampoLista & Execucao & {
  observacao: string | null; endereco: Endereco | null; contato: Contato | null; equipamentosCliente: Equipamento[]; veiculos: Ref[];
  detalhesEscopos: { id: Id; codigo: string; servico: string; descricao: string | null; previsto: Quantidades; materiais: ModeloEscopo['materiais']; ferramentas: string[]; epis: string[]; instrumentos: string[]; material: e.Material; /** Do escopo, menos os já atendidos em outra visita. */ equipamentos: EquipamentoRef[] }[];
  /** Responsável: de toda a equipe. Auxiliar: só o próprio. */ apontamentos: Apontamento[];
  documentos: DocumentoCampo[]; textoAceite: { versao: number; texto: string };
};
export type DocumentoCampo = Pick<Documento, 'id' | 'tipo' | 'numero' | 'titulo' | 'quantidade' | 'estado' | 'pendencia' | 'versao'> & { escopo: { id: Id; codigo: string } };

/* ---------- Suporte ---------- */
export type VersaoDocumento = { revisao: number; arquivo: Anexo; motivo: string | null; autor: string; criadaEm: Instante; /** Versão que foi liberada é imutável. */ liberadaEm: Instante | null; substituida: boolean };
export type Art = { numero: string; uf: e.Uf; tipo: e.TipoArt; profissional: string; registroProfissional: string | null; dataRegistro: Data | null; dataInicio: Data | null; dataTermino: Data | null; dataBaixa: Data | null; situacao: e.SituacaoArt };
export type Documento = {
  id: Id; escopo: { id: Id; codigo: string }; cliente: Ref; atendimentoId: Id | null; tipo: e.TipoDocumento; numero: string | null; titulo: string | null; quantidade: number; estado: e.EstadoDocumento;
  /** Sensível sem acesso: título, número, art e revisoes vêm vazios e `restrito` = true. */ sensivel: boolean; restrito: boolean;
  revisaoAtual: number; revisoes: VersaoDocumento[]; responsavelRevisao: Ref | null; inicioRevisao: Data | null; terminoRevisao: Data | null; diasRevisao: number | null;
  /** Primeiras datas; contam nos indicadores 6, 7 e 9. */ liberacaoTecnicaEm: Data | null; liberadoEm: Data | null; enviadoClienteEm: Data | null;
  pendencia: { motivo: string; destino: e.DestinoPendencia; abertaEm: Instante; autor: string } | null; art: Art | null; motivoCancelamento: string | null; versao: number;
};
export type SuporteLista = {
  escopo: { id: Id; codigo: string; versao: number }; os: { id: Id; numero: string }; cliente: Ref; servico: Ref; status: e.Status; statusSuporte: e.StatusSuporte | null; liberacao: 'parcial' | 'total';
  previsto: number | null; executado: number | null; liberado: number; termino: Data | null; dataLiberacao: Data | null; responsaveis: string[];
  /** Hoje − data da primeira liberação técnica ainda sem envio à Controladoria; null se já enviado. */ diasParado: number | null;
  documentosPorEstado: Partial<Record<e.EstadoDocumento, number>>; envioCliente: Data | null; envioControladoria: Data | null; devolucaoSuporte: Data | null;
};

/* ---------- Controladoria ---------- */
export type FaturamentoLista = {
  escopo: { id: Id; codigo: string; versao: number }; os: { id: Id; numero: string }; cliente: Ref; servico: Ref; statusSuporte: e.StatusSuporte | null; envioControladoria: Data; devolucaoSuporte: Data | null;
  /** devolução − envio. */ diasTrabalho: number | null; valorCentavos: number | null; faturadoCentavos: number; saldoCentavos: number | null; situacao: e.SituacaoFaturamento; notas: string[]; motivoEncerramento: string | null;
};
/** Suporte (alcance parcial) recebe só os campos sem `?`. */
export type NotaLista = { id: Id; numero: string; serie: string; tipo: e.TipoNota; dataEmissao: Data; status: e.StatusNota; cliente: Ref; escopos: { id: Id; codigo: string }[]; valorBrutoCentavos?: number | null };
export type Nota = NotaLista & {
  emitenteCnpj?: string; municipioEmissor?: string | null; chaveAcesso?: string | null; valorIbsCentavos?: number | null; valorCbsCentavos?: number | null;
  retencoes?: { tributo: e.Tributo; descricao: string | null; baseCentavos: number | null; aliquotaBp: number | null; valorCentavos: number }[]; liquidoCentavos?: number | null;
  alocacoes?: { escopo: { id: Id; codigo: string }; valorCentavos: number | null }[]; observacao?: string | null; cancelamento?: { em: Data; motivo: string; autor: string } | null;
  notaSubstituta?: { id: Id; numero: string } | null; anexo?: Anexo | null; importada: boolean; avisos: Aviso[]; versao: number;
};
export type DespesaLista = DespesaCampo & { profissional: Ref; os: { id: Id; numero: string }; atendimentoId: Id; decididaPor: string | null };
export type Tarifa = { id: Id; tipo: 'hora' | 'km'; profissional: Ref | null; valorCentavos: number; vigenciaInicio: Data; autor: string; criadoEm: Instante };
export type LancamentoCustoDetalhe = {
  id: Id; fase: 'previsto' | 'realizado'; tipo: e.TipoCusto; descricao: string; quantidade: number; tarifaCentavos: number | null; /** null = falta tarifa. */ valorCentavos: number | null;
  data: Data | null; origem: 'digitado' | 'campo'; atendimentoId: Id | null; /** Parte do escopo quando o atendimento cobre vários. */ parteBp: number; /** Despesa ainda não aprovada: conta, com destaque. */ pendente: boolean;
};
export type ResumoCusto = {
  receitaCentavos: number | null; previstoCentavos: number | null; realizadoCentavos: number | null; /** Soma do que já tem tarifa, quando incompleto. */ realizadoConhecidoCentavos: number; incompleto: boolean;
  margemPrevistaCentavos: number | null; margemPrevistaBp: number | null; margemCentavos: number | null; margemBp: number | null; desvioCentavos: number | null; desvioBp: number | null;
};
export type CustoLista = ResumoCusto & { escopo: { id: Id; codigo: string }; os: { id: Id; numero: string }; cliente: Ref; servico: Ref; termino: Data | null };
export type CustoEscopo = CustoLista & { lancamentos: LancamentoCustoDetalhe[]; rateios: { atendimentoId: Id; versao: number; manual: boolean; partes: { escopoId: Id; codigo: string; parteBp: number }[] }[]; avisos: Aviso[]; /** Versão do conjunto de custos do escopo. */ versao: number };
export type CustoOs = ResumoCusto & { os: { id: Id; numero: string }; escopos: CustoLista[] };

/* ---------- Qualidade ---------- */
export type ValorIndicador = {
  codigo: CodigoIndicador; nome: string; origem: 'automatico' | 'manual'; periodicidade: Periodicidade; unidade: Unidade; periodo: ChavePeriodo; inicio: Data; fim: Data;
  /** 1 casa decimal; null = sem dados. */ valor: number | null; faixa: Faixa | null; /** Período ainda aberto. */ parcial: boolean; faixas: Faixas; aConfirmar: boolean;
  /** Registros que entraram no cálculo; null em manual. */ considerados: number | null; excluidos: { motivo: MotivoExclusao; total: number }[];
  /** Só em prazo_suporte: média até o envio ao cliente, sem faixa. */ complementar: { nome: string; valor: number | null } | null;
  /** Só em manual. */ lancamento: { observacao: string | null; autor: string; em: Instante; versao: number } | null;
};
export type PainelIndicadores = { mes: Mes; indicadores: ValorIndicador[]; porFaixa: Record<Faixa | 'sem_dados', number> };
export type HistoricoIndicador = { codigo: CodigoIndicador; pontos: Pick<ValorIndicador, 'periodo' | 'valor' | 'faixa' | 'parcial'>[]; /** Correções de lançamento manual. */ correcoes: (HistoricoCampo & { periodo: ChavePeriodo })[] };
/** Escopos ou documentos; em vendas_meta, propostas. Para contagens, `quantidade` é o que somou. */
export type ItemComposicao = {
  tipo: 'escopo' | 'documento' | 'proposta'; id: Id; codigo: string; /** Para abrir a tela do escopo. */ escopoId: Id | null; cliente: string; servico: string | null; dataInicial: Data | null; dataFinal: Data | null;
  dias: number | null; quantidade: number | null; /** precos:ler */ valorCentavos?: number | null; incluido: boolean; exclusao: MotivoExclusao | null;
};
export type VigenciaFaixa = { vigenciaInicio: Mes; faixas: Faixas; aConfirmar: boolean; autor: string; criadoEm: Instante; motivo: string | null };
export type MetaVendas = { mes: Mes; valorCentavos: number | null; /** null = ainda sem meta. */ versao: number | null; autor: string | null };

/* ---------- Transversal ---------- */
/** Cartões da página inicial. Cada bloco só vem se o usuário puder ler o recurso. */
export type PainelInicial = {
  hoje: Data;
  comercial?: { rascunhos: number; enviadas: number; vencidas: number; aprovadasNoMes: number; /** precos:ler */ valorAprovadoNoMesCentavos?: number; metaDoMesCentavos?: number | null };
  planejamento?: { contagem: ContagemStatus; atendimentosHoje: AtendimentoLista[]; ocorrenciasRecentes: (Ocorrencia & { atendimentoId: Id; os: string })[]; assinaturasPendentes: number };
  campo?: { hoje: CampoLista[]; proximos: number };
  suporte?: { aguardandoRevisao: number; emRevisao: number; pendentes: number; aEnviarCliente: number; aEnviarControladoria: number };
  controladoria?: { aFaturar: number; parciais: number; /** escopo_valor:ler */ saldoCentavos?: number; despesasPendentes: number; notasSemValor: number };
  qualidade?: { mes: Mes; porFaixa: Record<Faixa | 'sem_dados', number>; criticos: Pick<ValorIndicador, 'codigo' | 'nome' | 'valor' | 'unidade' | 'faixa'>[] };
};
export type Notificacao = { id: Id; tipo: e.TipoNotificacao; titulo: string; texto: string | null; /** Rota do site, ex.: /campo/<id>. */ link: string | null; lida: boolean; criadoEm: Instante };
export type ListaNotificacoes = Pagina<Notificacao> & { naoLidas: number };
export type ResultadoBusca = { tipo: 'cliente' | 'proposta' | 'os' | 'escopo' | 'atendimento' | 'nota'; id: Id; titulo: string; subtitulo: string | null }[];
export type RegistroAuditoria = {
  id: Id; em: Instante; usuario: string | null; acao: 'criar' | 'alterar' | 'excluir' | 'transicao' | 'entrar' | 'entrar_falhou' | 'sair' | 'exportar' | 'acessar_sensivel'; entidade: e.Entidade; entidadeId: string | null; resumo: string; motivo: string | null;
  /** Ausentes no alcance parcial (Qualidade). */ antes?: Record<string, unknown> | null; depois?: Record<string, unknown> | null;
};
export type MapaImportacao = 'comercial' | 'planejamento' | 'suporte' | 'controladoria';
export type Importacao = {
  id: Id; ano: number; /** simulando e gravando: consulte de novo a cada 2 s. */ estado: 'simulando' | 'simulada' | 'gravando' | 'confirmada' | 'descartada' | 'falhou'; erro: string | null; arquivos: { mapa: MapaImportacao; nome: string; linhas: number }[];
  resumo: { criados: number; atualizados: number; ignorados: number; revisar: number; problemas: number }; autor: string; criadaEm: Instante; confirmadaEm: Instante | null;
};
export type GrupoUnificacao = { id: Id; tipo: 'cliente' | 'profissional' | 'responsavel_suporte'; grafias: string[]; nomeSugerido: string; destino: Ref | null; aceito: boolean | null };
export type ImportacaoDetalhe = Importacao & { unificacoes: GrupoUnificacao[] };
export type LinhaImportacao = { mapa: MapaImportacao; linha: number; codigo: string | null; situacao: 'criado' | 'atualizado' | 'ignorado' | 'revisar'; problemas: { campo: string | null; mensagem: string }[] };
export type Saude = { ok: true; banco: 'pglite' | 'postgres'; hora: Instante };
