import { type Apontamento, type Aviso, type DespesaCampo, formatarData } from '@rrvm/shared';
import { and, asc, eq, isNull, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import type { Contexto } from '../http/registrar.ts';
import { agrupar, canonico, emIds, exigirVersao, iso, mudancas, regra } from './comum.ts';

const AP = t.apontamentos;
export const saidaDespesa = (d: typeof t.despesas.$inferSelect): DespesaCampo => ({
  id: d.id, data: d.data, categoria: d.categoria, valorDespesaCentavos: d.valorCentavos, descricao: d.descricao, fornecedor: d.fornecedor, fornecedorCnpj: d.fornecedorCnpj, documentoNumero: d.documentoNumero, formaPagamento: d.formaPagamento, comprovanteId: d.comprovanteId,
  justificativaSemComprovante: d.justificativaSemComprovante, situacao: d.situacao, motivoRecusa: d.motivoRecusa,
});
/** Apontamentos de um atendimento: quem tem conjunto gravado e toda a equipe (versão 0). */
export async function lerApontamentos(tx: Db, atendimentoId: string, soProfissional?: string | null): Promise<Apontamento[]> {
  const conjuntos = await tx.select({ a: AP, nome: t.profissionais.nome }).from(AP).innerJoin(t.profissionais, eq(t.profissionais.id, AP.profissionalId)).where(eq(AP.atendimentoId, atendimentoId));
  const equipe = await tx.select({ id: t.profissionais.id, nome: t.profissionais.nome, papel: t.atendimentoEquipe.papel }).from(t.atendimentoEquipe).innerJoin(t.profissionais, eq(t.profissionais.id, t.atendimentoEquipe.profissionalId)).where(eq(t.atendimentoEquipe.atendimentoId, atendimentoId))
    .orderBy(sql`${t.atendimentoEquipe.papel} desc`, t.profissionais.nome);
  const ids = conjuntos.map((c) => c.a.id);
  const horas = agrupar(ids.length ? await tx.select().from(t.apontamentoHoras).where(emIds(t.apontamentoHoras.apontamentoId, ids)).orderBy(asc(t.apontamentoHoras.inicio)) : [], (x) => x.apontamentoId);
  const kms = agrupar(ids.length ? await tx.select().from(t.deslocamentos).where(emIds(t.deslocamentos.apontamentoId, ids)).orderBy(asc(t.deslocamentos.data), asc(t.deslocamentos.kmInicialMetros)) : [], (x) => x.apontamentoId);
  const gastos = agrupar(ids.length ? await tx.select().from(t.despesas).where(emIds(t.despesas.apontamentoId, ids)).orderBy(asc(t.despesas.data), t.despesas.id) : [], (x) => x.apontamentoId);
  // Mesma pessoa com horas sobrepostas, neste ou em outro atendimento.
  const sobrepostos = new Set(ids.length ? (await tx.selectDistinct({ id: AP.id }).from(AP).innerJoin(t.apontamentoHoras, eq(t.apontamentoHoras.apontamentoId, AP.id)).where(and(emIds(AP.id, ids), sql`exists (select 1 from apontamento_horas h2 join apontamentos p2 on p2.id = h2.apontamento_id
    where p2.profissional_id = ${AP.profissionalId} and h2.id <> ${t.apontamentoHoras.id} and h2.inicio < ${t.apontamentoHoras.fim} and h2.fim > ${t.apontamentoHoras.inicio})`))).map((x) => x.id) : []);
  const pessoas = [...equipe, ...conjuntos.filter((c) => !equipe.some((e) => e.id === c.a.profissionalId)).map((c) => ({ id: c.a.profissionalId, nome: c.nome }))];
  return pessoas.filter((p) => soProfissional === undefined || p.id === soProfissional).map((p): Apontamento => {
    const c = conjuntos.find((x) => x.a.profissionalId === p.id)?.a;
    const h = (c && horas.get(c.id)) ?? [];
    const k = (c && kms.get(c.id)) ?? [];
    const g = (c && gastos.get(c.id)) ?? [];
    const avisos: Aviso[] = [];
    if (c && sobrepostos.has(c.id)) avisos.push({ codigo: 'horas_sobrepostas', mensagem: `${p.nome} tem horas sobrepostas.` });
    if (k.length && g.some((x) => x.categoria === 'combustivel')) avisos.push({ codigo: 'km_e_combustivel', mensagem: 'Há km e combustível: o mesmo gasto pode contar duas vezes.' });
    if (g.some((x) => !x.comprovanteId)) avisos.push({ codigo: 'despesa_sem_comprovante', mensagem: 'Há despesa sem comprovante.' });
    return {
      profissional: { id: p.id, nome: p.nome }, horas: h.map((x) => ({ id: x.id, inicio: iso(x.inicio), fim: iso(x.fim) })),
      deslocamentos: k.map((x) => ({ id: x.id, data: x.data, veiculoId: x.veiculoId, kmInicialMetros: x.kmInicialMetros, kmFinalMetros: x.kmFinalMetros, observacao: x.observacao })), despesas: g.map(saidaDespesa), avisos, versao: c?.versao ?? 0,
    };
  });
}

/** Tarifa vigente na data; a do profissional vence a padrão. null se não houver. */
const tarifaVigente = (tipo: 'hora' | 'km', data: SQL): SQL => sql`(select c.valor_centavos from tarifas_custo c where c.tipo = ${tipo} and c.vigencia_inicio <= ${data} and (c.profissional_id is null${tipo === 'hora' ? sql` or c.profissional_id = p.profissional_id` : sql``}) order by c.profissional_id nulls last, c.vigencia_inicio desc limit 1)`;
/** Copia a tarifa para o que ainda não tem. Quem já tem não muda (RF-503.c). */
export async function preencherTarifas(tx: Db, apontamentoId?: string): Promise<void> {
  const so = apontamentoId ? sql` and p.id = ${apontamentoId}` : sql``;
  await tx.execute(sql`update apontamento_horas h set tarifa_centavos = ${tarifaVigente('hora', sql`(h.inicio at time zone 'America/Sao_Paulo')::date`)} from apontamentos p where p.id = h.apontamento_id and h.tarifa_centavos is null${so}`);
  await tx.execute(sql`update deslocamentos d set tarifa_centavos = ${tarifaVigente('km', sql`d.data`)} from apontamentos p where p.id = d.apontamento_id and d.tarifa_centavos is null${so}`);
}

type Conjunto = Pick<Contexto<'atendimentos.corrigirApontamento'>['corpo'], 'profissionalId' | 'versao' | 'horas' | 'deslocamentos' | 'despesas'>;
/** Troca o conjunto de um profissional. Devolve antes e depois para a auditoria. */
export async function salvarApontamento(tx: Db, atendimentoId: string, c: Conjunto): Promise<{ saida: Apontamento; mudou: ReturnType<typeof mudancas> }> {
  const { profissionalId } = c;
  const [membro] = await tx.select({ id: t.atendimentoEquipe.profissionalId }).from(t.atendimentoEquipe).where(and(eq(t.atendimentoEquipe.atendimentoId, atendimentoId), eq(t.atendimentoEquipe.profissionalId, profissionalId)));
  let [conjunto] = await tx.select().from(AP).where(and(eq(AP.atendimentoId, atendimentoId), eq(AP.profissionalId, profissionalId))).for('update');
  if (!membro && !conjunto) throw regra('Este profissional não está na equipe do atendimento.', 'profissionalId');
  const ler = async () => (await lerApontamentos(tx, atendimentoId, profissionalId))[0]!;
  const antes = await ler();
  await exigirVersao(conjunto?.versao ?? 0, c.versao, async () => antes);
  if (conjunto) await tx.update(AP).set({ versao: conjunto.versao + 1 }).where(eq(AP.id, conjunto.id));
  else [conjunto] = await tx.insert(AP).values({ atendimentoId, profissionalId }).returning();
  const apontamentoId = conjunto!.id;

  for (const [nome, lista] of [['horas', c.horas], ['deslocamentos', c.deslocamentos], ['despesas', c.despesas]] as const) if (new Set(lista.map((x) => x.id)).size !== lista.length) throw regra('Há itens repetidos.', nome);
  const deOutro = () => regra('Um dos itens pertence a outro apontamento.');

  const horas = await tx.select().from(t.apontamentoHoras).where(eq(t.apontamentoHoras.apontamentoId, apontamentoId));
  await tx.delete(t.apontamentoHoras).where(eq(t.apontamentoHoras.apontamentoId, apontamentoId));
  if (c.horas.length) {
    if ((await tx.select({ id: t.apontamentoHoras.id }).from(t.apontamentoHoras).where(emIds(t.apontamentoHoras.id, c.horas.map((h) => h.id))).limit(1)).length) throw deOutro();
    await tx.insert(t.apontamentoHoras).values(c.horas.map((h) => {
      const velho = horas.find((x) => x.id === h.id);
      return { id: h.id, apontamentoId, inicio: new Date(h.inicio), fim: new Date(h.fim), tarifaCentavos: velho && velho.inicio.getTime() === Date.parse(h.inicio) ? velho.tarifaCentavos : null };
    }));
  }
  const kms = await tx.select().from(t.deslocamentos).where(eq(t.deslocamentos.apontamentoId, apontamentoId));
  await tx.delete(t.deslocamentos).where(eq(t.deslocamentos.apontamentoId, apontamentoId));
  if (c.deslocamentos.length) {
    if ((await tx.select({ id: t.deslocamentos.id }).from(t.deslocamentos).where(emIds(t.deslocamentos.id, c.deslocamentos.map((d) => d.id))).limit(1)).length) throw deOutro();
    const veiculos = c.deslocamentos.flatMap((d) => d.veiculoId ?? []);
    if (veiculos.length && (await tx.select({ id: t.veiculos.id }).from(t.veiculos).where(emIds(t.veiculos.id, veiculos))).length !== new Set(veiculos).size) throw regra('Veículo não encontrado.', 'deslocamentos');
    await tx.insert(t.deslocamentos).values(c.deslocamentos.map((d) => {
      const velho = kms.find((x) => x.id === d.id);
      return { ...d, apontamentoId, tarifaCentavos: velho?.data === d.data ? velho.tarifaCentavos : null };
    }));
  }
  const gastos = await tx.select().from(t.despesas).where(eq(t.despesas.apontamentoId, apontamentoId));
  await tx.delete(t.despesas).where(eq(t.despesas.apontamentoId, apontamentoId));
  if (c.despesas.length) {
    if ((await tx.select({ id: t.despesas.id }).from(t.despesas).where(emIds(t.despesas.id, c.despesas.map((d) => d.id))).limit(1)).length) throw deOutro();
    const comprovantes = [...new Set(c.despesas.flatMap((d) => d.comprovanteId ?? []))];
    if (comprovantes.length && (await tx.select({ id: t.anexos.id }).from(t.anexos).where(and(emIds(t.anexos.id, comprovantes), eq(t.anexos.atendimentoId, atendimentoId), eq(t.anexos.finalidade, 'comprovante'), isNull(t.anexos.removidoEm)))).length !== comprovantes.length) throw regra('Comprovante não encontrado neste atendimento. Envie a foto antes.', 'despesas');
    await tx.insert(t.despesas).values(c.despesas.map(({ valorDespesaCentavos, ...d }) => {
      const velha = gastos.find((x) => x.id === d.id);
      const decisao = velha && velha.valorCentavos === valorDespesaCentavos ? { situacao: velha.situacao, motivoRecusa: velha.motivoRecusa, decididaPor: velha.decididaPor, decididaEm: velha.decididaEm } : {};
      return { ...d, valorCentavos: valorDespesaCentavos, apontamentoId, ...decisao };
    }));
  }
  await preencherTarifas(tx, apontamentoId);
  const saida = await ler();
  const so = (a: Apontamento) => ({ horas: a.horas, deslocamentos: a.deslocamentos, despesas: a.despesas });
  return { saida, mudou: canonico(so(antes)) === canonico(so(saida)) ? null : mudancas(so(antes), so(saida)) };
}
export const resumoDespesa = (d: { data: string }): string => `despesa de ${formatarData(d.data)}`;
