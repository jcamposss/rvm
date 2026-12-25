import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { type Anexo, montarUrl } from '@rrvm/shared';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import { config } from '../config.ts';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { ErroApi } from '../http/erros.ts';
import type { ArquivoRecebido } from '../http/registrar.ts';
import { iso, isoOuNull } from './comum.ts';

sharp.cache(false);
const pasta = () => join(config.pastaDados, 'anexos');
export const sha256 = (x: string | Buffer): string => createHash('sha256').update(x).digest('hex');

const EXTENSAO: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
/** Tipo pelos bytes iniciais; o nome e o tipo declarados não valem. */
export function tipoPelosBytes(b: Buffer): string | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}
/** Decodifica e grava de novo: some EXIF, GPS e qualquer coisa escondida depois da imagem. A rotação do EXIF é aplicada antes. */
export async function regravarImagem(b: Buffer, ladoMaximo = 3000): Promise<Buffer> {
  const tipo = tipoPelosBytes(b);
  try {
    const img = sharp(b, { limitInputPixels: 60_000_000, failOn: 'error' }).rotate().resize({ width: ladoMaximo, height: ladoMaximo, fit: 'inside', withoutEnlargement: true });
    if (tipo === 'image/jpeg') return await img.jpeg({ quality: 85 }).toBuffer();
    if (tipo === 'image/png') return await img.png().toBuffer();
    if (tipo === 'image/webp') return await img.webp({ quality: 85 }).toBuffer();
  } catch { /* imagem corrompida ou grande demais */ }
  throw new ErroApi('tipo_arquivo', 'A imagem está corrompida ou tem um formato não aceito.');
}

export type Guardado = { caminho: string; nome: string; tipo: string; tamanho: number; sha256: string; usado: boolean };
async function guardar(conteudo: Buffer, nome: string, tipo: string): Promise<Guardado> {
  const id = randomUUID();
  const caminho = `${id.slice(0, 2)}/${id}.${EXTENSAO[tipo]}`;
  const destino = join(pasta(), caminho);
  await mkdir(dirname(destino), { recursive: true });
  await writeFile(destino, conteudo, { flag: 'wx', mode: 0o600 });
  const limpo = nome.replace(/[\p{Cc}"\\/]/gu, '_').slice(-150) || `arquivo.${EXTENSAO[tipo]}`;
  return { caminho, nome: limpo, tipo, tamanho: conteudo.length, sha256: sha256(conteudo), usado: false };
}
/** Confere os bytes, grava em disco e chama `fn`; se `fn` falhar ou não usar o arquivo, ele é apagado. */
export async function comArquivo<T>(a: Pick<ArquivoRecebido, 'conteudo' | 'nome' | 'tipo'>, fn: (g: Guardado) => Promise<T>): Promise<T> {
  const tipo = tipoPelosBytes(a.conteudo);
  if (!tipo || tipo !== a.tipo) throw new ErroApi('tipo_arquivo', 'O conteúdo do arquivo não corresponde ao tipo informado.');
  const g = await guardar(tipo === 'application/pdf' ? a.conteudo : await regravarImagem(a.conteudo), a.nome, tipo);
  try {
    return await fn(g);
  } catch (e) {
    g.usado = false;
    throw e;
  } finally {
    if (!g.usado) await unlink(join(pasta(), g.caminho)).catch(() => undefined);
  }
}
type Dono = { atendimentoId: string } | { documentoId: string } | { notaId: string };
export async function inserirAnexo(tx: Db, g: Guardado, dados: Dono & { id?: string; finalidade: (typeof t.FINALIDADES_ANEXO_BANCO)[number]; legenda?: string | null; tiradaEm?: string | null; checklistId?: string | null; enviadoPor: string }): Promise<string> {
  const { usado: _, ...arquivo } = g;
  const [a] = await tx.insert(t.anexos).values({ ...arquivo, ...dados, tiradaEm: dados.tiradaEm ? new Date(dados.tiradaEm) : null }).returning({ id: t.anexos.id });
  g.usado = true;
  return a!.id;
}

export type LinhaAnexo = { a: typeof t.anexos.$inferSelect; autor: string };
export const consultaAnexos = (tx: Db) => tx.select({ a: t.anexos, autor: t.usuarios.nome }).from(t.anexos).innerJoin(t.usuarios, eq(t.usuarios.id, t.anexos.enviadoPor));
export const saidaAnexo = ({ a, autor }: LinhaAnexo): Anexo => ({
  id: a.id, finalidade: a.finalidade as Anexo['finalidade'], nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, sha256: a.sha256, legenda: a.legenda, tiradaEm: isoOuNull(a.tiradaEm), checklistId: a.checklistId,
  enviadoPor: autor, criadoEm: iso(a.criadoEm), url: montarUrl('anexos.baixar', { id: a.id }),
});
export const lerArquivo = (caminho: string): Promise<Buffer> => readFile(join(pasta(), caminho));
export async function abrirArquivo(caminho: string) {
  const p = join(pasta(), caminho);
  if (!(await stat(p).catch(() => null))) throw new ErroApi('nao_encontrado', 'O arquivo não está no servidor. Avise o administrador.');
  return createReadStream(p);
}
