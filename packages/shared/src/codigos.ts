import type { Mes } from './datas.ts';

/** 0 → A, 25 → Z, 26 → AA. */
export function letraEscopo(indice: number): string {
  let s = '';
  for (let n = indice + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
export const MESES_CURTOS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'] as const;
/** 90001A em SPOT; 90001A-JAN27 em contrato. */
export function codigoEscopo(numeroProposta: number | string, indice: number, mes: Mes | null = null): string {
  const base = `${numeroProposta}${letraEscopo(indice)}`;
  return mes ? `${base}-${MESES_CURTOS[Number(mes.slice(5, 7)) - 1]}${mes.slice(2, 4)}` : base;
}
/** Chave de cruzamento do importador: sem espaços e em maiúsculas. */
export const normalizarCodigo = (c: string): string => c.replace(/[\s\u00a0]/g, '').toUpperCase();
export const numeroOs = (sequencial: number): string => `OS-${String(sequencial).padStart(6, '0')}`;
/** Para comparar nomes: sem acento, minúsculas, espaços simples. */
export const normalizarTexto = (t: string): string =>
  t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
