import type { GrupoServico, ModeloEscopo } from '@rrvm/shared';

/**
 * Catálogo inicial: os 12 serviços em uso, com o nome dos mapas. Os modelos são ponto de partida para a equipe revisar;
 * não citam nem substituem norma, procedimento interno ou definição do responsável técnico.
 */
export type ServicoInicial = { nome: string; grupo: GrupoServico; exigeCampo: boolean; modelo: ModeloEscopo };

type Resumo = {
  /** Comece com "?" para item não obrigatório. */ atividades: string[]; materiais?: [descricao: string, quantidade: number, unidade: string][]; ferramentas?: string[]; epis?: string[]; instrumentos?: string[];
  profissionais?: [funcao: string, quantidade: number][]; dias: number | null; relatorio?: number; certificado?: number; laudo?: number; art?: number; /** Um certificado e um jogo de etiqueta por peça cotada. */ porPeca?: boolean;
};
const modelo = (r: Resumo): ModeloEscopo => ({
  atividades: r.atividades.map((a) => ({ texto: a.replace(/^\?/, ''), obrigatoria: !a.startsWith('?') })),
  materiais: (r.materiais ?? []).map(([descricao, q, unidade]) => ({ descricao, quantidadeMilesimos: q * 1000, unidade, ...(r.porPeca && descricao.startsWith('Etiqueta') && { porUnidade: true }) })),
  ferramentas: r.ferramentas ?? [], epis: r.epis ?? [], instrumentos: r.instrumentos ?? [],
  profissionais: (r.profissionais ?? []).map(([funcao, quantidade]) => ({ funcao, quantidade })), diasPlanejados: r.dias,
  previsto: { relatorio: r.relatorio ?? 0, certificado: r.certificado ?? 0, laudo: r.laudo ?? 0, art: r.art ?? 0 }, ...(r.porPeca && { previstoPorUnidade: ['certificado' as const] }),
});
const EPI = ['Capacete com jugular', 'Óculos de proteção', 'Calçado de segurança', 'Protetor auricular', 'Luvas adequadas à tarefa'];
const CHEGADA = 'Apresentar-se ao responsável do cliente e confirmar local, equipamentos e escopo';
const RISCO = 'Conferir riscos do local, permissão de trabalho e isolamento da área';
const FOTOS = 'Registrar fotos da identificação e da condição encontrada';
const ENTREGA = 'Organizar o local e revisar o resultado com o cliente';

const calibracao = (o: { oque: string; extras: string[]; ferramentas: string[]; instrumentos: string[] }): ModeloEscopo => modelo({
  atividades: [CHEGADA, RISCO, `Conferir a lista de ${o.oque} e a identificação (tag, série, faixa)`, 'Inspecionar visualmente antes do ensaio e registrar danos', ...o.extras,
    'Conferir validade e identificação dos padrões usados', 'Registrar valores encontrados e deixados em cada ponto', 'Separar e informar ao cliente os itens reprovados', '?Aplicar etiqueta com data e identificação', ENTREGA],
  materiais: [['Etiqueta de identificação', 1, 'un'], ['Vedação (fita ou anel)', 1, 'kit'], ['Pano e produto de limpeza', 1, 'kit']],
  ferramentas: ['Jogo de chaves combinadas', 'Chaves de fenda e Phillips', ...o.ferramentas], epis: EPI, instrumentos: o.instrumentos, profissionais: [['Técnico de instrumentação', 1]], dias: 1, certificado: 1, porPeca: true,
});

export const CATALOGO_INICIAL: ServicoInicial[] = [
  { nome: 'Insp. CALDEIRA', grupo: 'inspecao', exigeCampo: true, modelo: modelo({
    atividades: [CHEGADA, RISCO, 'Confirmar com o cliente que a caldeira está parada, fria, despressurizada e bloqueada para a inspeção interna', 'Reunir prontuário, registros de segurança e relatórios anteriores',
      'Conferir placa de identificação e dados do equipamento', 'Inspecionar o lado externo: isolamento, suportes, conexões e vazamentos', 'Inspecionar o lado interno: tubos, espelhos, fornalha, corrosão e incrustação',
      'Verificar dispositivos de segurança, nível e pressão', '?Medir espessura nos pontos definidos', '?Acompanhar teste hidrostático, quando definido pelo responsável técnico', FOTOS, 'Listar recomendações e prazos para o relatório', ENTREGA],
    materiais: [['Acoplante para ultrassom', 1, 'un'], ['Marcador industrial', 2, 'un'], ['Juntas de vedação, conforme o equipamento', 1, 'jogo']], ferramentas: ['Lanterna de inspeção', 'Espelho de inspeção', 'Escova de aço', 'Jogo de chaves', 'Cadeado e etiqueta de bloqueio'],
    epis: [...EPI, 'Macacão', 'Máscara contra poeira', 'Cinto e trava-quedas, se houver altura'], instrumentos: ['Medidor de espessura por ultrassom', 'Manômetro padrão', 'Trena', 'Detector de gases, se houver espaço confinado'],
    profissionais: [['Responsável técnico habilitado', 1], ['Inspetor', 1], ['Auxiliar', 1]], dias: 2, relatorio: 1, art: 1 }) },
  { nome: 'Insp.', grupo: 'inspecao', exigeCampo: true, modelo: modelo({
    atividades: [CHEGADA, RISCO, 'Conferir placa, tag e documentos do equipamento', 'Inspecionar o lado externo: corrosão, deformação, suportes e conexões', '?Inspecionar o lado interno, com o equipamento liberado pelo cliente',
      '?Medir espessura nos pontos definidos', '?Realizar os ensaios previstos no escopo', 'Verificar válvulas de segurança e instrumentos ligados ao equipamento', FOTOS, 'Listar recomendações e prazos para o relatório', ENTREGA],
    materiais: [['Acoplante para ultrassom', 1, 'un'], ['Marcador industrial', 1, 'un']], ferramentas: ['Lanterna de inspeção', 'Espelho de inspeção', 'Escova de aço', 'Jogo de chaves'], epis: EPI,
    instrumentos: ['Medidor de espessura por ultrassom', 'Trena', 'Paquímetro'], profissionais: [['Inspetor', 1], ['Auxiliar', 1]], dias: 1, relatorio: 1 }) },
  { nome: 'Calib.PSV', grupo: 'instrumentacao', exigeCampo: true, modelo: calibracao({ oque: 'válvulas de segurança', extras: ['Registrar a pressão de ajuste informada pelo cliente', 'Desmontar, limpar e avaliar sede, disco e mola, se previsto', 'Ensaiar abertura, fechamento e estanqueidade em bancada', '?Ajustar e lacrar a válvula'],
    ferramentas: ['Torquímetro', 'Dispositivo de lapidação', 'Lacre e alicate de lacre'], instrumentos: ['Bancada de teste de válvulas', 'Manômetro padrão'] }) },
  { nome: 'Calib.PI', grupo: 'instrumentacao', exigeCampo: true, modelo: calibracao({ oque: 'indicadores de pressão', extras: ['Verificar o zero e a condição do ponteiro ou visor', 'Comparar com o padrão em pontos distribuídos na faixa, subindo e descendo', '?Ajustar e repetir as leituras'],
    ferramentas: ['Conexões e adaptadores', 'Saca-ponteiro'], instrumentos: ['Bomba de comparação', 'Manômetro ou calibrador de pressão padrão'] }) },
  { nome: 'Calib.', grupo: 'instrumentacao', exigeCampo: true, modelo: calibracao({ oque: 'instrumentos', extras: ['Aguardar a estabilização na condição ambiente e registrar temperatura', 'Comparar com o padrão adequado à grandeza e à faixa', '?Ajustar e repetir as leituras'],
    ferramentas: ['Conexões, cabos e adaptadores'], instrumentos: ['Padrão adequado à grandeza (pressão, temperatura, elétrica ou dimensional)', 'Termo-higrômetro'] }) },
  { nome: 'Eletr.', grupo: 'eletrica', exigeCampo: true, modelo: modelo({
    atividades: [CHEGADA, RISCO, 'Definir com o cliente os circuitos do serviço e os horários de desligamento', 'Desenergizar, bloquear, sinalizar e confirmar ausência de tensão antes de intervir', 'Inspecionar painéis: identificação, aperto, aquecimento e limpeza',
      '?Medir isolação e continuidade', '?Medir aterramento', '?Fazer termografia com carga', 'Executar o serviço previsto no escopo', 'Reenergizar com autorização e testar o funcionamento', FOTOS, ENTREGA],
    materiais: [['Fita isolante', 2, 'rolo'], ['Terminais e conectores', 1, 'kit'], ['Etiquetas de identificação de circuito', 1, 'kit']], ferramentas: ['Ferramentas isoladas', 'Kit de bloqueio e etiquetagem', 'Alicate de crimpar', 'Torquímetro'],
    epis: ['Capacete classe para eletricidade', 'Óculos ou protetor facial', 'Luvas isolantes com luva de cobertura', 'Vestimenta para risco elétrico', 'Calçado de segurança sem partes metálicas'],
    instrumentos: ['Multímetro', 'Detector de tensão', 'Alicate amperímetro', 'Megômetro', 'Terrômetro', 'Termovisor'], profissionais: [['Eletricista autorizado', 2]], dias: 1, relatorio: 1 }) },
  { nome: 'Manut.', grupo: 'outros', exigeCampo: true, modelo: modelo({
    atividades: [CHEGADA, RISCO, 'Confirmar o defeito relatado e registrar a condição inicial', 'Bloquear fontes de energia antes de intervir', 'Desmontar, limpar e avaliar as partes', 'Substituir ou reparar os itens previstos', '?Listar peças adicionais para aprovação do cliente',
      'Montar, ajustar e testar em operação', FOTOS, 'Anotar peças trocadas e recomendações', ENTREGA],
    materiais: [['Peças de reposição, conforme a proposta', 1, 'jogo'], ['Juntas e vedação', 1, 'kit'], ['Lubrificante e desengraxante', 1, 'kit']], ferramentas: ['Caixa de ferramentas mecânicas', 'Torquímetro', 'Extrator', 'Cadeado e etiqueta de bloqueio'], epis: EPI,
    instrumentos: ['Paquímetro', 'Multímetro', 'Manômetro'], profissionais: [['Mecânico de manutenção', 1], ['Auxiliar', 1]], dias: 2, relatorio: 1 }) },
  { nome: 'Seg. Trab.', grupo: 'outros', exigeCampo: true, modelo: modelo({
    atividades: [CHEGADA, 'Definir setores, funções e pessoa de contato para a visita', 'Reunir documentos existentes de segurança e saúde no trabalho', 'Percorrer os setores e registrar perigos e controles existentes', 'Conversar com trabalhadores sobre a rotina, sem registrar dado de saúde individual',
      '?Medir ruído, calor ou outros agentes previstos', FOTOS, 'Revisar as informações com o contato do cliente', 'Listar pendências de documentos', ENTREGA],
    materiais: [['Formulários de levantamento', 1, 'jogo'], ['Pilhas ou baterias dos medidores', 1, 'jogo']], ferramentas: ['Prancheta ou tablet', 'Tripé'], epis: EPI, instrumentos: ['Dosímetro ou medidor de nível sonoro', 'Medidor de estresse térmico', 'Luxímetro'],
    profissionais: [['Técnico ou engenheiro de segurança', 1]], dias: 2, laudo: 1 }) },
  { nome: 'Treinamento', grupo: 'outros', exigeCampo: true, modelo: modelo({
    atividades: ['Confirmar tema, carga horária, turma, local e recursos com o cliente', 'Conferir lista de participantes', 'Preparar material didático e avaliação', 'Colher lista de presença por período', 'Ministrar conteúdo teórico', '?Conduzir parte prática com área preparada',
      'Aplicar avaliação', 'Registrar fotos da turma, com autorização', 'Entregar lista, avaliações e resultado para emissão dos certificados'],
    materiais: [['Apostila', 10, 'un'], ['Lista de presença e avaliação', 1, 'jogo'], ['Caneta', 10, 'un']], ferramentas: ['Projetor', 'Notebook', 'Extensão elétrica'], epis: ['EPIs da parte prática, conforme o tema'], instrumentos: [],
    profissionais: [['Instrutor', 1]], dias: 1, certificado: 10 }) },
  { nome: 'Acerto de NF', grupo: 'outros', exigeCampo: false, modelo: modelo({
    atividades: ['Conferir contrato, período e valor combinado', 'Reunir pedido de compra ou autorização do cliente', 'Encaminhar à Controladoria com as observações'], profissionais: [['Administrativo', 1]], dias: 30 }) },
  { nome: 'Adequação e Proc.', grupo: 'outros', exigeCampo: true, modelo: modelo({
    atividades: [CHEGADA, 'Levantar a situação atual e os documentos existentes', 'Comparar com os requisitos combinados no escopo', 'Registrar lacunas com fotos e local', 'Propor ações, responsáveis e prioridade', 'Redigir ou revisar os procedimentos previstos', 'Validar as propostas com o cliente', ENTREGA],
    ferramentas: ['Notebook', 'Trena'], epis: EPI, instrumentos: ['Câmera'], profissionais: [['Engenheiro ou técnico responsável', 1]], dias: 5, relatorio: 1 }) },
  { nome: 'Assess. Tecnica', grupo: 'outros', exigeCampo: true, modelo: modelo({
    atividades: ['Confirmar objetivo, perguntas a responder e entregável com o cliente', 'Reunir documentos e histórico', '?Visitar o local e registrar a condição encontrada', 'Analisar as informações e discutir alternativas', 'Consolidar parecer e recomendações', 'Apresentar o resultado ao cliente'],
    ferramentas: ['Notebook'], epis: EPI, instrumentos: ['Câmera'], profissionais: [['Engenheiro responsável', 1]], dias: 3, relatorio: 1 }) },
];
