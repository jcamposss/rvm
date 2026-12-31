import { createHash } from 'node:crypto';
import type { RegistroCampo } from '@rrvm/shared';

export const sha256 = (v: string | Buffer): string => createHash('sha256').update(v).digest('hex');
/** Chaves em ordem alfabética: o jsonb do banco não guarda a ordem original. */
const ordenar = (v: unknown): unknown => Array.isArray(v) ? v.map(ordenar)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, ordenar(x)])) : v;
/** Lista vazia fica de fora: o que foi assinado antes de ela existir continua valendo. */
const semListaVazia = ({ equipamentos, ...r }: RegistroCampo) => (equipamentos?.length ? { ...r, equipamentos } : r);
/** Impressão do que foi assinado: registro e fotos (sem comprovantes). Compare com assinaturas.conteudo_sha256 para saber se a assinatura vale. */
export const hashConteudoAssinado = (registro: RegistroCampo, fotos: { id: string; sha256: string }[]): string =>
  sha256(JSON.stringify(ordenar({ registro: semListaVazia(registro), fotos: fotos.map(({ id, sha256: h }) => ({ id, sha256: h })).sort((a, b) => (a.id < b.id ? -1 : 1)) })));
