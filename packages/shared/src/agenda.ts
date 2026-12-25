import type { EstadoAtendimento } from './enums.ts';
import type { Data } from './datas.ts';

export type Reserva = {
  id: string; estado: EstadoAtendimento; dataInicio: Data; dataFim: Data;
  /** 'HH:MM'; só contam quando os dois atendimentos são de um único dia e têm as duas horas. */
  horaInicio: string | null; horaFim: string | null;
  profissionalIds: string[]; veiculoId: string | null;
};
export type Conflito = { atendimentoId: string; profissionalIds: string[]; veiculoId: string | null };

const ocupa = (e: EstadoAtendimento) => e !== 'cancelado' && e !== 'concluido' && e !== 'nao_realizado';
function sobrepoe(a: Reserva, b: Reserva): boolean {
  if (a.dataFim < b.dataInicio || b.dataFim < a.dataInicio) return false;
  const comHora = [a, b].every((r) => r.dataInicio === r.dataFim && r.horaInicio && r.horaFim);
  return !comHora || (a.horaInicio! < b.horaFim! && b.horaInicio! < a.horaFim!);
}
export function acharConflitos(novo: Reserva, existentes: Reserva[]): Conflito[] {
  return existentes.flatMap((e) => {
    if (e.id === novo.id || !ocupa(e.estado) || !sobrepoe(novo, e)) return [];
    const profissionalIds = e.profissionalIds.filter((p) => novo.profissionalIds.includes(p));
    const veiculoId = novo.veiculoId && novo.veiculoId === e.veiculoId ? novo.veiculoId : null;
    return profissionalIds.length || veiculoId ? [{ atendimentoId: e.id, profissionalIds, veiculoId }] : [];
  });
}
