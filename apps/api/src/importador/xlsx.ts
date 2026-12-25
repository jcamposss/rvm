/** Leitor mínimo de .xlsx, só valores. Sem dependência externa e com limites contra arquivo malicioso (zip bomb, XML com DOCTYPE). */
import { inflateRawSync } from 'node:zlib';

export const LIMITES = { arquivoBytes: 25 * 1024 * 1024, entradas: 2000, abertoBytes: 120 * 1024 * 1024, linhas: 20_000, colunas: 60, celulas: 600_000, marcas: 6_000_000, texto: 2000 };
export type Celula = string | number | boolean | { erro: string };
export type Aba = { nome: string; /** Número da linha no Excel → valores por coluna (0 = A). */ linhas: Map<number, Celula[]>; data1904: boolean };
/** Mensagem pronta para a pessoa. */
export class ErroPlanilha extends Error {}

class Zip {
  private entradas = new Map<string, { metodo: number; comprimido: number; aberto: number; pos: number }>();
  private restante = LIMITES.abertoBytes;
  constructor(private b: Buffer) {
    if (b.length > LIMITES.arquivoBytes) throw new ErroPlanilha('Arquivo grande demais (máximo de 25 MB).');
    const fim = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    if (b.length < 22 || b.readUInt32LE(0) !== 0x04034b50 || fim < 0 || fim + 22 > b.length) throw new ErroPlanilha('O arquivo não é uma planilha .xlsx válida.');
    const total = b.readUInt16LE(fim + 10);
    if (total > LIMITES.entradas) throw new ErroPlanilha('A planilha tem partes demais.');
    let p = b.readUInt32LE(fim + 16);
    for (let i = 0; i < total; i++) {
      if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) throw new ErroPlanilha('O arquivo .xlsx está danificado.');
      const [n, extra, coment] = [b.readUInt16LE(p + 28), b.readUInt16LE(p + 30), b.readUInt16LE(p + 32)];
      if (b.readUInt16LE(p + 8) & 1) throw new ErroPlanilha('A planilha está protegida por senha.');
      this.entradas.set(b.toString('utf8', p + 46, p + 46 + n), { metodo: b.readUInt16LE(p + 10), comprimido: b.readUInt32LE(p + 20), aberto: b.readUInt32LE(p + 24), pos: b.readUInt32LE(p + 42) });
      p += 46 + n + extra + coment;
    }
  }
  ler(nome: string): string | null {
    const e = this.entradas.get(nome);
    if (!e) return null;
    const grande = () => new ErroPlanilha('A planilha é grande demais depois de aberta. Apague linhas e abas sem uso e tente de novo.');
    if (e.aberto > this.restante) throw grande();
    if (e.pos + 30 > this.b.length || this.b.readUInt32LE(e.pos) !== 0x04034b50) throw new ErroPlanilha('O arquivo .xlsx está danificado.');
    const ini = e.pos + 30 + this.b.readUInt16LE(e.pos + 26) + this.b.readUInt16LE(e.pos + 28);
    const dados = this.b.subarray(ini, ini + e.comprimido);
    let r: Buffer;
    // maxOutputLength vale mesmo que o tamanho declarado seja falso.
    try { r = e.metodo === 0 ? dados : e.metodo === 8 ? inflateRawSync(dados, { maxOutputLength: this.restante }) : (() => { throw new ErroPlanilha('Compactação não suportada.'); })(); } catch (x) {
      if (x instanceof ErroPlanilha) throw x;
      throw (x as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE' ? grande() : new ErroPlanilha('O arquivo .xlsx está danificado.');
    }
    this.restante -= r.length;
    if (this.restante < 0) throw grande();
    const s = r.toString('utf8');
    if (s.includes('<!DOCTYPE') || s.includes('<!ENTITY')) throw new ErroPlanilha('A planilha tem conteúdo não permitido.');
    return s;
  }
}

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const texto = (s: string): string => s.includes('&') ? s.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]{2,4});/g, (t, e: string) => {
  if (e[0] !== '#') return ENTIDADES[e] ?? t;
  const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
}) : s;
type Evento = { abre: boolean; fecha: boolean; nome: string; atributos: string; /** Posição logo depois da marca. */ fim: number; ini: number };
/** Percorre as marcas em uma passada, sem expressão regular sobre o arquivo inteiro. */
function* marcas(x: string): Generator<Evento> {
  let n = 0;
  for (let p = x.indexOf('<'); p >= 0; p = x.indexOf('<', p)) {
    // Milhões de marcas vazias cabem em um arquivo pequeno e prenderiam o servidor por segundos.
    if (++n > LIMITES.marcas) throw new ErroPlanilha('A planilha é grande demais depois de aberta. Apague linhas e abas sem uso e tente de novo.');
    const f = x.indexOf('>', p);
    if (f < 0) return;
    const c = x[p + 1];
    if (c !== '?' && c !== '!') {
      const sai = c === '/';
      const vazia = x[f - 1] === '/';
      const corpo = x.slice(p + (sai ? 2 : 1), vazia ? f - 1 : f);
      const m = /^[^\s]+/.exec(corpo)?.[0] ?? '';
      yield { abre: !sai, fecha: sai || vazia, nome: m.slice(m.indexOf(':') + 1), atributos: corpo.slice(m.length), ini: p, fim: f + 1 };
    }
    p = f + 1;
  }
}
const atributo = (a: string, nome: string): string | null => { const m = new RegExp(`(?:^|\\s)${nome}\\s*=\\s*"([^"]*)"`).exec(a); return m ? texto(m[1]!) : null; };
const coluna = (ref: string): number => { let n = 0; for (const c of ref) { const k = c.charCodeAt(0) - 64; if (k < 1 || k > 26) break; n = n * 26 + k; } return n - 1; };

function lerTextos(x: string | null): string[] {
  const r: string[] = [];
  if (!x) return r;
  let atual = '', dentroT = 0, fonetico = false;
  for (const e of marcas(x)) {
    if (e.nome === 'si') { if (e.abre) atual = ''; if (e.fecha) r.push(atual.slice(0, LIMITES.texto)); }
    else if (e.nome === 'rPh') fonetico = e.abre && !e.fecha;
    else if (e.nome === 't' && !fonetico) { if (e.abre) dentroT = e.fim; if (e.fecha && !e.abre) atual += texto(x.slice(dentroT, e.ini)); }
  }
  return r;
}
function lerAba(x: string, textos: string[]): Map<number, Celula[]> {
  const linhas = new Map<number, Celula[]>();
  let n = 0, atual: Celula[] = [], col = -1, tipo = '', ini = 0, bruto: string | null = null, celulas = 0;
  const guardar = () => {
    if (bruto == null || col < 0 || col >= LIMITES.colunas) return;
    const v = tipo === 's' ? textos[Number(bruto)] : tipo === 'b' ? bruto === '1' : tipo === 'e' ? { erro: bruto } : tipo === 'str' || tipo === 'inlineStr' || tipo === 'd' ? texto(bruto).slice(0, LIMITES.texto) : Number(bruto);
    if (v === undefined || v === '' || (typeof v === 'number' && !Number.isFinite(v))) return;
    if (++celulas > LIMITES.celulas) throw new ErroPlanilha('A planilha tem células demais.');
    atual[col] = v;
  };
  for (const e of marcas(x)) {
    if (e.nome === 'row') {
      if (e.abre) { n = Number(atributo(e.atributos, 'r') ?? n + 1); atual = []; col = -1; }
      if (e.fecha && atual.length) {
        if (linhas.size >= LIMITES.linhas) throw new ErroPlanilha(`A planilha passa de ${LIMITES.linhas.toLocaleString('pt-BR')} linhas.`);
        linhas.set(n, atual);
      }
    } else if (e.nome === 'c') {
      if (e.abre) { const r = atributo(e.atributos, 'r'); col = r ? coluna(r) : col + 1; tipo = atributo(e.atributos, 't') ?? 'n'; bruto = null; }
      if (e.fecha) guardar();
    } else if (e.nome === 'v' || (e.nome === 't' && tipo === 'inlineStr')) {
      if (e.abre) ini = e.fim;
      if (e.fecha && !e.abre) bruto = (bruto ?? '') + x.slice(ini, e.ini);
    } else if (e.nome === 'sheetData' && e.fecha) break;
  }
  return linhas;
}

/** Lê as abas visíveis, na ordem, até `escolher` aceitar uma. */
export function lerPlanilha(arquivo: Buffer, escolher: (a: Aba) => boolean): Aba | null {
  const zip = new Zip(arquivo);
  const livro = zip.ler('xl/workbook.xml');
  const relacoes = zip.ler('xl/_rels/workbook.xml.rels');
  if (!livro || !relacoes) throw new ErroPlanilha('O arquivo não é uma planilha .xlsx válida.');
  const alvo = new Map<string, string>();
  for (const e of marcas(relacoes)) if (e.nome === 'Relationship' && e.abre) alvo.set(atributo(e.atributos, 'Id') ?? '', atributo(e.atributos, 'Target') ?? '');
  const abas: { nome: string; caminho: string }[] = [];
  let data1904 = false;
  for (const e of marcas(livro)) {
    if (e.nome === 'workbookPr') data1904 = ['1', 'true'].includes(atributo(e.atributos, 'date1904') ?? '');
    if (e.nome !== 'sheet' || !e.abre || (atributo(e.atributos, 'state') ?? 'visible') !== 'visible') continue;
    const t = alvo.get(/(?:^|\s)\w+:id="([^"]*)"/.exec(e.atributos)?.[1] ?? '');
    if (t) abas.push({ nome: atributo(e.atributos, 'name') ?? '', caminho: t.startsWith('/') ? t.slice(1) : `xl/${t}` });
  }
  const textos = lerTextos(zip.ler('xl/sharedStrings.xml'));
  for (const a of abas) {
    const x = zip.ler(a.caminho);
    if (!x) continue;
    const aba: Aba = { nome: a.nome, linhas: lerAba(x, textos), data1904 };
    if (escolher(aba)) return aba;
  }
  return null;
}
