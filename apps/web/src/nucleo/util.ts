import { dataSP, FUSO, type Data, hojeSP, diasEntre, somarDias } from '@rrvm/shared';

export const juntar = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
export const novoId = (): string => crypto.randomUUID();
export const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`;

/** "1.234,5" × escala → inteiro. null = vazio ou inválido. Aceita ponto como decimal quando não parece milhar. */
export function lerDecimal(texto: string, escala: number): number | null {
  const t = texto.replace(/[\s\u00a0]/g, '');
  const n = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
  if (!/^\d+(\.\d+)?$/.test(n)) return null;
  const v = Math.round(Number(n) * escala);
  return Number.isSafeInteger(v) ? v : null;
}
export const escreverDecimal = (v: number | null | undefined, escala: number, minimo = 0): string =>
  v == null ? '' : (v / escala).toLocaleString('pt-BR', { minimumFractionDigits: minimo, maximumFractionDigits: Math.round(Math.log10(escala)), useGrouping: false });
export const formatarQuantidade = (milesimos: number) => (milesimos / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
export const formatarKm = (metros: number) => `${(metros / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;
export const formatarNumero = (n: number | null | undefined) => (n == null ? '' : n.toLocaleString('pt-BR'));

const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' });
export const formatarHora = (i: string) => hora.format(new Date(i));
/** Valor de <input type="datetime-local"> sempre no horário de São Paulo, qualquer que seja o fuso do aparelho. */
export const paraCampoDataHora = (instante: string) => `${dataSP(instante)}T${formatarHora(instante)}`;
export const doCampoDataHora = (v: string): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return null;
  const d = new Date(`${v.slice(0, 16)}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const dataLonga = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const dataMedia = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: '2-digit' });
const mesLongo = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const utc = (d: Data) => new Date(`${d}T00:00:00Z`);
export const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const formatarDiaLongo = (d: Data) => maiuscula(dataLonga.format(utc(d)));
export const formatarDiaCurto = (d: Data) => maiuscula(dataMedia.format(utc(d)).replace('.', ''));
export const formatarMes = (m: string) => maiuscula(mesLongo.format(utc(`${m}-01`)));
export const diaMes = (d: Data | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '');
export const formatarPeriodo = (chave: string) => {
  const [ano, p] = chave.split('-');
  if (!p) return ano!;
  return p[0] === 'T' ? `${p[1]}º trimestre de ${ano}` : p[0] === 'S' ? `${p[1]}º semestre de ${ano}` : formatarMes(chave);
};
export function relativo(d: Data, hoje = hojeSP()): string {
  const n = diasEntre(hoje, d);
  return n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : n === -1 ? 'Ontem' : formatarDiaCurto(d);
}
/** Segunda-feira da semana de `d`. */
export const inicioSemana = (d: Data): Data => somarDias(d, -((utc(d).getUTCDay() + 6) % 7));

export const formatarTamanho = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
export const formatarTelefoneLink = (t: string) => `tel:${t.replace(/[^\d+]/g, '')}`;
/** Igualdade por conteúdo, sem depender da ordem das chaves. */
export function iguais(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && iguais((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
export const opcoes = <T extends string>(rotulos: Record<T, string>) => Object.entries(rotulos) as [T, string][];
