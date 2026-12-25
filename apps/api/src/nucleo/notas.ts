import { type Aviso, faturamento, type FaturamentoLista, diasEntre, type Nota, type NotaLista, normalizarCodigo, numeroOs, type SituacaoFaturamento } from '@rrvm/shared';
import { alias } from 'drizzle-orm/pg-core';
import { and, asc, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { Contexto } from '../http/registrar.ts';
import { consultaAnexos, saidaAnexo } from './arquivos.ts';
import { agrupar, contem, type Corte, dataEntre, emIds, escaparLike, ordem, paginar, type Quem, totalLinhas } from './comum.ts';
import { buscaEscopo, C, E, escoposPorIds, type LinhaEscopo, paginarEscopos } from './escopos.ts';
import { alcance } from '@rrvm/shared';

export const N = t.notas;
export const consultaNotas = (tx: Db) => tx.select({ n: N, cliente: { id: t.clientes.id, nome: t.clientes.razaoSocial }, total: totalLinhas }).from(N).innerJoin(t.clientes, eq(t.clientes.id, N.clienteId));
type Linha = Omit<Awaited<ReturnType<typeof consultaNotas>>[number], 'total'>;
/** O Suporte (alcance parcial) vê só número e data. */
export const veValorNota = (q: Quem): boolean => alcance(q.usuario.perfis, 'notas:ler') === 'tudo';
export async function saidaNotas(tx: Db, q: Quem, linhas: Linha[]): Promise<NotaLista[]> {
  const escopos = agrupar(linhas.length ? await tx.select({ notaId: t.notaEscopos.notaId, id: E.id, codigo: E.codigo }).from(t.notaEscopos).innerJoin(E, eq(E.id, t.notaEscopos.escopoId)).where(emIds(t.notaEscopos.notaId, linhas.map((l) => l.n.id))).orderBy(E.codigo, E.id) : [], (x) => x.notaId);
  const valor = veValorNota(q);
  return linhas.map(({ n, cliente }) => ({ id: n.id, numero: n.numero, serie: n.serie, tipo: n.tipo, dataEmissao: n.dataEmissao, status: n.status, cliente, escopos: (escopos.get(n.id) ?? []).map(({ id, codigo }) => ({ id, codigo })), ...(valor && { valorBrutoCentavos: n.valorBrutoCentavos }) }));
}
export function listarNotas(tx: Db, q: Quem, f: Contexto<'notas.csv'>['query'], corte: Corte) {
  const filtro = and(f.clienteId ? eq(N.clienteId, f.clienteId) : undefined, f.escopoId ? sql`exists (select 1 from nota_escopos x where x.nota_id = ${N.id} and x.escopo_id = ${f.escopoId})` : undefined, f.status ? eq(N.status, f.status) : undefined,
    f.semValor === undefined ? undefined : f.semValor ? isNull(N.valorBrutoCentavos) : sql`${N.valorBrutoCentavos} is not null`, dataEntre(N.dataEmissao, f.de, f.ate),
    f.q ? or(sql`${N.numero} like ${`${escaparLike(f.q)}%`}`, contem(t.clientes.busca, f.q), sql`exists (select 1 from nota_escopos x join escopos xe on xe.id = x.escopo_id where x.nota_id = ${N.id} and xe.codigo like ${`${escaparLike(normalizarCodigo(f.q))}%`})`) : undefined);
  // "0123" e "123" em ordem de número, não de letra.
  const col = { dataEmissao: N.dataEmissao, numero: sql`lpad(${N.numero}, 30, '0')`, cliente: t.clientes.razaoBusca }[f.ordenar]!;
  return paginar(corte, (l, d) => consultaNotas(tx).where(filtro).orderBy(ordem(col, f.direcao), N.id).limit(l).offset(d), (ls) => saidaNotas(tx, q, ls));
}
export async function lerNota(tx: Db, q: Quem, id: string): Promise<Nota> {
  const [l] = await consultaNotas(tx).where(eq(N.id, id));
  if (!l) throw naoEncontrado();
  const { n } = l;
  const base = { ...(await saidaNotas(tx, q, [l]))[0]!, importada: n.importada, versao: n.versao };
  if (!veValorNota(q)) return { ...base, avisos: [] };
  const retencoes = await tx.select().from(t.notaRetencoes).where(eq(t.notaRetencoes.notaId, id)).orderBy(asc(t.notaRetencoes.ordem));
  const alocacoes = await tx.select({ id: E.id, codigo: E.codigo, valorCentavos: t.notaEscopos.valorCentavos }).from(t.notaEscopos).innerJoin(E, eq(E.id, t.notaEscopos.escopoId)).where(eq(t.notaEscopos.notaId, id)).orderBy(E.codigo, E.id);
  const [autor] = n.canceladaPor ? await tx.select({ nome: t.usuarios.nome }).from(t.usuarios).where(eq(t.usuarios.id, n.canceladaPor)) : [];
  const substituta = alias(t.notas, 'substituta');
  const [sub] = n.notaSubstitutaId ? await tx.select({ id: substituta.id, numero: substituta.numero }).from(substituta).where(eq(substituta.id, n.notaSubstitutaId)) : [];
  const [anexo] = await consultaAnexos(tx).where(and(eq(t.anexos.notaId, id), isNull(t.anexos.removidoEm))).orderBy(desc(t.anexos.criadoEm)).limit(1);
  const liquidoCentavos = n.valorBrutoCentavos == null ? null : n.valorBrutoCentavos - retencoes.reduce((s, r) => s + r.valorCentavos, 0);
  const avisos: Aviso[] = liquidoCentavos != null && liquidoCentavos < 0 ? [{ codigo: 'liquido_negativo', mensagem: 'As retenções passam do valor da nota.' }] : [];
  return {
    ...base, emitenteCnpj: n.emitenteCnpj ?? '', municipioEmissor: n.municipioEmissor, chaveAcesso: n.chaveAcesso, valorIbsCentavos: n.valorIbsCentavos, valorCbsCentavos: n.valorCbsCentavos,
    retencoes: retencoes.map((r) => ({ tributo: r.tributo, descricao: r.descricao, baseCentavos: r.baseCentavos, aliquotaBp: r.aliquotaBp, valorCentavos: r.valorCentavos })), liquidoCentavos,
    alocacoes: alocacoes.map((a) => ({ escopo: { id: a.id, codigo: a.codigo }, valorCentavos: a.valorCentavos })), observacao: n.observacao, cancelamento: n.canceladaEm ? { em: n.canceladaEm, motivo: n.canceladaMotivo!, autor: autor?.nome ?? 'Sistema' } : null,
    notaSubstituta: sub ?? null, anexo: anexo ? saidaAnexo(anexo) : null, avisos,
  };
}

/* ---------- Faturamento ---------- */
const PADRAO: SituacaoFaturamento[] = ['a_faturar', 'parcial', 'valor_nao_informado'];
/** Valores das notas válidas de cada escopo. */
export async function alocadosDe(tx: Db, ids: string[], semNota?: string): Promise<Map<string, { numero: string; valorCentavos: number | null }[]>> {
  return ids.length ? agrupar(await tx.select({ escopoId: t.notaEscopos.escopoId, numero: N.numero, valorCentavos: t.notaEscopos.valorCentavos }).from(t.notaEscopos).innerJoin(N, eq(N.id, t.notaEscopos.notaId))
    .where(and(emIds(t.notaEscopos.escopoId, ids), eq(N.status, 'valida'), semNota ? sql`${N.id} <> ${semNota}` : undefined)).orderBy(N.dataEmissao, N.numero), (x) => x.escopoId) : new Map();
}
export async function saidaFaturamento(tx: Db, linhas: LinhaEscopo[]): Promise<FaturamentoLista[]> {
  const notas = await alocadosDe(tx, linhas.map((l) => l.e.id));
  return linhas.map(({ e, calc, os, cliente, servico }) => {
    const minhas = notas.get(e.id) ?? [];
    const f = faturamento(e.valorCentavos, minhas.map((n) => n.valorCentavos), e.encerramentoFaturamentoEm != null);
    return {
      escopo: { id: e.id, codigo: e.codigo, versao: e.versao }, os: { id: os.id, numero: numeroOs(os.numero) }, cliente, servico, statusSuporte: calc.statusSuporte, envioControladoria: e.envioControladoria!, devolucaoSuporte: e.devolucaoSuporte,
      diasTrabalho: e.devolucaoSuporte && e.envioControladoria ? diasEntre(e.envioControladoria, e.devolucaoSuporte) : null, valorCentavos: e.valorCentavos, ...f, notas: minhas.map((n) => n.numero), motivoEncerramento: e.encerramentoFaturamentoMotivo,
    };
  });
}
export function listarFaturamento(tx: Db, f: Contexto<'faturamento.csv'>['query'], corte: Corte) {
  const filtro = and(sql`${E.envioControladoria} is not null`, isNull(E.canceladoEm), inArray(C.situacaoFaturamento, f.situacao?.length ? f.situacao : PADRAO), f.clienteId ? eq(t.ordensServico.clienteId, f.clienteId) : undefined, dataEntre(E.envioControladoria, f.de, f.ate),
    f.q ? or(buscaEscopo(f.q), sql`exists (select 1 from nota_escopos x join notas xn on xn.id = x.nota_id where x.escopo_id = ${E.id} and xn.numero = ${f.q})`) : undefined);
  const col = { envioControladoria: E.envioControladoria, cliente: t.clientes.razaoBusca, codigo: E.codigo }[f.ordenar]!;
  return paginarEscopos(tx, corte, filtro, ordem(col, f.direcao), (ls) => saidaFaturamento(tx, ls));
}
export async function lerFaturamento(tx: Db, id: string): Promise<FaturamentoLista> {
  const l = await escoposPorIds(tx, [id]);
  if (!l.length) throw naoEncontrado();
  return (await saidaFaturamento(tx, l))[0]!;
}
