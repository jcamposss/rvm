import type { EstadoAtendimento, EstadoDocumento, EstadoProposta } from './enums.ts';

/** Transições da seção 3 dos requisitos. As condições de negócio (motivo, datas...) ficam na API. */
type Transicao<E extends string> = { de: readonly E[]; para: E };
type Maquina<E extends string, A extends string> = Readonly<Record<A, Transicao<E>>>;

export type AcaoProposta = 'enviar' | 'aprovar' | 'recusar' | 'nova_revisao' | 'cancelar';
export const MAQUINA_PROPOSTA: Maquina<EstadoProposta, AcaoProposta> = {
  enviar: { de: ['rascunho'], para: 'enviada' },
  aprovar: { de: ['enviada'], para: 'aprovada' },
  recusar: { de: ['enviada'], para: 'recusada' },
  nova_revisao: { de: ['enviada', 'recusada'], para: 'rascunho' },
  cancelar: { de: ['rascunho', 'enviada', 'aprovada'], para: 'cancelada' },
};

export type AcaoAtendimento =
  | 'encaminhar' | 'recolher' | 'iniciar' | 'nao_realizado' | 'pausar' | 'retomar' | 'concluir' | 'reabrir' | 'cancelar';
export const MAQUINA_ATENDIMENTO: Maquina<EstadoAtendimento, AcaoAtendimento> = {
  encaminhar: { de: ['agendado'], para: 'encaminhado' },
  recolher: { de: ['encaminhado'], para: 'agendado' },
  iniciar: { de: ['encaminhado'], para: 'em_andamento' },
  nao_realizado: { de: ['encaminhado'], para: 'nao_realizado' },
  pausar: { de: ['em_andamento'], para: 'pausado' },
  retomar: { de: ['pausado'], para: 'em_andamento' },
  concluir: { de: ['em_andamento'], para: 'concluido' },
  reabrir: { de: ['concluido'], para: 'em_andamento' },
  cancelar: { de: ['agendado', 'encaminhado'], para: 'cancelado' },
};

export type AcaoDocumento =
  | 'liberar_tecnicamente' | 'desfazer_liberacao_tecnica' | 'iniciar_revisao' | 'apontar_pendencia' | 'corrigir'
  | 'liberar' | 'enviar' | 'reabrir' | 'cancelar';
export const MAQUINA_DOCUMENTO: Maquina<EstadoDocumento, AcaoDocumento> = {
  liberar_tecnicamente: { de: ['em_elaboracao'], para: 'aguardando_revisao' },
  /** Só como efeito de desfazer a liberação técnica do escopo (RF-205.e). */
  desfazer_liberacao_tecnica: { de: ['aguardando_revisao'], para: 'em_elaboracao' },
  iniciar_revisao: { de: ['aguardando_revisao'], para: 'em_revisao' },
  apontar_pendencia: { de: ['em_revisao'], para: 'pendente' },
  corrigir: { de: ['pendente'], para: 'aguardando_revisao' },
  liberar: { de: ['em_revisao'], para: 'liberado' },
  enviar: { de: ['liberado'], para: 'enviado' },
  reabrir: { de: ['liberado', 'enviado'], para: 'em_revisao' },
  cancelar: { de: ['em_elaboracao', 'aguardando_revisao', 'em_revisao', 'pendente', 'liberado'], para: 'cancelado' },
};

/** Próximo estado, ou null se a transição não existe (API: 409 transicao_invalida). */
export const transitar = <E extends string, A extends string>(m: Maquina<E, A>, estado: E, acao: A): E | null =>
  m[acao].de.includes(estado) ? m[acao].para : null;
export const acoesPossiveis = <E extends string, A extends string>(m: Maquina<E, A>, estado: E): A[] =>
  (Object.keys(m) as A[]).filter((a) => m[a].de.includes(estado));

/** Documentos que somam no "liberado" do escopo. */
export const DOCUMENTO_CONTA_LIBERADO: readonly EstadoDocumento[] = ['liberado', 'enviado'];
