import { type Alcance, type Art, type Documento, diasEntre, PERFIS_DOCUMENTO_SENSIVEL, type Quantidades, ROTULO_TIPO_DOCUMENTO, type TipoDocumento, type VersaoDocumento } from '@rrvm/shared';
import { alias } from 'drizzle-orm/pg-core';
import { and, desc, eq, inArray, isNull, ne, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { Contexto } from '../http/registrar.ts';
import { consultaAnexos, saidaAnexo } from './arquivos.ts';
import { agrupar, contem, type Corte, emIds, escaparLike, exigirVersao, iso, ordem, paginar, type Quem, regra, totalLinhas } from './comum.ts';
import { executadoPorTipo } from './escopos.ts';
import { normalizarCodigo, normalizarTexto } from '@rrvm/shared';

export const D = t.documentos;
export type LinhaDocumentoBanco = typeof t.documentos.$inferSelect;
const revisor = alias(t.usuarios, 'revisor');
export const consultaDocumentos = (tx: Db) => tx.select({ d: D, codigo: t.escopos.codigo, cliente: { id: t.clientes.id, nome: t.clientes.razaoSocial }, revisor: { id: revisor.id, nome: revisor.nome }, art: t.arts, total: totalLinhas }).from(D)
  .innerJoin(t.escopos, eq(t.escopos.id, D.escopoId)).innerJoin(t.ordensServico, eq(t.ordensServico.id, t.escopos.osId)).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId)).leftJoin(revisor, eq(revisor.id, D.responsavelRevisaoId)).leftJoin(t.arts, eq(t.arts.documentoId, D.id));
type Linha = Omit<Awaited<ReturnType<typeof consultaDocumentos>>[number], 'total'>;
export const veSensivel = (q: Quem): boolean => q.usuario.perfis.some((p) => PERFIS_DOCUMENTO_SENSIVEL.includes(p));

/** O motivo de uma pendência em PPP ou laudo nominal pode trazer dado de saúde. */
export const MOTIVO_RESTRITO = 'Restrito: documento sensível.';
export async function saidaDocumentos(tx: Db, q: Quem, linhas: Linha[]): Promise<Documento[]> {
  if (!linhas.length) return [];
  const ids = linhas.map((l) => l.d.id);
  const autorRevisao = alias(t.usuarios, 'autor_revisao');
  const revisoes = agrupar(await tx.select({ r: t.documentoRevisoes, autor: autorRevisao.nome }).from(t.documentoRevisoes).innerJoin(autorRevisao, eq(autorRevisao.id, t.documentoRevisoes.autorId)).where(emIds(t.documentoRevisoes.documentoId, ids)).orderBy(desc(t.documentoRevisoes.revisao)), (x) => x.r.documentoId);
  const anexos = new Map((await consultaAnexos(tx).where(emIds(t.anexos.documentoId, ids))).map((a) => [a.a.id, a]));
  const pendencias = new Map((await tx.select({ p: t.documentoPendencias, autor: t.usuarios.nome }).from(t.documentoPendencias).innerJoin(t.usuarios, eq(t.usuarios.id, t.documentoPendencias.autorId)).where(and(emIds(t.documentoPendencias.documentoId, ids), isNull(t.documentoPendencias.resolvidaEm)))).map((x) => [x.p.documentoId, x]));
  const livre = veSensivel(q);
  return linhas.map(({ d, codigo, cliente, revisor: r, art }) => {
    const restrito = d.sensivel && !livre;
    const p = pendencias.get(d.id);
    return {
      id: d.id, escopo: { id: d.escopoId, codigo }, cliente, atendimentoId: d.atendimentoId, tipo: d.tipo, numero: restrito ? null : d.numero, titulo: restrito ? null : d.titulo, quantidade: d.quantidade, estado: d.estado, sensivel: d.sensivel, restrito, revisaoAtual: d.revisaoAtual,
      revisoes: restrito ? [] : (revisoes.get(d.id) ?? []).map(({ r: x, autor }): VersaoDocumento => ({ revisao: x.revisao, arquivo: saidaAnexo(anexos.get(x.anexoId)!), motivo: x.motivo, autor, criadaEm: iso(x.criadaEm), liberadaEm: x.liberadaEm ? iso(x.liberadaEm) : null, substituida: x.revisao < d.revisaoAtual })),
      responsavelRevisao: r, inicioRevisao: d.inicioRevisao, terminoRevisao: d.terminoRevisao, diasRevisao: d.inicioRevisao && d.terminoRevisao ? diasEntre(d.inicioRevisao, d.terminoRevisao) : null, liberacaoTecnicaEm: d.liberacaoTecnicaEm, liberadoEm: d.liberadoEm, enviadoClienteEm: d.enviadoClienteEm,
      pendencia: p ? { motivo: restrito ? MOTIVO_RESTRITO : p.p.motivo, destino: p.p.destino, abertaEm: iso(p.p.abertaEm), autor: p.autor } : null, art: art && !restrito ? saidaArt(art) : null, motivoCancelamento: restrito && d.motivoCancelamento ? MOTIVO_RESTRITO : d.motivoCancelamento, versao: d.versao,
    };
  });
}
export const saidaArt = ({ documentoId: _d, ...a }: typeof t.arts.$inferSelect): Art => a;
export async function lerDocumento(tx: Db, q: Quem, id: string): Promise<Documento> {
  const l = await consultaDocumentos(tx).where(eq(D.id, id));
  if (!l.length) throw naoEncontrado();
  return (await saidaDocumentos(tx, q, l))[0]!;
}
export function listarDocumentos(tx: Db, q: Quem, f: Omit<Contexto<'documentos.listar'>['query'], 'pagina' | 'porPagina'>, corte: Corte) {
  // Quem não vê documento sensível também não o descobre pela busca.
  const texto = f.q ? and(sql`sem_acento(coalesce(${D.numero}, '') || ' ' || coalesce(${D.titulo}, '')) like ${`%${escaparLike(normalizarTexto(f.q))}%`}`, veSensivel(q) ? undefined : eq(D.sensivel, false)) : undefined;
  const filtro: SQL | undefined = and(f.tipo ? eq(D.tipo, f.tipo) : undefined, f.estado?.length ? inArray(D.estado, f.estado) : undefined, f.escopoId ? eq(D.escopoId, f.escopoId) : undefined, f.osId ? eq(t.escopos.osId, f.osId) : undefined,
    f.responsavelId ? eq(D.responsavelRevisaoId, f.responsavelId) : undefined, f.q ? or(texto, contem(t.clientes.busca, f.q), sql`${t.escopos.codigo} like ${`${escaparLike(normalizarCodigo(f.q))}%`}`) : undefined);
  // Ordenar por número revelaria a posição do restrito: ele vai para o fim, como vazio.
  const numero = veSensivel(q) ? D.numero : sql`case when ${D.sensivel} then null else ${D.numero} end`;
  return paginar(corte, (l, d) => consultaDocumentos(tx).where(filtro).orderBy(ordem(f.ordenar === 'numero' ? numero : D.criadoEm, f.direcao), D.id).limit(l).offset(d), (ls) => saidaDocumentos(tx, q, ls));
}

/** Responsável do atendimento? Técnico de fora da equipe não descobre que o documento existe. */
export async function papelNoAtendimento(tx: Db, q: Quem, atendimentoId: string | null): Promise<'responsavel' | 'auxiliar' | null> {
  if (!atendimentoId || !q.usuario.profissionalId) return null;
  const [m] = await tx.select({ papel: t.atendimentoEquipe.papel }).from(t.atendimentoEquipe).innerJoin(t.atendimentos, eq(t.atendimentos.id, t.atendimentoEquipe.atendimentoId))
    .where(and(eq(t.atendimentoEquipe.atendimentoId, atendimentoId), eq(t.atendimentoEquipe.profissionalId, q.usuario.profissionalId), sql`${t.atendimentos.estado} not in ('agendado', 'cancelado')`));
  return m?.papel ?? null;
}
export async function travarDocumento(tx: Db, q: Quem & { alcance: Alcance }, id: string, versao: number): Promise<{ d: LinhaDocumentoBanco; papel: 'responsavel' | 'auxiliar' | null }> {
  const [d] = await tx.select().from(D).where(eq(D.id, id)).for('update');
  if (!d) throw naoEncontrado();
  const papel = await papelNoAtendimento(tx, q, d.atendimentoId);
  if (q.alcance === 'proprios' && !papel) throw naoEncontrado();
  await exigirVersao(d.versao, versao, () => lerDocumento(tx, q, id));
  return { d, papel };
}
/** Soma por tipo ≤ executado do tipo (RF-402.b). ART não entra. Trave o escopo antes. */
export async function conferirQuantidade(tx: Db, escopoId: string, tipo: TipoDocumento, quantidade: number, documentoId?: string): Promise<void> {
  if (tipo === 'art') return;
  const executado = (await executadoPorTipo(tx, escopoId))[tipo as keyof Quantidades] ?? 0;
  const [s] = await tx.select({ n: sql<number>`coalesce(sum(${D.quantidade}), 0)::int` }).from(D).where(and(eq(D.escopoId, escopoId), eq(D.tipo, tipo), ne(D.estado, 'cancelado'), documentoId ? ne(D.id, documentoId) : undefined));
  if (s!.n + quantidade > executado) throw regra(`${ROTULO_TIPO_DOCUMENTO[tipo]}: executado ${executado}, já registrado ${s!.n}. Não cabe mais ${quantidade}.`, 'quantidade');
}
/** Destes ids (texto, da auditoria), quais são de documento sensível que esta pessoa não pode ver. */
export async function documentosOcultos(tx: Db, q: Quem, ids: string[]): Promise<Set<string>> {
  if (!ids.length || veSensivel(q)) return new Set();
  return new Set((await tx.select({ id: D.id }).from(D).where(and(emIds(D.id, ids), D.sensivel))).map((d) => d.id));
}
/** Para a auditoria: documento sensível entra sem conteúdo. */
export const resumoDocumento = (d: Documento) => ({ tipo: d.tipo, quantidade: d.quantidade, sensivel: d.sensivel, ...(!d.sensivel && { numero: d.numero, titulo: d.titulo, art: d.art }) });
