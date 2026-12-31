import { type EquipamentoCampo, equipamentosDoRegistro, type EquipamentoRef, type HistoricoEquipamento, numeroOs, type VisitaEquipamento } from '@rrvm/shared';
import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import { agrupar, emIds, type Quem, regra, tem } from './comum.ts';
import { C, E } from './escopos.ts';
import { saidaEquipamento } from '../rotas/cadastros.ts';

type Linha = typeof t.equipamentos.$inferSelect;
const Q = t.equipamentos;
const ref = (e: Linha): EquipamentoRef => ({ id: e.id, nome: e.nome, serie: e.serie, marca: e.marca, modelo: e.modelo, patrimonio: e.patrimonio, acessorios: e.acessorios });
/** Na ordem dos ids. Equipamento não é excluído, só inativado. */
export async function lerEquipamentos(tx: Db, ids: readonly string[]): Promise<Map<string, EquipamentoRef>> {
  return new Map((ids.length ? await tx.select().from(Q).where(emIds(Q.id, ids)) : []).map((e) => [e.id, ref(e)]));
}
export const naOrdem = (m: Map<string, EquipamentoRef>, ids: readonly string[]): EquipamentoRef[] => ids.flatMap((id) => m.get(id) ?? []);

/** Sem repetição e todos do cliente. Inativo só passa se já estava escolhido. */
export async function conferirEquipamentos(tx: Db, clienteId: string, ids: readonly string[], jaEscolhidos: readonly string[], caminho: string): Promise<string[]> {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return [];
  const achados = await tx.select({ id: Q.id, nome: Q.nome, ativo: Q.ativo }).from(Q).where(and(emIds(Q.id, unicos), eq(Q.clienteId, clienteId)));
  if (achados.length !== unicos.length) throw regra('Este equipamento não é do cliente.', caminho);
  const inativo = achados.find((e) => !e.ativo && !jaEscolhidos.includes(e.id));
  if (inativo) throw regra(`O equipamento ${inativo.nome} está inativo.`, caminho);
  return unicos;
}

/** Por escopo da visita: o que ainda falta atender. Visita encerrada não tem mais previsão, só o que foi registrado. */
export async function previstosDaVisita(tx: Db, a: { id: string; estado: string }): Promise<Map<string, EquipamentoRef[]>> {
  if (!['agendado', 'encaminhado', 'em_andamento', 'pausado'].includes(a.estado)) return new Map();
  const escopos = (await tx.select({ id: E.id, ids: E.equipamentoIds }).from(t.atendimentoEscopos).innerJoin(E, eq(E.id, t.atendimentoEscopos.escopoId)).where(eq(t.atendimentoEscopos.atendimentoId, a.id)).orderBy(E.codigo, E.id)).filter((e) => e.ids.length);
  if (!escopos.length) return new Map();
  const outras = await tx.select({ escopoId: t.atendimentoEscopos.escopoId, registro: t.registrosCampo.registro }).from(t.atendimentoEscopos).innerJoin(t.atendimentos, eq(t.atendimentos.id, t.atendimentoEscopos.atendimentoId)).innerJoin(t.registrosCampo, eq(t.registrosCampo.atendimentoId, t.atendimentos.id))
    .where(and(emIds(t.atendimentoEscopos.escopoId, escopos.map((e) => e.id)), ne(t.atendimentos.id, a.id), eq(t.atendimentos.estado, 'concluido')));
  const refs = await lerEquipamentos(tx, escopos.flatMap((e) => e.ids));
  return new Map(escopos.map((e) => {
    const feitos = new Set(outras.filter((o) => o.escopoId === e.id).flatMap((o) => equipamentosDoRegistro(o.registro).filter((x) => x.atendido).map((x) => x.equipamentoId)));
    return [e.id, naOrdem(refs, e.ids.filter((id) => !feitos.has(id)))];
  }));
}
/** O mesmo equipamento em dois escopos da visita aparece uma vez. */
export const semRepetir = (m: Map<string, EquipamentoRef[]>): EquipamentoRef[] => [...new Map([...m.values()].flat().map((e) => [e.id, e])).values()];

const serie = (s: string | null | undefined) => s?.trim().toLowerCase() || null;
/** Liga a linha digitada ao cadastro: pela origem do cadastro ou pelo número de série, se só um equipamento do cliente o tem. */
export async function cadastroDasLinhas(tx: Db, clienteId: string, linhas: EquipamentoCampo[]): Promise<Map<string, string>> {
  const m = new Map(linhas.flatMap((l) => (l.equipamentoId ? [[l.id, l.equipamentoId] as const] : [])));
  const soltas = linhas.filter((l) => !l.equipamentoId);
  if (!soltas.length) return m;
  const doCliente = await tx.select({ id: Q.id, serie: Q.serie, origem: Q.origemRegistroId }).from(Q).where(eq(Q.clienteId, clienteId));
  for (const l of soltas) {
    const iguais = doCliente.filter((e) => serie(l.serie) && serie(e.serie) === serie(l.serie));
    const achado = doCliente.find((e) => e.origem === l.id) ?? (iguais.length === 1 ? iguais[0] : undefined);
    if (achado) m.set(l.id, achado.id);
  }
  return m;
}

export async function historicoEquipamento(tx: Db, q: Quem, id: string): Promise<HistoricoEquipamento> {
  const [l] = await tx.select({ e: Q, cliente: { id: t.clientes.id, nome: t.clientes.razaoSocial } }).from(Q).innerJoin(t.clientes, eq(t.clientes.id, Q.clienteId)).where(eq(Q.id, id));
  if (!l) throw naoEncontrado();
  const R = t.registrosCampo.registro, A = t.atendimentos;
  // Filtro largo no banco; quem decide é a mesma regra da tela da visita.
  const citado = sql`(${R} @> ${JSON.stringify({ equipamentos: [{ equipamentoId: id }] })}::jsonb or ${R} @> ${JSON.stringify({ equipamento: { equipamentoId: id } })}::jsonb
    or exists (select 1 from jsonb_array_elements(coalesce(${R} -> 'equipamentos', '[]'::jsonb) || jsonb_build_array(${R} -> 'equipamento')) x
      where x ->> 'equipamentoId' is null and (x ->> 'id' = ${l.e.origemRegistroId ?? ''} or lower(trim(x ->> 'serie')) = ${serie(l.e.serie) ?? ''} and trim(x ->> 'serie') <> '')))`;
  const linhas = await tx.select({ a: A, os: { id: t.ordensServico.id, numero: t.ordensServico.numero }, registro: R, responsavel: t.profissionais.nome, fotos: sql<number>`(select count(*)::int from anexos f where f.atendimento_id = ${A.id} and f.removido_em is null and f.finalidade in ('foto', 'checklist', 'avaria'))` })
    .from(t.registrosCampo).innerJoin(A, eq(A.id, t.registrosCampo.atendimentoId)).innerJoin(t.ordensServico, eq(t.ordensServico.id, A.osId))
    .innerJoin(t.atendimentoEquipe, and(eq(t.atendimentoEquipe.atendimentoId, A.id), eq(t.atendimentoEquipe.papel, 'responsavel'))).innerJoin(t.profissionais, eq(t.profissionais.id, t.atendimentoEquipe.profissionalId))
    .where(and(eq(t.ordensServico.clienteId, l.e.clienteId), inArray(A.estado, ['em_andamento', 'pausado', 'concluido']), citado)).orderBy(desc(A.dataInicio), desc(A.criadoEm), A.id).limit(500);
  const ids = linhas.map((x) => x.a.id);
  const servicos = agrupar(ids.length ? await tx.select({ id: t.atendimentoEscopos.atendimentoId, escopoId: E.id, codigo: E.codigo, nome: t.servicos.nome }).from(t.atendimentoEscopos).innerJoin(E, eq(E.id, t.atendimentoEscopos.escopoId)).innerJoin(t.servicos, eq(t.servicos.id, E.servicoId)).where(emIds(t.atendimentoEscopos.atendimentoId, ids)).orderBy(E.codigo) : [], (x) => x.id);
  const veDocumentos = tem(q, 'documentos:ler');
  const D = t.documentos;
  const documentos = agrupar(veDocumentos && ids.length ? await tx.select({ id: D.atendimentoId, tipo: D.tipo, quantidade: sql<number>`sum(${D.quantidade})::int` }).from(D).where(and(emIds(D.atendimentoId, ids), ne(D.estado, 'cancelado'))).groupBy(D.atendimentoId, D.tipo).orderBy(D.tipo) : [], (x) => x.id!);
  const visitas: VisitaEquipamento[] = [];
  for (const x of linhas) {
    const lista = equipamentosDoRegistro(x.registro);
    let linha = lista.find((y) => y.equipamentoId === id);
    if (!linha) { const cadastro = await cadastroDasLinhas(tx, l.e.clienteId, lista); linha = lista.find((y) => cadastro.get(y.id) === id); }
    if (!linha) continue;
    visitas.push({
      atendimentoId: x.a.id, os: { id: x.os.id, numero: numeroOs(x.os.numero) }, data: x.a.dataInicio, estado: x.a.estado, responsavel: x.responsavel, servicos: (servicos.get(x.a.id) ?? []).map(({ codigo, nome }) => ({ codigo, nome })),
      atendido: linha.atendido, observacao: linha.observacao, descricao: x.registro.descricao, vinculo: linha.equipamentoId || linha.id === l.e.origemRegistroId ? 'cadastro' : 'serie', fotos: x.fotos,
      ...(veDocumentos && { documentos: (documentos.get(x.a.id) ?? []).map(({ tipo, quantidade }) => ({ tipo, quantidade })) }),
    });
  }
  const atendidos = new Set(visitas.filter((v) => v.estado === 'concluido' && v.atendido).flatMap((v) => (servicos.get(v.atendimentoId) ?? []).map((s) => s.escopoId)));
  const abertos = await tx.select({ id: E.id, codigo: E.codigo, servico: t.servicos.nome, status: C.status, dataPlanejada: C.dataPlanejada }).from(E).innerJoin(C, eq(C.escopoId, E.id)).innerJoin(t.servicos, eq(t.servicos.id, E.servicoId))
    .where(and(sql`${E.equipamentoIds} @> array[${id}]::uuid[]`, isNull(E.canceladoEm), isNull(E.dataLiberacao))).orderBy(E.codigo, E.id);
  return { equipamento: saidaEquipamento(l.e), cliente: l.cliente, visitas, abertos: abertos.filter((x) => !atendidos.has(x.id)) };
}
