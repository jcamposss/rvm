import {
  type Aviso, codigoEscopo, escopoDoItem, type ItemComEscopo, type ContagemStatus, type Data, type Escopo, type EscopoLista, formatarReais, type HistoricoCampo, hojeSP, type ModeloEscopo, normalizarCodigo, numeroOs, type Pagina, type Quantidades, ROTULO_GRUPO_SERVICO, ROTULO_MATERIAL, ROTULO_NATUREZA, somaDocumentos, STATUS, type Status,
} from '@rrvm/shared';
import { and, asc, desc, eq, inArray, isNull, ne, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { Contexto } from '../http/registrar.ts';
import { agrupar, canonico, contem, type Corte, dataEntre, emIds, escaparLike, exigirVersao, iso, notificar, ordem, paginar, type Quem, regra, tem, totalLinhas, transicaoInvalida } from './comum.ts';
import { lerEquipamentos, naOrdem } from './equipamentos.ts';

export const E = t.escopos;
export const C = t.escoposCalculados;
export type LinhaEscopoBanco = typeof t.escopos.$inferSelect;
export const colunasCalculadas = {
  previsto: C.previsto, executado: C.executado, liberado: C.liberado, inicio: C.inicio, termino: C.termino, dataPlanejada: C.dataPlanejada, atrasado: C.atrasado, diasTrabalhados: C.diasTrabalhados, envioCliente: C.envioCliente,
  primeiraLiberacao: C.primeiraLiberacao, statusEscopo: C.statusEscopo, statusSuporte: C.statusSuporte, status: C.status, faturadoCentavos: C.faturadoCentavos, situacaoFaturamento: C.situacaoFaturamento, futuro: C.futuro,
};
/** Base de todas as listas por escopo: escopo + calculados + OS + cliente + serviço. */
export const colunasEscopo = {
  e: t.escopos, calc: colunasCalculadas, os: { id: t.ordensServico.id, numero: t.ordensServico.numero, tipo: t.ordensServico.tipo, propostaId: t.ordensServico.propostaId, codigoBase: t.ordensServico.codigoBase },
  cliente: { id: t.clientes.id, nome: t.clientes.razaoSocial }, servico: { id: t.servicos.id, nome: t.servicos.nome },
};
export const consultaEscopos = (tx: Db) => tx.select({ ...colunasEscopo, total: totalLinhas }).from(E).innerJoin(C, eq(C.escopoId, E.id)).innerJoin(t.ordensServico, eq(t.ordensServico.id, E.osId)).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId)).innerJoin(t.servicos, eq(t.servicos.id, E.servicoId));
/**
 * Poucos escopos por id: o LATERAL com LIMIT faz o banco calcular só eles, por índice. Sem isso a visão é montada inteira (10.000 linhas) para mostrar 25.
 * Devolve na ordem dos ids.
 */
export async function escoposPorIds(tx: Db, ids: string[]): Promise<LinhaEscopo[]> {
  if (!ids.length) return [];
  const calc = tx.select(colunasCalculadas).from(C).where(eq(C.escopoId, E.id)).limit(1).as('calc');
  const linhas = await tx.select({ e: t.escopos, calc: calcDe(calc as unknown as Calc), os: colunasEscopo.os, cliente: colunasEscopo.cliente, servico: colunasEscopo.servico }).from(E).innerJoinLateral(calc, sql`true`).innerJoin(t.ordensServico, eq(t.ordensServico.id, E.osId)).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId)).innerJoin(t.servicos, eq(t.servicos.id, E.servicoId)).where(emIds(E.id, ids));
  const por = new Map(linhas.map((l) => [l.e.id, l]));
  return ids.flatMap((id) => por.get(id) ?? []);
}
type Calc = { [K in keyof typeof colunasCalculadas]: (typeof colunasCalculadas)[K] };
const calcDe = (c: Calc): Calc => ({ previsto: c.previsto, executado: c.executado, liberado: c.liberado, inicio: c.inicio, termino: c.termino, dataPlanejada: c.dataPlanejada, atrasado: c.atrasado, diasTrabalhados: c.diasTrabalhados, envioCliente: c.envioCliente, primeiraLiberacao: c.primeiraLiberacao,
  statusEscopo: c.statusEscopo, statusSuporte: c.statusSuporte, status: c.status, faturadoCentavos: c.faturadoCentavos, situacaoFaturamento: c.situacaoFaturamento, futuro: c.futuro });
const PAGINA_CURTA = 200;
/** Página de escopos em dois passos: ids com o total (só as colunas do filtro) e depois as linhas completas. CSV vai de uma vez. */
export async function paginarEscopos<T>(tx: Db, corte: Corte, filtro: SQL | undefined, ordenacao: SQL, montar: (l: LinhaEscopo[]) => Promise<T[]>): Promise<Pagina<T>> {
  if (corte.porPagina > PAGINA_CURTA) return paginar(corte, (l, d) => consultaEscopos(tx).where(filtro).orderBy(ordenacao, E.id).limit(l).offset(d), (ls) => montar(ls));
  return paginar(corte, (l, d) => tx.select({ id: E.id, total: totalLinhas }).from(E).innerJoin(C, eq(C.escopoId, E.id)).innerJoin(t.ordensServico, eq(t.ordensServico.id, E.osId)).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId)).where(filtro).orderBy(ordenacao, E.id).limit(l).offset(d),
    async (ls) => montar(await escoposPorIds(tx, ls.map((x) => x.id))));
}
export type LinhaEscopo = Omit<Awaited<ReturnType<typeof consultaEscopos>>[number], 'total'>;

/** "OS-000123", "os 123" ou "123" → 123. */
export const numeroOsDaBusca = (q: string): number | null => { const m = /^\s*(?:os)?[\s-]*0*(\d{1,9})\s*$/i.exec(q); return m ? Number(m[1]) : null; };
export function buscaEscopo(q: string): SQL {
  const n = numeroOsDaBusca(q);
  return or(sql`${E.codigo} like ${`${escaparLike(normalizarCodigo(q))}%`}`, contem(t.clientes.busca, q), n == null ? undefined : eq(t.ordensServico.numero, n),
    sql`exists (select 1 from ${t.escopoOsPapel} pp where pp.escopo_id = ${E.id} and pp.numero = ${q.trim()})`)!;
}
type Filtro = Omit<Contexto<'escopos.contagem'>['query'], never>;
function filtroEscopos(f: Filtro, comStatus: boolean): SQL | undefined {
  const fixo = !!(f.osId || f.propostaId);
  const exige = f.exigeCampo ?? (fixo ? 'todos' : 'sim');
  const data = { dataEnvioEscopo: E.dataEnvioEscopo, inicio: C.inicio, termino: C.termino, dataLiberacao: E.dataLiberacao }[f.campoData];
  return and(
    comStatus ? (f.status?.length ? inArray(C.status, f.status) : ne(C.status, 'cancelado')) : undefined,
    f.statusSuporte?.length ? inArray(C.statusSuporte, f.statusSuporte) : undefined, f.material?.length ? inArray(E.material, f.material) : undefined,
    f.clienteId ? eq(t.ordensServico.clienteId, f.clienteId) : undefined, f.osId ? eq(E.osId, f.osId) : undefined, f.propostaId ? eq(t.ordensServico.propostaId, f.propostaId) : undefined, f.servicoId ? eq(E.servicoId, f.servicoId) : undefined,
    f.profissionalId ? sql`exists (select 1 from atendimento_escopos ae join atendimentos a on a.id = ae.atendimento_id join atendimento_equipe eq on eq.atendimento_id = a.id where ae.escopo_id = ${E.id} and eq.profissional_id = ${f.profissionalId} and a.estado <> 'cancelado')` : undefined,
    f.grupo ? eq(E.grupo, f.grupo) : undefined, f.tipo ? eq(t.ordensServico.tipo, f.tipo) : undefined, exige === 'todos' ? undefined : eq(E.exigeCampo, exige === 'sim'), f.incluirFuturos || fixo ? undefined : eq(C.futuro, false),
    f.atrasado === undefined ? undefined : eq(C.atrasado, f.atrasado), dataEntre(data, f.de, f.ate), f.q ? buscaEscopo(f.q) : undefined);
}
/** Números de OS de papel e técnicos dos escopos da página. */
async function complementos(tx: Db, ids: string[]) {
  const papel = agrupar(await tx.select().from(t.escopoOsPapel).where(emIds(t.escopoOsPapel.escopoId, ids)).orderBy(t.escopoOsPapel.numero), (x) => x.escopoId);
  const tecnicos = agrupar(await tx.selectDistinct({ escopoId: t.atendimentoEscopos.escopoId, nome: t.profissionais.nome, papel: t.atendimentoEquipe.papel }).from(t.atendimentoEscopos)
    .innerJoin(t.atendimentos, eq(t.atendimentos.id, t.atendimentoEscopos.atendimentoId)).innerJoin(t.atendimentoEquipe, eq(t.atendimentoEquipe.atendimentoId, t.atendimentos.id)).innerJoin(t.profissionais, eq(t.profissionais.id, t.atendimentoEquipe.profissionalId))
    .where(and(emIds(t.atendimentoEscopos.escopoId, ids), ne(t.atendimentos.estado, 'cancelado'))).orderBy(desc(t.atendimentoEquipe.papel), t.profissionais.nome), (x) => x.escopoId);
  return { papel, tecnicos };
}
export async function saidaEscopos(tx: Db, q: Quem, linhas: LinhaEscopo[]): Promise<EscopoLista[]> {
  const { papel, tecnicos } = await complementos(tx, linhas.map((l) => l.e.id));
  const valor = tem(q, 'escopo_valor:ler');
  return linhas.map(({ e, calc: c, os, cliente, servico }) => ({
    id: e.id, codigo: e.codigo, ano: e.ano, os: { id: os.id, numero: numeroOs(os.numero) }, cliente, servico, grupo: e.grupo, tipo: os.tipo, mesReferencia: e.mesReferencia, exigeCampo: e.exigeCampo, importado: e.importado,
    status: c.status, statusEscopo: c.statusEscopo, statusSuporte: c.statusSuporte, atrasado: c.atrasado, material: e.material, osPapel: (papel.get(e.id) ?? []).map((p) => p.numero), tecnicos: [...new Set((tecnicos.get(e.id) ?? []).map((x) => x.nome))],
    dataEnvioEscopo: e.dataEnvioEscopo, dataPlanejada: c.dataPlanejada, inicio: c.inicio, termino: c.termino, dataLiberacao: e.dataLiberacao, envioCliente: c.envioCliente, envioControladoria: e.envioControladoria,
    diasPlanejados: e.diasPlanejados, diasTrabalhados: c.diasTrabalhados, previsto: c.previsto, executado: c.executado, liberado: c.liberado, ...(valor && { valorCentavos: e.valorCentavos }), versao: e.versao,
  }));
}
export function listarEscopos(tx: Db, q: Quem, f: Contexto<'escopos.csv'>['query'], corte: Corte) {
  const col = { codigo: E.codigo, cliente: t.clientes.razaoBusca, dataEnvioEscopo: E.dataEnvioEscopo, inicio: C.inicio, termino: C.termino, dataLiberacao: E.dataLiberacao }[f.ordenar]!;
  return paginarEscopos(tx, corte, filtroEscopos(f, true), ordem(col, f.direcao), (ls) => saidaEscopos(tx, q, ls));
}
export async function contarEscopos(tx: Db, f: Filtro): Promise<ContagemStatus> {
  const linhas = await tx.select({ status: C.status, n: sql<number>`count(*)::int`, atrasados: sql<number>`(count(*) filter (where ${C.atrasado}))::int` }).from(E).innerJoin(C, eq(C.escopoId, E.id))
    .innerJoin(t.ordensServico, eq(t.ordensServico.id, E.osId)).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId)).where(filtroEscopos(f, false)).groupBy(C.status);
  const porStatus = Object.fromEntries(STATUS.map((s) => [s, linhas.find((l) => l.status === s)?.n ?? 0])) as Record<Status, number>;
  const ativos = linhas.filter((l) => l.status !== 'cancelado');
  return { porStatus, atrasados: ativos.reduce((s, l) => s + l.atrasados, 0), total: ativos.reduce((s, l) => s + l.n, 0) };
}

/* ---------- Um escopo ---------- */
export const previstoDe = (e: Pick<LinhaEscopoBanco, 'previstoRelatorio' | 'previstoCertificado' | 'previstoLaudo' | 'previstoArt'>): Quantidades => ({ relatorio: e.previstoRelatorio, certificado: e.previstoCertificado, laudo: e.previstoLaudo, art: e.previstoArt });
export const colunasPrevisto = (q: Quantidades) => ({ previstoRelatorio: q.relatorio, previstoCertificado: q.certificado, previstoLaudo: q.laudo, previstoArt: q.art });
const modeloDe = (e: LinhaEscopoBanco): Omit<ModeloEscopo, 'previsto' | 'diasPlanejados'> => ({ atividades: e.atividades, materiais: e.materiais, ferramentas: e.ferramentas, epis: e.epis, instrumentos: e.instrumentos, profissionais: e.profissionais });

/** Somado dos atendimentos concluídos, por tipo. null = nada informado. */
export async function executadoPorTipo(tx: Db, escopoId: string): Promise<Quantidades> {
  const A = t.atendimentoEscopos;
  const soma = (c: typeof A.executadoRelatorio) => sql<number | null>`sum(${c})::int`;
  const [l] = await tx.select({ relatorio: soma(A.executadoRelatorio), certificado: soma(A.executadoCertificado as never), laudo: soma(A.executadoLaudo as never), art: soma(A.executadoArt as never) })
    .from(A).innerJoin(t.atendimentos, eq(t.atendimentos.id, A.atendimentoId)).where(and(eq(A.escopoId, escopoId), eq(t.atendimentos.estado, 'concluido')));
  return l!;
}
export async function lerLinhaEscopo(tx: Db, id: string): Promise<LinhaEscopo> {
  const [l] = await escoposPorIds(tx, [id]);
  if (!l) throw naoEncontrado();
  return l;
}
export async function lerEscopo(tx: Db, q: Quem, id: string): Promise<Escopo> {
  const l = await lerLinhaEscopo(tx, id);
  const { e, calc: c } = l;
  const [lista] = await saidaEscopos(tx, q, [l]);
  const [proposta] = l.os.propostaId ? await tx.select({ id: t.propostas.id, numero: t.propostas.numero }).from(t.propostas).where(eq(t.propostas.id, l.os.propostaId)) : [];
  const docs = await tx.select({ tipo: t.documentos.tipo, registrados: sql<number>`sum(${t.documentos.quantidade})::int`, liberados: sql<number>`coalesce(sum(${t.documentos.quantidade}) filter (where ${t.documentos.estado} in ('liberado', 'enviado')), 0)::int` }).from(t.documentos)
    .where(and(eq(t.documentos.escopoId, id), ne(t.documentos.estado, 'cancelado'))).groupBy(t.documentos.tipo);
  const liberado = (tipo: keyof Quantidades) => docs.find((d) => d.tipo === tipo)?.liberados ?? 0;
  const [autorCancelamento] = e.canceladoPor ? await tx.select({ nome: t.usuarios.nome }).from(t.usuarios).where(eq(t.usuarios.id, e.canceladoPor)) : [];
  const pendente = await tx.select({ id: t.atendimentos.id }).from(t.atendimentos).innerJoin(t.atendimentoEscopos, eq(t.atendimentoEscopos.atendimentoId, t.atendimentos.id)).where(and(eq(t.atendimentoEscopos.escopoId, id), assinaturaPendente)).limit(1);
  const registrados = docs.filter((d) => d.tipo !== 'art').reduce((s, d) => s + d.registrados, 0);
  const avisos: Aviso[] = [];
  const avisar = (quando: unknown, codigo: Aviso['codigo'], mensagem: string) => { if (quando) avisos.push({ codigo, mensagem }); };
  if (!e.canceladoEm) {
    avisar(c.atrasado, 'atrasado', 'A data planejada já passou e o atendimento não começou.');
    avisar(c.statusEscopo === 'pendencia_revisar_escopo', 'revisar_escopo', 'Foi executado mais que o previsto. Revise o escopo.');
    avisar(e.dataLiberacao && c.statusEscopo === 'pendencia', 'reagendar_apos_liberacao', 'O previsto ficou maior que o executado depois da liberação. O escopo voltou para Reagendar.');
    avisar(c.previsto == null, 'previsto_vazio', 'Informe a quantidade prevista de documentos. Sem ela não há liberação total.');
    avisar(e.exigeArt && !docs.some((d) => d.tipo === 'art'), 'sem_art', 'Este escopo pede ART e nenhuma foi registrada.');
    avisar(!c.termino && (e.material === 'aguardando_material' || e.material === 'aguardando_cliente'), 'material_pendente', 'O material ainda não chegou.');
    avisar(pendente.length, 'assinatura_pendente', 'Há atendimento concluído sem a assinatura do cliente.');
    avisar(c.executado != null && registrados < c.executado, 'documentos_menos_que_executado', 'Há menos documentos registrados que o executado.');
  }
  const { previsto: _p, executado: _e, liberado: _l, ...comum } = lista!;
  const equipamentos = naOrdem(await lerEquipamentos(tx, e.equipamentoIds), e.equipamentoIds);
  return {
    ...comum, ...modeloDe(e), previsto: previstoDe(e), executado: e.conclusaoAdministrativa ? { relatorio: 0, certificado: 0, laudo: 0, art: 0 } : await executadoPorTipo(tx, id), liberado: { relatorio: liberado('relatorio'), certificado: liberado('certificado'), laudo: liberado('laudo'), art: liberado('art') },
    previstoTotal: c.previsto, executadoTotal: c.executado, liberadoTotal: c.liberado, proposta: proposta ?? null, descricao: e.descricao, natureza: e.natureza, municipioExecucao: e.municipioExecucao, exigeArt: e.exigeArt, equipamentos,
    observacao: e.observacao, observacaoPlanejamento: e.observacaoPlanejamento, motivoAvulso: e.motivoAvulso, devolucaoSuporte: e.devolucaoSuporte, ...(tem(q, 'notas:ler') && { situacaoFaturamento: c.situacaoFaturamento }),
    cancelamento: e.canceladoEm ? { em: iso(e.canceladoEm), motivo: e.canceladoMotivo!, autor: autorCancelamento?.nome ?? 'Sistema' } : null, conclusaoAdministrativa: e.conclusaoAdministrativa, avisos,
  };
}
/** Concluído com a assinatura do cliente dispensada e sem a via assinada anexada depois (borda B4). */
export const assinaturaPendente = sql<boolean>`(${t.atendimentos.estado} = 'concluido' and ${t.atendimentos.dispensaTipo} is not null and not exists (select 1 from anexos vx where vx.atendimento_id = ${t.atendimentos.id} and vx.finalidade = 'via_assinada' and vx.removido_em is null and vx.criado_em >= ${t.atendimentos.dispensaEm}))`;

/** Trava a linha para escrita. */
export async function travarEscopo(tx: Db, q: Quem, id: string, versao?: number): Promise<LinhaEscopoBanco> {
  const [e] = await tx.select().from(E).where(eq(E.id, id)).for('update');
  if (!e) throw naoEncontrado();
  if (versao !== undefined) await exigirVersao(e.versao, versao, () => lerEscopo(tx, q, id));
  return e;
}
export const exigirAtivo = (e: LinhaEscopoBanco): void => { if (e.canceladoEm) throw transicaoInvalida('Este escopo está cancelado.'); };
export async function gravarEscopo(tx: Db, e: LinhaEscopoBanco, dados: Partial<typeof t.escopos.$inferInsert>): Promise<void> {
  await tx.update(E).set({ ...dados, versao: e.versao + 1 }).where(eq(E.id, e.id));
}

/* ---------- Histórico ---------- */
type Alteracao = HistoricoCampo['alteracoes'][number];
const texto = (v: unknown): string | null => {
  if (v == null || v === '') return null;
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' && x ? (x.texto ?? (x.funcao ? `${x.quantidade} × ${x.funcao}` : `${x.descricao} (${x.quantidadeMilesimos / 1000} ${x.unidade})`)) : String(x))).join('; ') || null;
  return String(v);
};
const FORMATO: Partial<Record<string, (v: never) => string | null>> = {
  valorCentavos: (v) => (v == null ? null : formatarReais(v)), material: (v) => ROTULO_MATERIAL[v], grupo: (v) => ROTULO_GRUPO_SERVICO[v], natureza: (v) => ROTULO_NATUREZA[v],
};
const ROTULO_CAMPO: Record<string, string> = {
  descricao: 'Descrição', observacao: 'Observação', municipioExecucao: 'Município de execução', natureza: 'Natureza', grupo: 'Grupo', exigeCampo: 'Exige campo', exigeArt: 'Exige ART', dataEnvioEscopo: 'Envio do escopo', diasPlanejados: 'Dias planejados',
  previstoRelatorio: 'Relatórios previstos', previstoCertificado: 'Certificados previstos', previstoLaudo: 'Laudos previstos', previstoArt: 'ART prevista', atividades: 'Atividades', materiais: 'Materiais', ferramentas: 'Ferramentas', epis: 'EPIs',
  instrumentos: 'Instrumentos', profissionais: 'Profissionais', equipamentos: 'Equipamentos', valorCentavos: 'Valor', material: 'Situação do material', osPapel: 'OS de papel', observacaoPlanejamento: 'Observação do Planejamento', dataLiberacao: 'Liberação técnica',
  conclusaoAdministrativa: 'Conclusão administrativa', envioControladoria: 'Envio à Controladoria', devolucaoSuporte: 'Devolução ao Suporte', cancelado: 'Cancelado', faturamentoEncerrado: 'Faturamento encerrado',
};
/** Campos de valor no histórico: só para quem lê valor. */
const CAMPOS_VALOR = ['valorCentavos'];
export function alteracoes(antes: Record<string, unknown>, depois: Record<string, unknown>): Alteracao[] {
  return Object.keys(depois).filter((k) => ROTULO_CAMPO[k] && canonico(antes[k] ?? null) !== canonico(depois[k] ?? null)).map((campo) => {
    const f = (FORMATO[campo] ?? texto) as (v: unknown) => string | null;
    return { campo, rotulo: ROTULO_CAMPO[campo]!, antes: f(antes[campo]), depois: f(depois[campo]) };
  });
}
export async function historiar(tx: Db, q: Quem, escopoId: string, lista: Alteracao[], motivo: string | null = null): Promise<void> {
  if (lista.length) await tx.insert(t.escopoHistorico).values({ escopoId, autorId: q.usuario.id, motivo, alteracoes: lista });
}
export async function historicoEscopo(tx: Db, q: Quem, id: string): Promise<HistoricoCampo[]> {
  if (!(await tx.select({ id: E.id }).from(E).where(eq(E.id, id))).length) throw naoEncontrado();
  const linhas = await tx.select({ h: t.escopoHistorico, autor: t.usuarios.nome }).from(t.escopoHistorico).leftJoin(t.usuarios, eq(t.usuarios.id, t.escopoHistorico.autorId)).where(eq(t.escopoHistorico.escopoId, id)).orderBy(desc(t.escopoHistorico.em), t.escopoHistorico.id);
  const valor = tem(q, 'escopo_valor:ler');
  // O motivo de encerrar ou reabrir o faturamento fala do saldo.
  return linhas.map(({ h, autor }) => ({ em: iso(h.em), autor: autor ?? 'Importação', motivo: !valor && h.alteracoes.some((a) => a.campo === 'faturamentoEncerrado') ? null : h.motivo, alteracoes: valor ? h.alteracoes : h.alteracoes.filter((a) => !CAMPOS_VALOR.includes(a.campo)) })).filter((h) => h.alteracoes.length);
}

/* ---------- Criação e cancelamento ---------- */
/** Colunas copiadas do modelo do serviço. Alterar o modelo depois não muda o escopo. */
/** Colunas do escopo novo: dados do serviço e conteúdo já calculado pela quantidade cotada (sem item, 1). */
export const copiarModelo = (s: typeof t.servicos.$inferSelect, item: ItemComEscopo = { quantidadeMilesimos: 1000 }) => {
  const { previsto, ...x } = escopoDoItem(s.modelo, item);
  return { servicoId: s.id, grupo: s.grupo, natureza: s.natureza, exigeCampo: s.exigeCampo, exigeArt: s.exigeArt, ...x, ...colunasPrevisto(previsto) };
};
/** Próxima letra livre da OS. Trave a OS antes. */
export async function proximoCodigo(tx: Db, os: { id: string; codigoBase: string }, ano: number): Promise<{ indice: number; codigo: string }> {
  const [m] = await tx.select({ n: sql<number>`coalesce(max(${E.indice}), -1)::int` }).from(E).where(eq(E.osId, os.id));
  for (let indice = m!.n + 1; ; indice++) {
    const codigo = codigoEscopo(os.codigoBase, indice);
    if (!(await tx.select({ id: E.id }).from(E).where(and(eq(E.codigo, codigo), eq(E.ano, ano)))).length) return { indice, codigo };
  }
}
/** O que impede cancelar cada escopo (borda B3). */
export async function impedimentosCancelar(tx: Db, ids: string[]): Promise<string[]> {
  const m: string[] = [];
  if ((await tx.select({ id: t.atendimentos.id }).from(t.atendimentos).innerJoin(t.atendimentoEscopos, eq(t.atendimentoEscopos.atendimentoId, t.atendimentos.id)).where(and(emIds(t.atendimentoEscopos.escopoId, ids), inArray(t.atendimentos.estado, ['em_andamento', 'pausado']))).limit(1)).length) m.push('Há atendimento em andamento.');
  if ((await tx.select({ id: t.documentos.id }).from(t.documentos).where(and(emIds(t.documentos.escopoId, ids), eq(t.documentos.estado, 'enviado'))).limit(1)).length) m.push('Há documento já enviado ao cliente.');
  if ((await tx.select({ id: t.notas.id }).from(t.notas).innerJoin(t.notaEscopos, eq(t.notaEscopos.notaId, t.notas.id)).where(and(emIds(t.notaEscopos.escopoId, ids), eq(t.notas.status, 'valida'))).limit(1)).length) m.push('Há nota válida.');
  return m;
}
/** Cancela os escopos, os atendimentos futuros só deles e os documentos abertos. Num atendimento dividido, só tira o escopo. */
export async function cancelarEscopos(tx: Db, q: Quem, ids: string[], motivo: string): Promise<void> {
  if (!ids.length) return;
  const travados = await tx.select().from(E).where(and(emIds(E.id, ids), isNull(E.canceladoEm))).orderBy(E.id).for('update');
  const alvo = travados.map((e) => e.id);
  if (!alvo.length) return;
  // Depois desta trava nenhum técnico consegue iniciar o que está sendo cancelado.
  await tx.select({ id: t.atendimentos.id }).from(t.atendimentos).where(inArray(t.atendimentos.id, tx.select({ id: t.atendimentoEscopos.atendimentoId }).from(t.atendimentoEscopos).where(emIds(t.atendimentoEscopos.escopoId, alvo)))).orderBy(t.atendimentos.id).for('update');
  const impedido = await impedimentosCancelar(tx, alvo);
  if (impedido.length) throw regra(`Não é possível cancelar. ${impedido.join(' ')}`);
  await tx.update(E).set({ canceladoEm: new Date(), canceladoMotivo: motivo, canceladoPor: q.usuario.id, versao: sql`${E.versao} + 1` }).where(emIds(E.id, alvo));
  await tx.insert(t.escopoHistorico).values(alvo.map((escopoId) => ({ escopoId, autorId: q.usuario.id, motivo, alteracoes: alteracoes({ cancelado: false }, { cancelado: true }) })));

  const abertos = await tx.selectDistinct({ id: t.atendimentos.id, estado: t.atendimentos.estado, sobra: sql<boolean>`exists (select 1 from atendimento_escopos o join escopos oe on oe.id = o.escopo_id where o.atendimento_id = ${t.atendimentos.id} and oe.cancelado_em is null)` }).from(t.atendimentos)
    .innerJoin(t.atendimentoEscopos, eq(t.atendimentoEscopos.atendimentoId, t.atendimentos.id)).where(and(emIds(t.atendimentoEscopos.escopoId, alvo), inArray(t.atendimentos.estado, ['agendado', 'encaminhado'])));
  const sos = abertos.filter((a) => !a.sobra).map((a) => a.id);
  const divididos = abertos.filter((a) => a.sobra).map((a) => a.id);
  if (sos.length) await tx.update(t.atendimentos).set({ estado: 'cancelado', motivo: `Escopo cancelado: ${motivo}`, versao: sql`${t.atendimentos.versao} + 1` }).where(emIds(t.atendimentos.id, sos));
  if (divididos.length) {
    await tx.delete(t.atendimentoChecklist).where(and(emIds(t.atendimentoChecklist.atendimentoId, divididos), emIds(t.atendimentoChecklist.escopoId, alvo)));
    await tx.delete(t.atendimentoEscopos).where(and(emIds(t.atendimentoEscopos.atendimentoId, divididos), emIds(t.atendimentoEscopos.escopoId, alvo)));
    await tx.update(t.atendimentos).set({ versao: sql`${t.atendimentos.versao} + 1` }).where(emIds(t.atendimentos.id, divididos));
  }
  for (const a of abertos.filter((x) => x.estado === 'encaminhado')) {
    const equipe = await tx.select({ id: t.atendimentoEquipe.profissionalId }).from(t.atendimentoEquipe).where(eq(t.atendimentoEquipe.atendimentoId, a.id));
    await notificar(tx, q, { profissionais: equipe.map((x) => x.id) }, a.sobra ? { tipo: 'atendimento_alterado', titulo: 'Um escopo saiu do atendimento', link: `/campo/${a.id}` } : { tipo: 'atendimento_alterado', titulo: 'Atendimento cancelado' });
  }
  const docs = await tx.update(t.documentos).set({ estado: 'cancelado', motivoCancelamento: `Escopo cancelado: ${motivo}`, versao: sql`${t.documentos.versao} + 1` }).where(and(emIds(t.documentos.escopoId, alvo), ne(t.documentos.estado, 'cancelado'))).returning({ id: t.documentos.id });
  if (docs.length) await tx.update(t.documentoPendencias).set({ resolvidaEm: new Date(), resolvidaPor: q.usuario.id }).where(and(emIds(t.documentoPendencias.documentoId, docs.map((d) => d.id)), isNull(t.documentoPendencias.resolvidaEm)));
}
/** Checklist dos atendimentos ainda não iniciados acompanha as atividades do escopo; item de texto igual mantém o id. */
export async function sincronizarChecklists(tx: Db, e: Pick<LinhaEscopoBanco, 'id' | 'atividades'>): Promise<void> {
  const ats = await tx.select({ id: t.atendimentos.id }).from(t.atendimentos).innerJoin(t.atendimentoEscopos, eq(t.atendimentoEscopos.atendimentoId, t.atendimentos.id)).where(and(eq(t.atendimentoEscopos.escopoId, e.id), inArray(t.atendimentos.estado, ['agendado', 'encaminhado'])));
  if (!ats.length) return;
  for (const a of ats) await checklistDoEscopo(tx, a.id, e);
  await tx.update(t.atendimentos).set({ versao: sql`${t.atendimentos.versao} + 1` }).where(emIds(t.atendimentos.id, ats.map((a) => a.id)));
}
export async function checklistDoEscopo(tx: Db, atendimentoId: string, e: Pick<LinhaEscopoBanco, 'id' | 'atividades'>): Promise<void> {
  const L = t.atendimentoChecklist;
  const atuais = await tx.select().from(L).where(and(eq(L.atendimentoId, atendimentoId), eq(L.escopoId, e.id))).orderBy(asc(L.ordem));
  const livres = [...atuais];
  const novos: (typeof L.$inferInsert)[] = [];
  for (const [ordemItem, a] of e.atividades.entries()) {
    const i = livres.findIndex((x) => x.texto === a.texto);
    if (i < 0) { novos.push({ atendimentoId, escopoId: e.id, ordem: ordemItem, texto: a.texto, obrigatoria: a.obrigatoria }); continue; }
    const [x] = livres.splice(i, 1);
    if (x!.ordem !== ordemItem || x!.obrigatoria !== a.obrigatoria) await tx.update(L).set({ ordem: ordemItem, obrigatoria: a.obrigatoria }).where(eq(L.id, x!.id));
  }
  if (livres.length) await tx.delete(L).where(emIds(L.id, livres.map((x) => x.id)));
  if (novos.length) await tx.insert(L).values(novos);
}
export const semDocumentoPrevisto = (q: Quantidades): boolean => somaDocumentos(q) === 0;
export const naoFutura = (d: Data, caminho = 'data'): void => { if (d > hojeSP()) throw regra('A data não pode ser futura.', caminho); };
