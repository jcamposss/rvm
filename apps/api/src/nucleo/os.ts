import { type Aviso, type EventoLinhaTempo, numeroOs, type Os, type OsLista } from '@rrvm/shared';
import { and, asc, desc, eq, exists, notInArray, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { Contexto } from '../http/registrar.ts';
import { consultaAtendimentos, saidaAtendimentos } from './atendimentos.ts';
import { contem, type Corte, emIds, instanteEntre, iso, motivoCitaValor, ordem, paginar, type Quem, tem, totalLinhas } from './comum.ts';
import { consultaDocumentos, documentosOcultos, saidaDocumentos } from './documentos.ts';
import { assinaturaPendente, E, C, escoposPorIds, numeroOsDaBusca, saidaEscopos } from './escopos.ts';
import { consultaNotas, saidaNotas, veValorNota } from './notas.ts';
import { saidaContato, saidaEndereco } from '../rotas/cadastros.ts';

export const O = t.ordensServico;
const pendente = (tx: Db) => exists(tx.select({ x: sql`1` }).from(t.atendimentos).where(and(eq(t.atendimentos.osId, O.id), assinaturaPendente)));
function saidaOs(linhas: Omit<Awaited<ReturnType<typeof buscar>>[number], 'total'>[]): OsLista[] {
  return linhas.map(({ o, cliente, proposta, escopos, finalizados, pendente: p }) => ({ id: o.id, numero: numeroOs(o.numero), codigoBase: o.codigoBase, cliente, proposta, tipo: o.tipo, criadoEm: iso(o.criadoEm), escopos: escopos ?? 0, escoposFinalizados: finalizados ?? 0, assinaturaPendente: p as boolean, importada: o.importada }));
}
/** Contagem por OS calculada uma vez para todas, não uma consulta por linha. */
function buscar(tx: Db, filtro: (somas: { ativos: SQL; finalizados: SQL }) => SQL | undefined, ordenacao: SQL[], limite: number, desloc: number) {
  const somas = tx.select({ osId: E.osId, ativos: sql<number>`(count(*) filter (where ${C.status} <> 'cancelado'))::int`.as('ativos'), finalizados: sql<number>`(count(*) filter (where ${C.status} = 'finalizado'))::int`.as('finalizados') }).from(E).innerJoin(C, eq(C.escopoId, E.id)).groupBy(E.osId).as('somas');
  return tx.select({ o: O, cliente: { id: t.clientes.id, nome: t.clientes.razaoSocial }, proposta: { id: t.propostas.id, numero: t.propostas.numero }, escopos: somas.ativos, finalizados: somas.finalizados, pendente: pendente(tx), total: totalLinhas }).from(O)
    .innerJoin(t.clientes, eq(t.clientes.id, O.clienteId)).leftJoin(t.propostas, eq(t.propostas.id, O.propostaId)).leftJoin(somas, eq(somas.osId, O.id)).where(filtro({ ativos: sql`${somas.ativos}`, finalizados: sql`${somas.finalizados}` })).orderBy(...ordenacao, sql`${O.id}`).limit(limite).offset(desloc);
}
export function listarOs(tx: Db, f: Contexto<'os.csv'>['query'], corte: Corte) {
  const n = f.q ? numeroOsDaBusca(f.q) : null;
  const col = { numero: O.numero, criadoEm: O.criadoEm, cliente: t.clientes.razaoBusca }[f.ordenar]!;
  return paginar(corte, (l, d) => buscar(tx, (s) => {
    const aberta = sql`coalesce(${s.ativos}, 0) > coalesce(${s.finalizados}, 0)`;
    return and(f.clienteId ? eq(O.clienteId, f.clienteId) : undefined, f.aberta === undefined ? undefined : f.aberta ? aberta : sql`not (${aberta})`, f.assinaturaPendente === undefined ? undefined : f.assinaturaPendente ? pendente(tx) : sql`not ${pendente(tx)}`, instanteEntre(O.criadoEm, f.de, f.ate),
      f.q ? or(contem(t.clientes.busca, f.q), n == null ? undefined : eq(O.numero, n), eq(O.codigoBase, f.q), sql`exists (select 1 from escopo_os_papel p join escopos pe on pe.id = p.escopo_id where pe.os_id = ${O.id} and p.numero = ${f.q})`) : undefined);
  }, [ordem(col, f.direcao)], l, d), (ls) => saidaOs(ls));
}
/** Subtotal, desconto e total dos escopos ativos. Valor alterado depois da proposta entra sem desconto. null se falta valor em algum. */
export async function totaisOs(tx: Db, osId: string): Promise<{ linhas: LinhaPreco[]; totais: NonNullable<Os['totais']> | null }> {
  const itens = await tx.select({ e: E, servico: t.servicos.nome, i: t.propostaItens }).from(E).innerJoin(t.servicos, eq(t.servicos.id, E.servicoId)).leftJoin(t.propostaItens, eq(t.propostaItens.id, E.propostaItemId)).where(and(eq(E.osId, osId), sql`${E.canceladoEm} is null`)).orderBy(asc(E.indice), asc(E.mesReferencia), asc(E.codigo));
  const linhas = itens.map(({ e, servico, i }): LinhaPreco => {
    const igual = i != null && e.valorCentavos === i.liquidoCentavos;
    return { codigo: e.codigo, servico, descricao: e.descricao, quantidadeMilesimos: igual ? i.quantidadeMilesimos : 1000, unitarioCentavos: igual ? i.unitarioCentavos : e.valorCentavos, subtotalCentavos: igual ? i.subtotalCentavos : e.valorCentavos, descontoCentavos: igual ? i.subtotalCentavos - i.liquidoCentavos : 0, totalCentavos: e.valorCentavos };
  });
  const soma = (k: 'subtotalCentavos' | 'descontoCentavos' | 'totalCentavos') => linhas.reduce((s, l) => s + (l[k] ?? 0), 0);
  return { linhas, totais: !linhas.length || linhas.some((l) => l.totalCentavos == null) ? null : { subtotalCentavos: soma('subtotalCentavos'), descontoCentavos: soma('descontoCentavos'), totalCentavos: soma('totalCentavos') } };
}
export type LinhaPreco = { codigo: string; servico: string; descricao: string | null; quantidadeMilesimos: number; unitarioCentavos: number | null; subtotalCentavos: number | null; descontoCentavos: number; totalCentavos: number | null };

export async function lerOs(tx: Db, q: Quem, id: string): Promise<Os> {
  const [l] = await tx.select({ o: O, cliente: { id: t.clientes.id, nome: t.clientes.razaoSocial }, proposta: { id: t.propostas.id, numero: t.propostas.numero }, pendente: pendente(tx) }).from(O).innerJoin(t.clientes, eq(t.clientes.id, O.clienteId)).leftJoin(t.propostas, eq(t.propostas.id, O.propostaId)).where(eq(O.id, id));
  if (!l) throw naoEncontrado();
  const { o } = l;
  const escopos = await saidaEscopos(tx, q, await escoposPorIds(tx, (await tx.select({ id: E.id }).from(E).where(eq(E.osId, id)).orderBy(asc(E.indice), asc(E.mesReferencia), asc(E.codigo))).map((e) => e.id)));
  const [lista] = saidaOs([{ ...l, escopos: escopos.filter((e) => e.status !== 'cancelado').length, finalizados: escopos.filter((e) => e.status === 'finalizado').length }]);
  const [contato] = o.contatoId ? await tx.select().from(t.clienteContatos).where(eq(t.clienteContatos.id, o.contatoId)) : [];
  const [endereco] = o.enderecoId ? await tx.select().from(t.clienteEnderecos).where(eq(t.clienteEnderecos.id, o.enderecoId)) : [];
  const atendimentos = await saidaAtendimentos(tx, await consultaAtendimentos(tx).where(eq(t.atendimentos.osId, id)).orderBy(desc(t.atendimentos.dataInicio), t.atendimentos.id));
  const documentos = tem(q, 'documentos:ler') ? await saidaDocumentos(tx, q, await consultaDocumentos(tx).where(eq(E.osId, id)).orderBy(desc(t.documentos.criadoEm), t.documentos.id)) : [];
  const notas = tem(q, 'notas:ler') ? await saidaNotas(tx, q, await consultaNotas(tx).where(sql`exists (select 1 from nota_escopos ne join escopos x on x.id = ne.escopo_id where ne.nota_id = ${t.notas.id} and x.os_id = ${id})`).orderBy(desc(t.notas.dataEmissao), t.notas.id)) : undefined;
  const avisos: Aviso[] = [];
  if (lista!.assinaturaPendente) avisos.push({ codigo: 'assinatura_pendente', mensagem: 'Há atendimento concluído sem a assinatura do cliente.' });
  if (escopos.some((e) => e.atrasado)) avisos.push({ codigo: 'atrasado', mensagem: 'Há escopo atrasado.' });
  return { ...lista!, contato: contato ? saidaContato(contato) : null, endereco: endereco ? saidaEndereco(endereco) : null, observacao: o.observacao, escopos, atendimentos, documentos, ...(notas && { notas }), ...(tem(q, 'precos:ler') && { totais: (await totaisOs(tx, id)).totais }), avisos, versao: o.versao };
}
/** Vem da auditoria: o resumo nunca traz valor nem título de documento sensível. */
export async function linhaTempo(tx: Db, q: Quem, id: string): Promise<EventoLinhaTempo[]> {
  const [os] = await tx.select().from(O).where(eq(O.id, id));
  if (!os) throw naoEncontrado();
  const U = t.auditoria;
  const codigo = sql<string | null>`case ${U.entidade} when 'escopo' then (select x.codigo from escopos x where x.id::text = ${U.entidadeId}) when 'documento' then (select x.codigo from documentos y join escopos x on x.id = y.escopo_id where y.id::text = ${U.entidadeId}) end`;
  // Ids primeiro: com subconsultas em OR o banco leria a auditoria inteira.
  const escopos = (await tx.select({ id: E.id }).from(E).where(eq(E.osId, id))).map((x) => x.id);
  const ids = { os: [id], proposta: os.propostaId ? [os.propostaId] : [], escopo: escopos, atendimento: (await tx.select({ id: t.atendimentos.id }).from(t.atendimentos).where(eq(t.atendimentos.osId, id))).map((x) => x.id),
    documento: (await tx.select({ id: t.documentos.id }).from(t.documentos).where(emIds(t.documentos.escopoId, escopos))).map((x) => x.id), nota: tem(q, 'notas:ler') ? (await tx.selectDistinct({ id: t.notaEscopos.notaId }).from(t.notaEscopos).where(emIds(t.notaEscopos.escopoId, escopos))).map((x) => x.id) : [] };
  const de = Object.entries(ids).filter(([, l]) => l.length).map(([entidade, l]) => sql`(${U.entidade} = ${entidade} and ${U.entidadeId} = any(${`{${l.join(',')}}`}::text[]))`);
  const linhas = await tx.select({ a: { em: U.em, usuario: U.usuarioNome, entidade: U.entidade, entidadeId: U.entidadeId, resumo: U.resumo, motivo: U.motivo, antes: U.antes, depois: U.depois }, codigo }).from(U).where(and(notInArray(U.acao, ['exportar', 'acessar_sensivel']), or(...de))).orderBy(desc(U.em), U.id).limit(500);
  const ocultos = await documentosOcultos(tx, q, linhas.flatMap(({ a }) => (a.entidade === 'documento' && a.entidadeId ? [a.entidadeId] : [])));
  // O motivo segue a permissão do assunto: preço da proposta, valor da nota, valor do escopo, documento sensível.
  const veMotivo = (a: (typeof linhas)[number]['a']): boolean => (a.entidade === 'documento' ? !ocultos.has(a.entidadeId!) : a.entidade === 'proposta' ? tem(q, 'precos:ler') : a.entidade === 'nota' ? veValorNota(q) : tem(q, 'escopo_valor:ler') || !motivoCitaValor(a));
  return linhas.map(({ a, codigo: c }) => ({
    em: iso(a.em), autor: a.usuario ?? 'Sistema', tipo: a.resumo === 'Registrou uma ocorrência' ? 'ocorrencia' : (a.entidade as EventoLinhaTempo['tipo']), titulo: a.resumo,
    detalhe: a.resumo === 'Registrou uma ocorrência' ? String((a.depois as { texto?: string } | null)?.texto ?? '') || null : veMotivo(a) ? a.motivo : null, escopoCodigo: c,
  }));
}
