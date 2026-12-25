import { type CodigoConfirmacao, type Data, type Entidade, hojeSP, normalizarTexto, type Pagina, paraCsv, type PedidoConfirmacao, type Perfil, type Permissao, pode, type RegistroAuditoria, type Sessao, type TipoNotificacao } from '@rrvm/shared';
import { and, eq, inArray, type SQL, sql, type SQLWrapper } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { ErroApi } from '../http/erros.ts';

/** Quem pede: o suficiente para auditar e decidir o que mostrar. */
export type Quem = { usuario: Sessao; req: FastifyRequest };
export const tem = (q: Quem, p: Permissao): boolean => pode(q.usuario.perfis, p);

/* ---------- Banco ---------- */
/** Código de erro do PostgreSQL; o Drizzle põe o original em `cause`. */
export function erroPg(e: unknown): { codigo: string; restricao: string } | null {
  for (let x = e as { code?: unknown; constraint?: string; cause?: unknown } | undefined; x; x = x.cause as typeof x) {
    if (typeof x.code === 'string' && /^[0-9A-Z]{5}$/.test(x.code)) return { codigo: x.code, restricao: x.constraint ?? '' };
  }
  return null;
}
/**
 * O que pode ir para o log. O erro do Drizzle traz o SQL com os parâmetros (nomes, e-mails, hash de senha), e o PostgreSQL cita o valor recusado
 * nos erros de dados (classe 22): vão só a causa, o código e as linhas do programa (RNF-09).
 */
export function semDados(e: unknown): { erro: string; codigo?: string; restricao?: string; pilha?: string } {
  if (!(e instanceof Error)) return { erro: 'erro desconhecido' };
  const pg = erroPg(e);
  const causa = (e.cause as Error | undefined) ?? e;
  const erro = pg?.codigo.startsWith('22') ? 'valor recusado pelo banco' : causa.message.startsWith('Failed query') ? 'falha em uma consulta' : causa.message.split('\n')[0]!.slice(0, 300);
  return { erro, ...pg, pilha: e.stack?.split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 12).join('\n') };
}
/** Dentro de `fn` use só o `tx`: no PGlite há uma conexão, e usar o banco de fora trava. Refaz em impasse ou conflito de serialização. */
export async function transacao<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await db.transaction((tx) => fn(tx as unknown as Db));
    } catch (e) {
      if (i < 4 && ['40001', '40P01'].includes(erroPg(e)?.codigo ?? '')) continue;
      throw e;
    }
  }
}
/** coluna = any(ids) com UM parâmetro, para não estourar o limite de 65.535 nos CSV. Só UUID. */
export const emIds = (coluna: SQLWrapper, ids: readonly string[]): SQL<boolean> => sql<boolean>`${coluna} = any(${`{${[...new Set(ids)].join(',')}}`}::uuid[])`;
/** Contém o texto, sem acento nem maiúsculas. A coluna já deve ser a de busca. */
export const contem = (coluna: SQLWrapper, q: string): SQL => sql`${coluna} like ${`%${escaparLike(normalizarTexto(q))}%`}`;
export const escaparLike = (s: string): string => s.replace(/[\\%_]/g, '\\$&');
/** Instante dentro do período, em dias de São Paulo (de e ate inclusivos). */
export const instanteEntre = (coluna: SQLWrapper, de?: Data, ate?: Data): SQL | undefined => and(
  de ? sql`${coluna} >= (${de}::timestamp at time zone 'America/Sao_Paulo')` : undefined,
  ate ? sql`${coluna} < ((${ate}::date + 1)::timestamp at time zone 'America/Sao_Paulo')` : undefined);
export const dataEntre = (coluna: SQLWrapper, de?: Data, ate?: Data): SQL | undefined =>
  and(de ? sql`${coluna} >= ${de}::date` : undefined, ate ? sql`${coluna} <= ${ate}::date` : undefined);
export const ordem = (coluna: SQLWrapper, direcao: 'asc' | 'desc'): SQL => (direcao === 'asc' ? sql`${coluna} asc nulls last` : sql`${coluna} desc nulls last`);
/** Total de linhas do filtro, junto da página. */
export const totalLinhas = sql<number>`(count(*) over())::int`;

export const iso = (d: Date): string => d.toISOString();
export const isoOuNull = (d: Date | null): string | null => d?.toISOString() ?? null;
export function agrupar<T>(itens: readonly T[], chave: (i: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const i of itens) { const k = chave(i); const l = m.get(k); if (l) l.push(i); else m.set(k, [i]); }
  return m;
}
/** JSON com chaves em ordem: igual antes e depois de passar pelo jsonb. */
export function canonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonico).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canonico(x)}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

/* ---------- Paginação e CSV ---------- */
export const LIMITE_CSV = 50_000;
export type Corte = { pagina: number; porPagina: number };
export const TUDO: Corte = { pagina: 1, porPagina: LIMITE_CSV };
/** `buscar` traz só a página, com `total` em cada linha; `montar` completa todas de uma vez (sem N+1). */
export async function paginar<L extends { total: number }, T>(c: Corte, buscar: (limite: number, desloc: number) => Promise<L[]>, montar: (l: L[]) => T[] | Promise<T[]>): Promise<Pagina<T>> {
  const linhas = await buscar(c.porPagina, (c.pagina - 1) * c.porPagina);
  const total = linhas[0]?.total ?? (c.pagina > 1 ? ((await buscar(1, 0))[0]?.total ?? 0) : 0);
  return { itens: linhas.length ? await montar(linhas) : [], total, pagina: c.pagina, porPagina: c.porPagina };
}
type Celula = string | number | null | undefined;
/** Centavos como número com vírgula: o Excel soma. */
export const reaisCsv = (c: number | null | undefined): number | null => (c == null ? null : c / 100);
export const simNao = (b: boolean): string => (b ? 'Sim' : 'Não');
export async function responderCsv<T>(c: Quem & { db: Db; resp: FastifyReply }, entidade: Entidade, nome: string, itens: T[], colunas: [titulo: string, valor: (i: T) => Celula][]): Promise<FastifyReply> {
  await auditar(c.db, c, { acao: 'exportar', entidade, resumo: `Exportou ${nome} em CSV (${itens.length} linhas)` });
  return c.resp.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="${nome}-${hojeSP()}.csv"`).header('cache-control', 'private, no-store')
    .send(paraCsv(colunas.map(([x]) => x), itens.map((i) => colunas.map(([, f]) => f(i)))));
}

/* ---------- Regras de escrita ---------- */
export async function exigirVersao(atual: number, enviada: number, ler: () => Promise<unknown>): Promise<void> {
  if (atual === enviada) return;
  throw new ErroApi('versao_desatualizada', 'Outra pessoa alterou este registro. Confira os dados atuais antes de salvar.', { atual: await ler() });
}
export const regra = (mensagem: string, caminho?: string): ErroApi => new ErroApi('regra_violada', mensagem, caminho ? { campos: [{ caminho, mensagem }] } : {});
export const transicaoInvalida = (mensagem = 'Esta ação não é possível no estado atual.'): ErroApi => new ErroApi('transicao_invalida', mensagem);
export const duplicado = (mensagem: string, caminho?: string): ErroApi => new ErroApi('duplicado', mensagem, caminho ? { campos: [{ caminho, mensagem }] } : {});
export const semPermissao = (mensagem = 'Você não tem permissão para esta ação.'): ErroApi => new ErroApi('sem_permissao', mensagem);

/** Pede de uma vez tudo que ainda não foi confirmado. Devolve os códigos confirmados, para a auditoria. */
export function exigirConfirmacoes(corpo: { confirmacoes: CodigoConfirmacao[]; motivoConfirmacao: string | null }, pedidos: PedidoConfirmacao[]): { confirmacoes?: CodigoConfirmacao[]; motivo: string | null } {
  const faltam = pedidos.filter((p) => !corpo.confirmacoes.includes(p.codigo) || (p.exigeMotivo && (corpo.motivoConfirmacao?.length ?? 0) < 5));
  if (faltam.length) throw new ErroApi('confirmacao_necessaria', faltam.map((f) => f.mensagem).join(' '), { confirmacoes: faltam });
  return pedidos.length ? { confirmacoes: pedidos.map((p) => p.codigo), motivo: corpo.motivoConfirmacao } : { motivo: null };
}

/* ---------- Auditoria e notificações ---------- */
type Registro = Record<string, unknown>;
export type EntradaAuditoria = { acao: RegistroAuditoria['acao']; entidade: Entidade; entidadeId?: string | null; /** Aparece na linha do tempo e para a Qualidade: sem valores nem título de documento sensível. */ resumo: string; motivo?: string | null; antes?: Registro | null; depois?: Registro | null };
const NUNCA_AUDITAR = /senha|token|imagem|assinatura/i;
const limpar = (r?: Registro | null) => (r ? Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== undefined && !NUNCA_AUDITAR.test(k))) : null);
export async function auditar(tx: Db, q: { usuario: Pick<Sessao, 'id' | 'nome'> | null; req: Pick<FastifyRequest, 'ip'> }, ...entradas: EntradaAuditoria[]): Promise<void> {
  if (!entradas.length) return;
  await tx.insert(t.auditoria).values(entradas.map((e) => ({
    usuarioId: q.usuario?.id ?? null, usuarioNome: q.usuario?.nome ?? null, ip: q.req.ip, acao: e.acao, entidade: e.entidade, entidadeId: e.entidadeId ?? null, resumo: e.resumo, motivo: e.motivo ?? null,
    antes: limpar(e.antes), depois: limpar(e.depois),
  })));
}
/** Motivo escrito por quem mexeu em preço, nota ou custo costuma citar o valor: some para quem não lê valores, como em `antes` e `depois`. */
const ENTIDADES_DE_VALOR: readonly string[] = ['proposta', 'nota', 'custo', 'despesa', 'tarifa', 'meta_vendas'];
export const motivoCitaValor = (a: { entidade: string; resumo: string; antes: unknown; depois: unknown }): boolean =>
  ENTIDADES_DE_VALOR.includes(a.entidade) || / o faturamento /.test(a.resumo) || [a.antes, a.depois].some((r) => r != null && Object.keys(r).some((k) => k.endsWith('Centavos')));
const FORA_DO_DIFF = new Set(['versao', 'criadoEm', 'atualizadoEm', 'busca', 'razaoBusca', 'nomeBusca']);
/** Só os campos que mudaram. */
export function mudancas(antes: Registro, depois: Registro): { antes: Registro; depois: Registro } | null {
  const chaves = Object.keys(depois).filter((k) => !FORA_DO_DIFF.has(k) && depois[k] !== undefined && canonico(antes[k] ?? null) !== canonico(depois[k] ?? null));
  if (!chaves.length) return null;
  return { antes: Object.fromEntries(chaves.map((k) => [k, antes[k] ?? null])), depois: Object.fromEntries(chaves.map((k) => [k, depois[k] ?? null])) };
}

type Aviso = { tipo: TipoNotificacao; titulo: string; texto?: string | null; link?: string | null };
/** Destino: perfis ou profissionais. Quem fez a ação não recebe. */
export async function notificar(tx: Db, q: Quem, para: { perfis?: Perfil[]; profissionais?: string[] }, aviso: Aviso): Promise<void> {
  const ids = new Set<string>();
  if (para.perfis?.length) for (const u of await tx.selectDistinct({ id: t.usuarios.id }).from(t.usuarios).innerJoin(t.usuarioPerfis, eq(t.usuarioPerfis.usuarioId, t.usuarios.id)).where(and(t.usuarios.ativo, inArray(t.usuarioPerfis.perfil, para.perfis)))) ids.add(u.id);
  if (para.profissionais?.length) for (const u of await tx.select({ id: t.usuarios.id }).from(t.usuarios).where(and(t.usuarios.ativo, emIds(t.usuarios.profissionalId, para.profissionais)))) ids.add(u.id);
  ids.delete(q.usuario.id);
  if (ids.size) await tx.insert(t.notificacoes).values([...ids].map((usuarioId) => ({ usuarioId, tipo: aviso.tipo, titulo: aviso.titulo, texto: aviso.texto ?? null, link: aviso.link ?? null })));
}
