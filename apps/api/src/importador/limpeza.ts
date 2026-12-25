/** Funções puras que limpam o que foi digitado nos mapas. Devolvem valor e aviso; nunca corrigem em silêncio. */
import { type Data, type Material, dataValida, normalizarTexto, ROTULO_MATERIAL, somarDias } from '@rrvm/shared';
import type { Celula } from './xlsx.ts';

export type Lido<T> = { valor: T | null; aviso?: string };
export const INTERVALO = { de: '2025-01-01', ate: '2027-12-31' };
const RE_ERRO = /^#(REF|VALUE|N\/A|NAME|DIV\/0|NUM|NULL|VALOR|N\/D|NOME)[!?]?$/i;

export const erroDaCelula = (c: Celula | undefined): string | null => (typeof c === 'object' ? c.erro : typeof c === 'string' && RE_ERRO.test(c.trim()) ? c.trim() : null);
export const vazia = (c: Celula | undefined): boolean => c === undefined || (typeof c === 'string' && c.replace(/[\s\u00a0]/g, '') === '');
export const lerTexto = (c: Celula | undefined): Lido<string> => {
  const erro = erroDaCelula(c);
  if (erro) return { valor: null, aviso: `célula com erro ${erro}` };
  if (vazia(c)) return { valor: null };
  return { valor: String(c).replace(/[\s\u00a0]+/g, ' ').trim() };
};
/** Uma data em texto: DD/MM/AAAA, DD/MM/AA ou AAAA-MM-DD. */
export function dataDoTexto(s: string): Data | null {
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(s.trim());
  const d = br ? `${br[3]!.length === 2 ? `20${br[3]}` : br[3]}-${br[2]!.padStart(2, '0')}-${br[1]!.padStart(2, '0')}` : s.trim().slice(0, 10);
  return dataValida(d) ? d : null;
}
export function conferirIntervalo(d: Data | null, original: string): Lido<Data> {
  if (!d) return { valor: null, aviso: `data inválida ("${original.slice(0, 60)}")` };
  if (d < INTERVALO.de || d > INTERVALO.ate) return { valor: null, aviso: `data fora de 2025 a 2027 (${d.split('-').reverse().join('/')})` };
  return { valor: d };
}
/** `real`: data de fato ocorrido, que não pode ser futura. */
export function lerData(c: Celula | undefined, o: { data1904?: boolean; real?: Data } = {}): Lido<Data> {
  const t = lerTexto(c);
  if (t.valor == null) return { ...t, valor: null };
  const d = typeof c === 'number' ? (c > 0 && c < 100_000 ? somarDias(o.data1904 ? '1904-01-01' : '1899-12-30', Math.floor(c)) : null) : dataDoTexto(t.valor);
  const r = conferirIntervalo(d, t.valor);
  if (r.valor && o.real && r.valor > o.real) return { valor: null, aviso: `data futura (${r.valor.split('-').reverse().join('/')})` };
  return r;
}
export function lerInteiro(c: Celula | undefined): Lido<number> {
  const t = lerTexto(c);
  if (t.valor == null) return { ...t, valor: null };
  const m = /^(\d{1,6})(?:[.,]0+)?(?: dias?)?$/i.exec(t.valor);
  return m ? { valor: Number(m[1]) } : { valor: null, aviso: `quantidade inválida ("${t.valor.slice(0, 60)}")` };
}
export function lerMaterial(c: Celula | undefined): Lido<Material> {
  const t = lerTexto(c);
  if (t.valor == null) return { ...t, valor: null };
  const achado = (Object.keys(ROTULO_MATERIAL) as Material[]).find((m) => normalizarTexto(ROTULO_MATERIAL[m]) === normalizarTexto(t.valor!));
  return achado ? { valor: achado } : { valor: null, aviso: `material desconhecido ("${t.valor.slice(0, 60)}")` };
}
/** "FULANO/ BELTRANO E SICRANO" → três nomes. Célula sem letras (data digitada na coluna errada) é recusada. */
export function separarNomes(s: string): Lido<string[]> {
  const nomes = s.split(/\s*[/+,;&]\s*|\s+e\s+/i).map((n) => n.trim()).filter((n) => n);
  if (nomes.length === 0 || nomes.some((n) => !/\p{L}{2}/u.test(n) || /\d{2}/.test(n))) return { valor: null, aviso: `não parece nome de técnico ("${s.slice(0, 60)}")` };
  return { valor: nomes.filter((n, i) => nomes.findIndex((o) => normalizarTexto(o) === normalizarTexto(n)) === i) };
}
/** "9001/9002 a 9004" → números de OS de papel; o que não for número volta no aviso. */
export function separarOs(s: string): Lido<string[]> {
  const partes = s.split(/\s*[/;,]\s*/).map((p) => p.trim()).filter((p) => p);
  const bons = [...new Set(partes.filter((p) => /^\d{1,10}( a \d{1,10})?$/.test(p)))];
  const ruins = partes.filter((p) => !/^\d{1,10}( a \d{1,10})?$/.test(p));
  return { valor: bons, ...(ruins.length ? { aviso: `nº de OS não reconhecido ("${ruins.join(', ').slice(0, 60)}")` } : {}) };
}
export type NotaMapa = { numero: string; data: Data | null };
/** Junta números e datas de emissão: uma data para todas; uma por nota; ou uma por grupo separado por "-" ou "e". Fora disso, não adivinha. */
export function parearNotas(numeros: Celula | undefined, emissao: Celula | undefined, hoje: Data, data1904 = false): { notas: NotaMapa[]; avisos: string[] } {
  const avisos: string[] = [];
  const t = lerTexto(numeros);
  const semNumero = t.valor == null || t.valor === '0' || t.valor === '-';
  if (t.aviso) avisos.push(t.aviso);
  const datas = typeof emissao === 'string' && !erroDaCelula(emissao)
    ? emissao.split(/\s*-\s*(?=\d{1,2}\/)|\s+e\s+/i).map((s) => s.trim()).filter((s) => s).map((s) => { const r = conferirIntervalo(dataDoTexto(s), s); return r.valor && r.valor > hoje ? { valor: null, aviso: `data futura (${s})` } : r; })
    : vazia(emissao) ? [] : [lerData(emissao, { real: hoje, data1904 })];
  if (semNumero) { if (datas.some((d) => d.valor)) avisos.push('emissão sem número de nota'); return { notas: [], avisos }; }
  const grupos = t.valor!.split(/\s*-\s*|\s+e\s+/i).map((g) => g.split(/\s*[/,;]\s*/).filter((n) => n)).filter((g) => g.length);
  const todos = grupos.flat();
  if (todos.some((n) => !/^\d{1,15}$/.test(n))) return { notas: [], avisos: [...avisos, `nº de nota não reconhecido ("${t.valor!.slice(0, 60)}")`] };
  for (const d of datas) if (d.aviso) avisos.push(d.aviso);
  let notas: NotaMapa[];
  if (datas.length === 1) notas = todos.map((numero) => ({ numero, data: datas[0]!.valor }));
  else if (datas.length === todos.length) notas = todos.map((numero, i) => ({ numero, data: datas[i]!.valor }));
  else if (datas.length === grupos.length) notas = grupos.flatMap((g, i) => g.map((numero) => ({ numero, data: datas[i]!.valor })));
  else { notas = todos.map((numero) => ({ numero, data: null })); avisos.push(datas.length ? `${todos.length} notas e ${datas.length} datas: não dá para saber qual é de qual` : 'nota sem data de emissão'); }
  return { notas: notas.filter((n, i) => notas.findIndex((o) => o.numero === n.numero) === i), avisos };
}

const MESES: [RegExp, string][] = ['JAN(EIRO)?', 'FEV(EREIRO)?', 'MAR(CO|ÇO)?', 'ABR(IL)?', 'MAIO?', 'JUN(HO)?', 'JUL(HO)?', 'AGO(STO)?', 'SET(EMBRO)?', 'OUT(UBRO)?', 'NOV(EMBRO)?', 'DEZ(EMBRO)?'].map((r, i) => [new RegExp(`-?${r}$`), String(i + 1).padStart(2, '0')]);
/** 700A · 600JAN · 800B-MAI → número base, letra e mês. */
export function analisarCodigo(codigo: string, ano: number): { base: string; indice: number; mes: string | null } {
  let resto = codigo, mes: string | null = null;
  for (const [re, m] of MESES) if (re.test(resto) && /\d/.test(resto.replace(re, ''))) { resto = resto.replace(re, ''); mes = `${ano}-${m}`; break; }
  const p = /^(\d+)-?([A-Z]{0,2})$/.exec(resto);
  if (!p) return { base: /^\d+/.exec(resto)?.[0] ?? resto, indice: 0, mes };
  return { base: p[1]!, indice: [...p[2]!].reduce((s, c) => s * 26 + c.charCodeAt(0) - 64, 0) - (p[2] ? 1 : 0), mes };
}
