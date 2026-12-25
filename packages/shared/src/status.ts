import type { EstadoAtendimento, Material, Status, StatusEscopo, StatusSuporte } from './enums.ts';
import { type Data, somarDias, dataSP } from './datas.ts';

/** null = não informado; 0 é valor. ART é controlada, mas não entra na soma. */
export type Quantidades = { relatorio: number | null; certificado: number | null; laudo: number | null; art: number | null };
export function somaDocumentos(q: Quantidades): number | null {
  const v = [q.relatorio, q.certificado, q.laudo].filter((x) => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}

export function calcularStatusEscopo(previsto: number | null, executado: number | null): StatusEscopo | null {
  if (previsto == null || executado == null) return null;
  if (previsto === executado) return 'finalizado';
  return executado > previsto ? 'pendencia_revisar_escopo' : 'pendencia';
}
/** Vazio até a primeira liberação técnica, parcial ou total (D4 e RF-401.b). */
export function calcularStatusSuporte(previsto: number | null, liberado: number, houveLiberacaoTecnica: boolean): StatusSuporte | null {
  if (!houveLiberacaoTecnica || previsto == null) return null;
  return previsto === liberado ? 'finalizado' : 'pendencia';
}

export type EntradaStatus = {
  cancelado: boolean; material: Material; statusEscopo: StatusEscopo | null; dataLiberacao: Data | null;
  inicio: Data | null; termino: Data | null; hoje: Data;
};
/** As 12 regras do briefing, na ordem. Não altere a ordem. */
export function calcularStatus(e: EntradaStatus): Status {
  if (e.cancelado) return 'cancelado';
  if (e.material === 'aguardando_material') return 'aguardando_suprimentos';
  if (e.statusEscopo === 'pendencia') return 'reagendar';
  if (e.dataLiberacao) return 'finalizado';
  if (e.statusEscopo === 'finalizado') return 'relatorio';
  if (e.statusEscopo === 'pendencia_revisar_escopo') return 'executado_revisar_escopo';
  if (e.material === 'devolvido') return 'devolvido';
  if (e.material === 'aguardando_cliente') return 'aguardando_cliente';
  if (!e.inicio) return 'agendar';
  if (!e.termino) return e.inicio > e.hoje ? 'agendado' : 'em_atendimento';
  return 'executado';
}

export type AtendimentoParaStatus = {
  estado: EstadoAtendimento; dataInicio: Data; inicioReal: string | null; terminoReal: string | null; executado: Quantidades | null;
};
export type DatasEscopo = { inicio: Data | null; termino: Data | null; executado: number | null; atrasado: boolean };
/** Decisão D3: o que os atendimentos (ou a conclusão administrativa, B1) entregam à regra de status. */
export function derivarDatas(atendimentos: AtendimentoParaStatus[], hoje: Data, conclusaoAdministrativa: Data | null = null): DatasEscopo {
  if (conclusaoAdministrativa) return { inicio: conclusaoAdministrativa, termino: conclusaoAdministrativa, executado: 0, atrasado: false };
  const validos = atendimentos.filter((a) => a.estado !== 'cancelado' && a.estado !== 'nao_realizado');
  const inicios = validos.flatMap((a) => (a.inicioReal ? [dataSP(a.inicioReal)] : [])).sort();
  const todosConcluidos = validos.length > 0 && validos.every((a) => a.estado === 'concluido');
  const termino = todosConcluidos ? (validos.flatMap((a) => (a.terminoReal ? [dataSP(a.terminoReal)] : [])).sort().at(-1) ?? null) : null;
  let executado: number | null = null;
  if (termino) for (const a of validos) {
    const n = a.executado && somaDocumentos(a.executado);
    if (n != null) executado = (executado ?? 0) + n;
  }
  if (inicios[0]) return { inicio: inicios[0], termino, executado, atrasado: false };
  const planejada = validos.filter((a) => a.estado !== 'concluido').map((a) => a.dataInicio).sort()[0] ?? null;
  const atrasado = planejada != null && planejada < hoje;
  return { inicio: atrasado ? null : planejada, termino, executado, atrasado };
}

/** Escopos de contrato com mês futuro ficam ocultos na fila até 30 dias antes (B5). */
export const escopoFuturo = (mesReferencia: string | null, hoje: Data): boolean =>
  mesReferencia != null && somarDias(`${mesReferencia}-01`, -30) > hoje;
