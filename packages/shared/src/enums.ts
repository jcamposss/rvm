/** Enums do domínio: o objeto de rótulos é a fonte; a lista e o tipo saem dele. */
const chaves = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

export const ROTULO_PERFIL = {
  admin: 'Administrador', comercial: 'Comercial', planejamento: 'Planejamento', tecnico: 'Técnico',
  suporte: 'Suporte ao Cliente', controladoria: 'Controladoria', qualidade: 'Qualidade', diretoria: 'Diretoria',
} as const;
export type Perfil = keyof typeof ROTULO_PERFIL;
export const PERFIS = chaves(ROTULO_PERFIL);

export const ROTULO_TIPO_PROPOSTA = { SPOT: 'Spot', CONTRATO: 'Contrato' } as const;
export type TipoProposta = keyof typeof ROTULO_TIPO_PROPOSTA;
export const TIPOS_PROPOSTA = chaves(ROTULO_TIPO_PROPOSTA);

export const ROTULO_ESTADO_PROPOSTA = {
  rascunho: 'Rascunho', enviada: 'Enviada', aprovada: 'Aprovada', recusada: 'Recusada', cancelada: 'Cancelada',
} as const;
export type EstadoProposta = keyof typeof ROTULO_ESTADO_PROPOSTA;
export const ESTADOS_PROPOSTA = chaves(ROTULO_ESTADO_PROPOSTA);

export const ROTULO_ESTADO_ATENDIMENTO = {
  agendado: 'Agendado', encaminhado: 'Encaminhado', em_andamento: 'Em andamento', pausado: 'Pausado',
  concluido: 'Concluído', nao_realizado: 'Não realizado', cancelado: 'Cancelado',
} as const;
export type EstadoAtendimento = keyof typeof ROTULO_ESTADO_ATENDIMENTO;
export const ESTADOS_ATENDIMENTO = chaves(ROTULO_ESTADO_ATENDIMENTO);

export const ROTULO_ESTADO_DOCUMENTO = {
  em_elaboracao: 'Em elaboração', aguardando_revisao: 'Aguardando revisão', em_revisao: 'Em revisão',
  pendente: 'Pendente', liberado: 'Liberado', enviado: 'Enviado ao cliente', cancelado: 'Cancelado',
} as const;
export type EstadoDocumento = keyof typeof ROTULO_ESTADO_DOCUMENTO;
export const ESTADOS_DOCUMENTO = chaves(ROTULO_ESTADO_DOCUMENTO);

export const ROTULO_TIPO_DOCUMENTO = { relatorio: 'Relatório', certificado: 'Certificado', laudo: 'Laudo', art: 'ART' } as const;
export type TipoDocumento = keyof typeof ROTULO_TIPO_DOCUMENTO;
export const TIPOS_DOCUMENTO = chaves(ROTULO_TIPO_DOCUMENTO);

export const ROTULO_DESTINO_PENDENCIA = { planejamento: 'Planejamento', tecnico: 'Técnico', cliente: 'Cliente' } as const;
export type DestinoPendencia = keyof typeof ROTULO_DESTINO_PENDENCIA;
export const DESTINOS_PENDENCIA = chaves(ROTULO_DESTINO_PENDENCIA);

/** Status geral do escopo, SEMPRE calculado (12 regras do briefing). */
export const ROTULO_STATUS = {
  cancelado: 'Cancelado', aguardando_suprimentos: 'Aguardando Suprimentos', reagendar: 'Reagendar', finalizado: 'Finalizado',
  relatorio: 'Relatório', executado_revisar_escopo: 'Executado (Revisar Escopo)', devolvido: 'Devolvido',
  aguardando_cliente: 'Aguardando Cliente', agendar: 'Agendar', agendado: 'Agendado', em_atendimento: 'Em atendimento',
  executado: 'Executado',
} as const;
export type Status = keyof typeof ROTULO_STATUS;
export const STATUS = chaves(ROTULO_STATUS);

export const ROTULO_STATUS_ESCOPO = {
  finalizado: 'Finalizado', pendencia: 'Pendência', pendencia_revisar_escopo: 'Pendência (Revisar Escopo)',
} as const;
export type StatusEscopo = keyof typeof ROTULO_STATUS_ESCOPO;
export const STATUS_ESCOPO = chaves(ROTULO_STATUS_ESCOPO);

export const ROTULO_STATUS_SUPORTE = { finalizado: 'Finalizado', pendencia: 'Pendência' } as const;
export type StatusSuporte = keyof typeof ROTULO_STATUS_SUPORTE;
export const STATUS_SUPORTE = chaves(ROTULO_STATUS_SUPORTE);

export const ROTULO_MATERIAL = {
  nao_aplicavel: 'Não aplicável', aguardando_material: 'Aguardando Material', aguardando_cliente: 'Aguardando Cliente',
  entregue: 'Entregue', devolvido: 'Devolvido',
} as const;
export type Material = keyof typeof ROTULO_MATERIAL;
export const MATERIAIS = chaves(ROTULO_MATERIAL);

export const ROTULO_GRUPO_SERVICO = {
  eletrica: 'Elétrica', inspecao: 'Inspeção', instrumentacao: 'Instrumentação', outros: 'Outros',
} as const;
export type GrupoServico = keyof typeof ROTULO_GRUPO_SERVICO;
export const GRUPOS_SERVICO = chaves(ROTULO_GRUPO_SERVICO);

export const ROTULO_NATUREZA = { servico: 'Serviço', mercadoria: 'Mercadoria' } as const;
export type Natureza = keyof typeof ROTULO_NATUREZA;
export const NATUREZAS = chaves(ROTULO_NATUREZA);

export const ROTULO_FATURAMENTO = {
  a_faturar: 'A faturar', parcial: 'Faturado parcial', faturado: 'Faturado', encerrado: 'Encerrado com saldo',
  valor_nao_informado: 'Valor não informado', sem_valor: 'Sem valor',
} as const;
export type SituacaoFaturamento = keyof typeof ROTULO_FATURAMENTO;
export const SITUACOES_FATURAMENTO = chaves(ROTULO_FATURAMENTO);

export const ROTULO_TIPO_NOTA = { servico: 'Serviço', produto: 'Produto' } as const;
export type TipoNota = keyof typeof ROTULO_TIPO_NOTA;
export const TIPOS_NOTA = chaves(ROTULO_TIPO_NOTA);

export const ROTULO_STATUS_NOTA = { valida: 'Válida', cancelada: 'Cancelada' } as const;
export type StatusNota = keyof typeof ROTULO_STATUS_NOTA;
export const STATUS_NOTA = chaves(ROTULO_STATUS_NOTA);

export const ROTULO_TRIBUTO = {
  iss: 'ISS', inss: 'INSS', irrf: 'IRRF', pis: 'PIS', cofins: 'COFINS', csll: 'CSLL', outro: 'Outro',
} as const;
export type Tributo = keyof typeof ROTULO_TRIBUTO;
export const TRIBUTOS = chaves(ROTULO_TRIBUTO);

export const ROTULO_CATEGORIA_DESPESA = {
  hospedagem: 'Hospedagem', alimentacao: 'Alimentação', pedagio: 'Pedágio', combustivel: 'Combustível',
  transporte: 'Transporte', outros: 'Outros',
} as const;
export type CategoriaDespesa = keyof typeof ROTULO_CATEGORIA_DESPESA;
export const CATEGORIAS_DESPESA = chaves(ROTULO_CATEGORIA_DESPESA);

/** "adiantamento" fica fora da v1 (decisão 11 do briefing). */
export const ROTULO_FORMA_PAGAMENTO = { colaborador: 'Pago pelo colaborador', empresa: 'Pago pela empresa' } as const;
export type FormaPagamento = keyof typeof ROTULO_FORMA_PAGAMENTO;
export const FORMAS_PAGAMENTO = chaves(ROTULO_FORMA_PAGAMENTO);

export const ROTULO_SITUACAO_DESPESA = { pendente: 'Pendente', aprovada: 'Aprovada', recusada: 'Recusada' } as const;
export type SituacaoDespesa = keyof typeof ROTULO_SITUACAO_DESPESA;
export const SITUACOES_DESPESA = chaves(ROTULO_SITUACAO_DESPESA);

export const ROTULO_TIPO_CUSTO = { hora: 'Hora-homem', km: 'Km', material: 'Material', despesa: 'Despesa' } as const;
export type TipoCusto = keyof typeof ROTULO_TIPO_CUSTO;
export const TIPOS_CUSTO = chaves(ROTULO_TIPO_CUSTO);

export const ROTULO_TIPO_SERVICO_OS = {
  ensaio: 'Ensaio', calibracao: 'Calibração', inspecao: 'Inspeção', manutencao: 'Manutenção',
  levantamento_tecnico: 'Levantamento técnico', treinamento: 'Treinamento', sst: 'SST', emergencial: 'Emergencial',
  visita_tecnica: 'Visita técnica', outros: 'Outros',
} as const;
export type TipoServicoOs = keyof typeof ROTULO_TIPO_SERVICO_OS;
export const TIPOS_SERVICO_OS = chaves(ROTULO_TIPO_SERVICO_OS);

/** Testes do formulário de OS. A chave do teste é única em todo o sistema ("grupo.teste"). */
export const GRUPOS_TESTE = {
  inspecoes: { rotulo: 'Inspeções', testes: {
    'inspecoes.externa': 'Externa', 'inspecoes.interna': 'Interna', 'inspecoes.hidrostatico': 'Teste hidrostático',
    'inspecoes.pneumatico': 'Teste pneumático', 'inspecoes.estanqueidade': 'Teste de estanqueidade',
    'inspecoes.videoscopia': 'Videoscopia', 'inspecoes.replica_campo': 'Réplica em campo' } },
  end: { rotulo: 'END', testes: {
    'end.lp': 'LP', 'end.pm': 'PM', 'end.me': 'ME', 'end.us': 'US', 'end.teste_pontos': 'Teste de pontos',
    'end.replica_metalografica': 'Réplica metalográfica', 'end.outros': 'Outros' } },
  instrumentos: { rotulo: 'Instrumentos', testes: {
    'instrumentos.inspecao_visual': 'Inspeção visual', 'instrumentos.calibracao': 'Ensaio / Calibração',
    'instrumentos.manutencao': 'Manutenção', 'instrumentos.instalacao': 'Instalação' } },
  eletrica: { rotulo: 'Elétrica', testes: {
    'eletrica.inspecao': 'Inspeção', 'eletrica.instalacao': 'Instalação', 'eletrica.manutencao': 'Manutenção',
    'eletrica.outros': 'Outros' } },
  caldeiraria: { rotulo: 'Caldeiraria', testes: {
    'caldeiraria.fabricacao': 'Fabricação', 'caldeiraria.manutencao': 'Manutenção',
    'caldeiraria.instalacao': 'Instalação', 'caldeiraria.outros': 'Outros' } },
  sst: { rotulo: 'SST', testes: {
    'sst.ppp': 'PPP (dados de apoio)', 'sst.pgr': 'PGR', 'sst.ensaios': 'Ensaios', 'sst.ruido': 'Ruído',
    'sst.calor': 'Calor', 'sst.outros': 'Outros' } },
  treinamentos: { rotulo: 'Treinamentos', testes: {
    'treinamentos.nr5': 'NR-5', 'treinamentos.nr10': 'NR-10', 'treinamentos.nr11': 'NR-11', 'treinamentos.nr12': 'NR-12',
    'treinamentos.nr13': 'NR-13', 'treinamentos.cep': 'CEP', 'treinamentos.brigada': 'Brigada',
    'treinamentos.outros': 'Outros' } },
} as const;
export type GrupoTeste = keyof typeof GRUPOS_TESTE;
export type Teste = { [G in GrupoTeste]: keyof (typeof GRUPOS_TESTE)[G]['testes'] }[GrupoTeste];
export const ROTULO_TESTE = Object.assign({}, ...Object.values(GRUPOS_TESTE).map((g) => g.testes)) as Record<Teste, string>;
export const TESTES = chaves(ROTULO_TESTE);

export const ROTULO_OCORRENCIA = {
  atraso: 'Atraso', acesso: 'Problema de acesso', seguranca: 'Condição insegura', equipamento: 'Problema no equipamento',
  material: 'Falta de material', cliente: 'Solicitação do cliente', outros: 'Outros',
} as const;
export type TipoOcorrencia = keyof typeof ROTULO_OCORRENCIA;
export const TIPOS_OCORRENCIA = chaves(ROTULO_OCORRENCIA);

export const ROTULO_AVARIA = { avaria: 'Avaria', reprovacao: 'Reprovação' } as const;
export type TipoAvaria = keyof typeof ROTULO_AVARIA;
export const TIPOS_AVARIA = chaves(ROTULO_AVARIA);

export const ROTULO_DISPENSA_ASSINATURA = {
  ausente: 'Cliente ausente', recusou: 'Cliente recusou assinar', remoto: 'Atendimento remoto',
} as const;
export type DispensaAssinatura = keyof typeof ROTULO_DISPENSA_ASSINATURA;
export const DISPENSAS_ASSINATURA = chaves(ROTULO_DISPENSA_ASSINATURA);

export const ROTULO_FINALIDADE_ANEXO = {
  foto: 'Foto', checklist: 'Foto do checklist', avaria: 'Foto de avaria', comprovante: 'Comprovante de despesa',
  documento: 'Documento técnico', nota: 'Nota fiscal', via_assinada: 'Via assinada', outro: 'Outro',
} as const;
export type FinalidadeAnexo = keyof typeof ROTULO_FINALIDADE_ANEXO;
export const FINALIDADES_ANEXO = chaves(ROTULO_FINALIDADE_ANEXO);

export const ROTULO_TIPO_NR13 = { caldeira: 'Caldeira', vaso: 'Vaso de pressão', tubulacao: 'Tubulação', tanque: 'Tanque' } as const;
export type TipoNr13 = keyof typeof ROTULO_TIPO_NR13;
export const TIPOS_NR13 = chaves(ROTULO_TIPO_NR13);

export const ROTULO_SITUACAO_ART = { registrada: 'Registrada', baixada: 'Baixada', cancelada: 'Cancelada', nula: 'Nula' } as const;
export type SituacaoArt = keyof typeof ROTULO_SITUACAO_ART;
export const SITUACOES_ART = chaves(ROTULO_SITUACAO_ART);

export const ROTULO_TIPO_ART = { obra_servico: 'Obra ou serviço', multipla: 'Múltipla', cargo_funcao: 'Cargo ou função' } as const;
export type TipoArt = keyof typeof ROTULO_TIPO_ART;
export const TIPOS_ART = chaves(ROTULO_TIPO_ART);

export const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'] as const;
export type Uf = (typeof UFS)[number];

/** Notificações internas e quem recebe (sempre exceto o autor da ação). */
export const ROTULO_NOTIFICACAO = {
  atendimento_encaminhado: 'Novo atendimento',            // equipe do atendimento
  atendimento_alterado: 'Atendimento alterado',           // equipe, se já encaminhado (data, equipe, cancelamento, recolhido)
  atendimento_nao_realizado: 'Atendimento não realizado', // perfil planejamento
  atendimento_concluido: 'Atendimento concluído',         // perfil planejamento
  ocorrencia: 'Ocorrência em campo',                      // perfil planejamento
  documentos_para_revisao: 'Documentos para revisar',     // perfil suporte
  documento_pendente: 'Documento com pendência',          // destino: planejamento ou técnico responsável; "cliente" → suporte
  escopo_para_faturar: 'Escopo para faturar',             // perfil controladoria
  escopo_devolvido: 'Escopo devolvido pela Controladoria', // perfil suporte
  proposta_aprovada: 'Proposta aprovada',                 // perfil planejamento
} as const;
export type TipoNotificacao = keyof typeof ROTULO_NOTIFICACAO;
export const TIPOS_NOTIFICACAO = chaves(ROTULO_NOTIFICACAO);

export const ENTIDADES = ['cliente','equipamento','servico','proposta','os','escopo','atendimento','documento','nota','despesa',
  'custo','tarifa','indicador','meta_vendas','profissional','veiculo','usuario','configuracao','importacao','sessao'] as const;
export type Entidade = (typeof ENTIDADES)[number];
export const ROTULO_ENTIDADE: Record<Entidade, string> = {
  cliente: 'Cliente', equipamento: 'Equipamento', servico: 'Serviço', proposta: 'Proposta', os: 'OS', escopo: 'Escopo',
  atendimento: 'Atendimento', documento: 'Documento', nota: 'Nota', despesa: 'Despesa', custo: 'Custo', tarifa: 'Tarifa de custo',
  indicador: 'Indicador', meta_vendas: 'Meta de vendas', profissional: 'Profissional', veiculo: 'Veículo', usuario: 'Usuário',
  configuracao: 'Configuração', importacao: 'Importação', sessao: 'Sessão',
};
