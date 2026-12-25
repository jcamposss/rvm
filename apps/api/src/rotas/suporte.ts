import { diasEntre, formatarData, hojeSP, numeroOs, ROTULO_STATUS, ROTULO_STATUS_SUPORTE, type SuporteLista } from '@rrvm/shared';
import { and, eq, inArray, isNull, ne, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import type { Contexto, Manipuladores } from '../http/registrar.ts';
import { agrupar, type Corte, emIds, ordem, responderCsv, TUDO } from '../nucleo/comum.ts';
import { D } from '../nucleo/documentos.ts';
import { buscaEscopo, C, E, type LinhaEscopo, paginarEscopos } from '../nucleo/escopos.ts';

const temDoc = (...estados: string[]): SQL => sql`exists (select 1 from documentos x where x.escopo_id = ${E.id} and x.estado in (${sql.join(estados.map((e) => sql`${e}`), sql`, `)}))`;
export const ETAPAS = {
  a_revisar: temDoc('aguardando_revisao', 'em_revisao'), com_pendencia: temDoc('pendente'), a_enviar_cliente: temDoc('liberado'), a_enviar_controladoria: sql`${E.envioControladoria} is null`,
  // Sem documento previsto não há envio ao cliente a esperar.
  encerrados: sql`(${E.envioControladoria} is not null and (${C.envioCliente} is not null or coalesce(${C.previsto}, 0) = 0))`,
};
export const naFila = and(sql`${C.primeiraLiberacao} is not null`, isNull(E.canceladoEm))!;
async function saida(tx: Db, linhas: LinhaEscopo[]): Promise<SuporteLista[]> {
  const ids = linhas.map((l) => l.e.id);
  const docs = agrupar(await tx.select({ escopoId: D.escopoId, estado: D.estado, n: sql<number>`count(*)::int` }).from(D).where(emIds(D.escopoId, ids)).groupBy(D.escopoId, D.estado), (x) => x.escopoId);
  const pessoas = agrupar(await tx.selectDistinct({ escopoId: D.escopoId, nome: t.usuarios.nome }).from(D).innerJoin(t.usuarios, eq(t.usuarios.id, D.responsavelRevisaoId)).where(and(emIds(D.escopoId, ids), ne(D.estado, 'cancelado'))).orderBy(t.usuarios.nome), (x) => x.escopoId);
  const hoje = hojeSP();
  return linhas.map(({ e, calc: c, os, cliente, servico }) => ({
    escopo: { id: e.id, codigo: e.codigo, versao: e.versao }, os: { id: os.id, numero: numeroOs(os.numero) }, cliente, servico, status: c.status, statusSuporte: c.statusSuporte, liberacao: e.dataLiberacao ? 'total' : 'parcial', previsto: c.previsto, executado: c.executado, liberado: c.liberado,
    termino: c.termino, dataLiberacao: e.dataLiberacao, responsaveis: (pessoas.get(e.id) ?? []).map((p) => p.nome), diasParado: e.envioControladoria ? null : diasEntre(c.primeiraLiberacao!, hoje), documentosPorEstado: Object.fromEntries((docs.get(e.id) ?? []).map((d) => [d.estado, d.n])),
    envioCliente: c.envioCliente, envioControladoria: e.envioControladoria, devolucaoSuporte: e.devolucaoSuporte,
  }));
}
export function listarSuporte(tx: Db, f: Contexto<'suporte.csv'>['query'], corte: Corte) {
  const filtro = and(naFila, f.statusSuporte?.length ? inArray(C.statusSuporte, f.statusSuporte) : undefined, f.responsavelId ? sql`exists (select 1 from documentos x where x.escopo_id = ${E.id} and x.responsavel_revisao_id = ${f.responsavelId} and x.estado <> 'cancelado')` : undefined,
    f.clienteId ? eq(t.ordensServico.clienteId, f.clienteId) : undefined, f.etapa ? ETAPAS[f.etapa] : undefined, f.q ? buscaEscopo(f.q) : undefined);
  const col = { diasParado: sql`case when ${E.envioControladoria} is null then hoje_sp() - ${C.primeiraLiberacao} end`, dataLiberacao: E.dataLiberacao, cliente: t.clientes.razaoBusca, codigo: E.codigo }[f.ordenar]!;
  return paginarEscopos(tx, corte, filtro, ordem(col, f.direcao), (ls) => saida(tx, ls));
}

export const suporte = {
  'suporte.fila': ({ db, query }) => listarSuporte(db, query, query),
  'suporte.csv': async (c) => responderCsv(c, 'escopo', 'suporte', (await listarSuporte(c.db, c.query, TUDO)).itens, [
    ['Código', (i) => i.escopo.codigo], ['OS', (i) => i.os.numero], ['Cliente', (i) => i.cliente.nome], ['Serviço', (i) => i.servico.nome], ['Status', (i) => ROTULO_STATUS[i.status]], ['Suporte', (i) => (i.statusSuporte ? ROTULO_STATUS_SUPORTE[i.statusSuporte] : '')], ['Liberação', (i) => (i.liberacao === 'total' ? 'Total' : 'Parcial')],
    ['Previsto', (i) => i.previsto], ['Executado', (i) => i.executado], ['Liberado', (i) => i.liberado], ['Término', (i) => formatarData(i.termino)], ['Liberação técnica', (i) => formatarData(i.dataLiberacao)], ['Responsáveis', (i) => i.responsaveis.join(', ')], ['Dias parado', (i) => i.diasParado],
    ['Envio ao cliente', (i) => formatarData(i.envioCliente)], ['Envio à Controladoria', (i) => formatarData(i.envioControladoria)], ['Devolução', (i) => formatarData(i.devolucaoSuporte)],
  ]),
} satisfies Manipuladores;
