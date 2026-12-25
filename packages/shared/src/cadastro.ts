/** CPF e CNPJ, inclusive o CNPJ alfanumérico (12 posições A–Z/0–9 + 2 dígitos). Guardar sempre sem máscara. */
export const limparDocumento = (d: string): string => d.replace(/[.\-/\s]/g, '').toUpperCase();

const digito = (valores: number[], pesos: number[]): number => {
  const r = valores.reduce((s, v, i) => s + v * pesos[i]!, 0) % 11;
  return r < 2 ? 0 : 11 - r;
};
const todosIguais = (d: string) => new Set(d).size === 1;

export function cpfValido(cpf: string): boolean {
  const d = limparDocumento(cpf);
  if (!/^\d{11}$/.test(d) || todosIguais(d)) return false;
  const n = [...d].map(Number);
  return digito(n.slice(0, 9), [10, 9, 8, 7, 6, 5, 4, 3, 2]) === n[9] && digito(n.slice(0, 10), [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]) === n[10];
}
export function cnpjValido(cnpj: string): boolean {
  const d = limparDocumento(cnpj);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(d) || todosIguais(d)) return false;
  const n = [...d].map((c) => c.charCodeAt(0) - 48);
  const p2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  return digito(n.slice(0, 12), p2.slice(1)) === n[12] && digito(n.slice(0, 13), p2) === n[13];
}
export const cpfCnpjValido = (d: string): boolean => (limparDocumento(d).length === 11 ? cpfValido(d) : cnpjValido(d));
export function formatarCpfCnpj(doc: string | null | undefined): string {
  const d = limparDocumento(doc ?? '');
  if (d.length === 11) return d.replace(/^(.{3})(.{3})(.{3})(.{2})$/, '$1.$2.$3-$4');
  return d.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');
}
