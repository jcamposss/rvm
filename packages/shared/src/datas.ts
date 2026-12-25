/** Datas de calendário são texto 'AAAA-MM-DD'; instantes são ISO UTC. "Hoje" é sempre em São Paulo. */
export const FUSO = 'America/Sao_Paulo';
export type Data = string;
export type Mes = string;

const fmtData = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' });

export const dataSP = (instante: Date | string): Data => fmtData.format(new Date(instante));
export const hojeSP = (agora: Date = new Date()): Data => dataSP(agora);
export const mesDe = (data: Data): Mes => data.slice(0, 7);

const utc = (d: Data) => Date.parse(`${d}T00:00:00Z`);
export const dataValida = (d: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(utc(d)) && new Date(utc(d)).toISOString().startsWith(d);

/** Dias corridos entre duas datas; mesma data = 0. */
export const diasEntre = (inicio: Data, fim: Data): number => Math.round((utc(fim) - utc(inicio)) / 86_400_000);
export const somarDias = (d: Data, dias: number): Data => new Date(utc(d) + dias * 86_400_000).toISOString().slice(0, 10);
export const somarMeses = (m: Mes, n: number): Mes => {
  const total = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1 + n;
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${String((total % 12) + 1).padStart(2, '0')}`;
};
export const ultimoDia = (m: Mes): Data => somarDias(`${somarMeses(m, 1)}-01`, -1);

export type Periodicidade = 'mensal' | 'trimestral' | 'semestral' | 'anual';
export const ROTULO_PERIODICIDADE: Record<Periodicidade, string> = {
  mensal: 'Mensal', trimestral: 'Trimestral', semestral: 'Semestral', anual: 'Anual',
};
const MESES_PERIODO: Record<Periodicidade, number> = { mensal: 1, trimestral: 3, semestral: 6, anual: 12 };

/** Chaves: '2026-07', '2026-T3', '2026-S2', '2026'. */
export const RE_PERIODO = /^\d{4}(-(0[1-9]|1[0-2])|-T[1-4]|-S[12])?$/;
export type ChavePeriodo = string;

export function periodoDoMes(m: Mes, p: Periodicidade): ChavePeriodo {
  const ano = m.slice(0, 4);
  const mes = Number(m.slice(5, 7));
  if (p === 'mensal') return m;
  if (p === 'trimestral') return `${ano}-T${Math.ceil(mes / 3)}`;
  if (p === 'semestral') return `${ano}-S${Math.ceil(mes / 6)}`;
  return ano;
}
export function periodicidadeDaChave(chave: ChavePeriodo): Periodicidade {
  if (!RE_PERIODO.test(chave)) throw new Error(`Período inválido: ${chave}`);
  if (chave.length === 4) return 'anual';
  return chave[5] === 'T' ? 'trimestral' : chave[5] === 'S' ? 'semestral' : 'mensal';
}
export function intervaloDoPeriodo(chave: ChavePeriodo): { inicio: Data; fim: Data } {
  const p = periodicidadeDaChave(chave);
  const n = MESES_PERIODO[p];
  const indice = p === 'anual' ? 0 : p === 'mensal' ? Number(chave.slice(5)) - 1 : Number(chave[6]) - 1;
  const m1 = somarMeses(`${chave.slice(0, 4)}-01`, indice * n);
  return { inicio: `${m1}-01`, fim: ultimoDia(somarMeses(m1, n - 1)) };
}

export const formatarData = (d: Data | null | undefined): string => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const fmtDataHora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, dateStyle: 'short', timeStyle: 'short' });
export const formatarDataHora = (i: string | Date | null | undefined): string => (i ? fmtDataHora.format(new Date(i)) : '');
