import { createHash, randomBytes } from 'node:crypto';
import { COOKIE_SESSAO, type Perfil, type Sessao } from '@rrvm/shared';
import { and, eq, gt, ne, sql } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.ts';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { ErroApi } from './erros.ts';

const VALIDADE_MS = 12 * 3_600_000;
/** Mesmo com uso diário, entra de novo a cada 30 dias: um cookie copiado não vale para sempre. */
const DURACAO_MAXIMA_MS = 30 * 24 * 3_600_000;
const RENOVAR_APOS_MS = 5 * 60_000;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const gravarCookie = (resp: FastifyReply, token: string) =>
  resp.setCookie(COOKIE_SESSAO, token, { path: '/', httpOnly: true, sameSite: 'strict', secure: config.producao, maxAge: VALIDADE_MS / 1000 });

export async function sessaoDe(tx: Db, usuarioId: string): Promise<Sessao> {
  const [u] = await tx.select({ id: t.usuarios.id, nome: t.usuarios.nome, email: t.usuarios.email, profissionalId: t.usuarios.profissionalId, trocarSenha: t.usuarios.trocarSenha,
    perfis: sql<Perfil[]>`array(select ${t.usuarioPerfis.perfil} from ${t.usuarioPerfis} where ${t.usuarioPerfis.usuarioId} = ${t.usuarios.id} order by 1)` }).from(t.usuarios).where(eq(t.usuarios.id, usuarioId));
  return u!;
}
/** Lê o cookie e renova a validade (12 h sem uso). Perfis e situação da conta vêm do banco a cada pedido. */
export const autenticarPorCookie = (db: Db) => async (req: FastifyRequest, resp: FastifyReply): Promise<Sessao | null> => {
  const token = req.cookies[COOKIE_SESSAO];
  if (!token || token.length > 100) return null;
  const [s] = await db.select({ id: t.sessoes.id, ultimoUsoEm: t.sessoes.ultimoUsoEm, u: { id: t.usuarios.id, nome: t.usuarios.nome, email: t.usuarios.email, profissionalId: t.usuarios.profissionalId, trocarSenha: t.usuarios.trocarSenha },
    perfis: sql<Perfil[]>`array(select p.perfil from ${t.usuarioPerfis} p where p.usuario_id = ${t.usuarios.id} order by 1)` })
    .from(t.sessoes).innerJoin(t.usuarios, eq(t.usuarios.id, t.sessoes.usuarioId))
    .where(and(eq(t.sessoes.tokenHash, hashToken(token)), gt(t.sessoes.expiraEm, new Date()), gt(t.sessoes.criadoEm, new Date(Date.now() - DURACAO_MAXIMA_MS)), t.usuarios.ativo));
  if (!s) return null;
  if (Date.now() - s.ultimoUsoEm.getTime() > RENOVAR_APOS_MS) {
    await db.update(t.sessoes).set({ ultimoUsoEm: new Date(), expiraEm: new Date(Date.now() + VALIDADE_MS) }).where(eq(t.sessoes.id, s.id));
    gravarCookie(resp, token);
  }
  return { ...s.u, perfis: s.perfis };
};
export async function criarSessao(tx: Db, req: FastifyRequest, resp: FastifyReply, usuarioId: string): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  await encerrarSessaoAtual(tx, req);
  await tx.insert(t.sessoes).values({ tokenHash: hashToken(token), usuarioId, expiraEm: new Date(Date.now() + VALIDADE_MS), ip: req.ip, navegador: navegador(req) });
  gravarCookie(resp, token);
}
export const navegador = (req: FastifyRequest): string | null => req.headers['user-agent']?.slice(0, 300) ?? null;
export async function encerrarSessaoAtual(tx: Db, req: FastifyRequest, resp?: FastifyReply): Promise<void> {
  const token = req.cookies[COOKIE_SESSAO];
  if (token) await tx.delete(t.sessoes).where(eq(t.sessoes.tokenHash, hashToken(token)));
  resp?.clearCookie(COOKIE_SESSAO, { path: '/' });
}
export async function encerrarSessoes(tx: Db, usuarioId: string, req?: FastifyRequest): Promise<void> {
  const atual = req?.cookies[COOKIE_SESSAO];
  await tx.delete(t.sessoes).where(and(eq(t.sessoes.usuarioId, usuarioId), atual ? ne(t.sessoes.tokenHash, hashToken(atual)) : undefined));
}

const JANELA_MS = 15 * 60_000;
const MAX_ERROS = 5;
const MAX_ERROS_IP = 100;
/**
 * Limite de tentativas. A tentativa é gravada como erro ANTES de conferir a senha, e a trava por e-mail põe em fila os pedidos simultâneos:
 * não dá para testar muitas senhas de uma vez. Bloqueia por 15 min a partir do 5º erro em 15 min; tentativa bloqueada não prolonga o bloqueio.
 */
export async function reservarTentativa(db: Db, email: string, ip: string): Promise<{ confirmar: () => Promise<void> }> {
  const T = t.tentativasLogin;
  const id = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`entrar:${email}`}, 0))`);
    const anteriores = await tx.select({ em: T.em, sucesso: T.sucesso }).from(T).where(and(eq(T.email, email), gt(T.em, new Date(Date.now() - 2 * JANELA_MS)))).orderBy(sql`${T.em} desc`).limit(MAX_ERROS);
    const [ultimo, quinto] = [anteriores[0]?.em.getTime() ?? 0, anteriores[MAX_ERROS - 1]?.em.getTime() ?? 0];
    const conta = anteriores.length === MAX_ERROS && anteriores.every((a) => !a.sucesso) && Date.now() - ultimo < JANELA_MS && ultimo - quinto <= JANELA_MS;
    const [porIp] = await tx.select({ n: sql<number>`count(*)::int` }).from(T).where(and(eq(T.ip, ip), eq(T.sucesso, false), gt(T.em, new Date(Date.now() - JANELA_MS))));
    if (conta || porIp!.n >= MAX_ERROS_IP) return null;
    return (await tx.insert(T).values({ email, ip, sucesso: false, em: new Date() }).returning({ id: T.id }))[0]!.id;
  });
  if (!id) throw new ErroApi('muitas_tentativas', 'Muitas tentativas. Aguarde 15 minutos e tente de novo.');
  return { confirmar: async () => { await db.update(T).set({ sucesso: true }).where(eq(T.id, id)); } };
}
