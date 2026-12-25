/** Sugere quais grafias são a mesma pessoa ou empresa. Só sugere: quem decide é uma pessoa. */
import { normalizarTexto } from '@rrvm/shared';

export type TipoNome = 'cliente' | 'profissional' | 'responsavel_suporte';
export type Existente = { id: string; nome: string };
export type Sugestao = { grafias: string[]; nomeSugerido: string; destino: Existente | null };

const limpar = (s: string) => normalizarTexto(s).replace(/[^a-z0-9]+/g, ' ').trim();
const compacto = (s: string) => s.replace(/ /g, '');
/** "Unidade 3" e "Unidade 4", "I" e "II" nunca são a mesma coisa. */
const numeros = (s: string) => s.split(' ').filter((p) => /^(\d+|[ivx]+)$/.test(p) || /\d/.test(p)).join(' ');
function distanciaAte(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let ant = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const at = [i];
    for (let j = 1; j <= b.length; j++) at[j] = Math.min(ant[j]! + 1, at[j - 1]! + 1, ant[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (Math.min(...at) > max) return false;
    ant = at;
  }
  return ant[b.length]! <= max;
}
export function parecidos(a: string, b: string): boolean {
  const [x, y] = [limpar(a), limpar(b)];
  if (numeros(x) !== numeros(y)) return false;
  const [cx, cy] = [compacto(x), compacto(y)];
  if (cx === cy) return true;
  const n = Math.min(cx.length, cy.length);
  return n >= 6 && distanciaAte(cx, cy, n >= 14 ? 2 : 1);
}
/** "Fulano S." abrevia "Fulano Silva"; "Beltrano" abrevia "Beltrano Souza". */
export function abrevia(curto: string, longo: string): boolean {
  const [c, l] = [limpar(curto).split(' '), limpar(longo).split(' ')];
  const total = c.join('').length;
  return total >= 4 && total < l.join('').length && c.length <= l.length && c.every((p, i) => l[i]!.startsWith(p));
}
const MINUSCULAS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
/** Pessoas: "JOÃO DA SILVA" → "João da Silva". */
export const nomePessoa = (s: string): string => s.toLowerCase().replace(/\s+/g, ' ').trim().split(' ').map((p, i) => (i && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(' ');

export function sugerirUnificacoes(tipo: TipoNome, usos: Map<string, number>, existentes: Existente[]): Sugestao[] {
  // Mesma escrita, sem contar acento e maiúsculas, já é o mesmo nome.
  type No = { chave: string; grafias: [string, number][]; total: number; existente: Existente | null; pai: No | null };
  const nos = new Map<string, No>();
  const no = (nome: string) => { const chave = normalizarTexto(nome); let n = nos.get(chave); if (!n) nos.set(chave, (n = { chave, grafias: [], total: 0, existente: null, pai: null })); return n; };
  for (const [g, q] of usos) { const n = no(g); n.grafias.push([g, q]); n.total += q; }
  for (const e of existentes) no(e.nome).existente ??= e;
  const raiz = (n: No): No => { while (n.pai) n = n.pai; return n; };
  const unir = (a: No, b: No) => { const [x, y] = [raiz(a), raiz(b)]; if (x !== y) y.pai = x; };
  const lista = [...nos.values()];
  const interessa = (a: No, b: No) => a.total > 0 || b.total > 0; // dois já cadastrados não são assunto da importação
  for (let i = 0; i < lista.length; i++) for (let j = i + 1; j < lista.length; j++) if (interessa(lista[i]!, lista[j]!) && parecidos(lista[i]!.chave, lista[j]!.chave)) unir(lista[i]!, lista[j]!);
  if (tipo !== 'cliente') {
    // Do nome mais longo ao mais curto; abreviação que serve a mais de uma pessoa fica de fora.
    for (const c of [...lista].sort((a, b) => b.chave.length - a.chave.length || (a.chave < b.chave ? -1 : 1))) {
      const donos = new Set(lista.filter((l) => l !== c && interessa(l, c) && abrevia(c.chave, l.chave)).map(raiz));
      donos.delete(raiz(c));
      if (donos.size === 1) unir([...donos][0]!, c);
    }
  }
  const grupos = new Map<No, No[]>();
  for (const n of lista) { const r = raiz(n); grupos.set(r, [...(grupos.get(r) ?? []), n]); }
  return [...grupos.values()].filter((g) => g.length > 1 && g.some((n) => n.total > 0)).map((g) => {
    const destino = g.find((n) => n.existente)?.existente ?? null;
    const principal = [...g].sort((a, b) => b.total - a.total || b.chave.length - a.chave.length)[0]!;
    const acento = (s: string) => (s.normalize('NFD') === s ? 0 : 1);
    const melhor = [...principal.grafias].sort((a, b) => acento(b[0]) - acento(a[0]) || b[1] - a[1])[0]?.[0] ?? destino!.nome;
    return { grafias: g.flatMap((n) => n.grafias.map(([s]) => s)).sort(), nomeSugerido: destino?.nome ?? (tipo === 'cliente' ? melhor : nomePessoa(melhor)), destino };
  }).sort((a, b) => a.nomeSugerido.localeCompare(b.nomeSugerido, 'pt-BR'));
}
