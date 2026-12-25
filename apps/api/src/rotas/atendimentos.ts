import { type AcaoAtendimento, type EstadoAtendimento, formatarData, MAQUINA_ATENDIMENTO, type PedidoConfirmacao, type Reserva, ROTULO_ESTADO_ATENDIMENTO, transitar } from '@rrvm/shared';
import { and, eq, inArray, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { Contexto, Manipuladores } from '../http/registrar.ts';
import { lerApontamentos, salvarApontamento } from '../nucleo/apontamentos.ts';
import { comArquivo, consultaAnexos, inserirAnexo, saidaAnexo } from '../nucleo/arquivos.ts';
import { A, conflitosDe, consultaAtendimentos, lerAtendimento, lerRetratoCompleto, periodoSobrepoe, saidaAtendimentos } from '../nucleo/atendimentos.ts';
import { auditar, contem, emIds, exigirConfirmacoes, exigirVersao, mudancas, notificar, ordem, paginar, type Quem, regra, transacao, transicaoInvalida } from '../nucleo/comum.ts';
import { checklistDoEscopo, numeroOsDaBusca } from '../nucleo/escopos.ts';

const daEquipe = (id: string) => sql`exists (select 1 from atendimento_equipe q where q.atendimento_id = ${A.id} and q.profissional_id = ${id})`;
export function mover(estado: EstadoAtendimento, acao: AcaoAtendimento): EstadoAtendimento {
  const para = transitar(MAQUINA_ATENDIMENTO, estado, acao);
  if (!para) throw transicaoInvalida(`O atendimento está ${ROTULO_ESTADO_ATENDIMENTO[estado].toLowerCase()}; esta ação não é possível.`);
  return para;
}
async function travar(tx: Db, q: Quem, id: string, versao: number) {
  const [a] = await tx.select().from(A).where(eq(A.id, id)).for('update');
  if (!a) throw naoEncontrado();
  await exigirVersao(a.versao, versao, () => lerAtendimento(tx, q, id));
  return a;
}
type Dados = Pick<Contexto<'atendimentos.criar'>['corpo'], 'escopoIds' | 'responsavelId' | 'auxiliarIds' | 'veiculoId' | 'dataInicio' | 'dataFim' | 'horaInicio' | 'horaFim'>;
/** `jaEram`: quem já estava pode continuar mesmo inativo. */
async function conferirRecursos(tx: Db, d: Dados, jaEram: Set<string> = new Set()): Promise<void> {
  const pessoas = [d.responsavelId, ...d.auxiliarIds];
  const achadas = await tx.select({ id: t.profissionais.id, nome: t.profissionais.nome, ativo: t.profissionais.ativo }).from(t.profissionais).where(emIds(t.profissionais.id, pessoas));
  if (achadas.length !== pessoas.length) throw regra('Profissional não encontrado.', achadas.some((p) => p.id === d.responsavelId) ? 'auxiliarIds' : 'responsavelId');
  const inativa = achadas.find((p) => !p.ativo && !jaEram.has(p.id));
  if (inativa) throw regra(`${inativa.nome} está inativo.`, inativa.id === d.responsavelId ? 'responsavelId' : 'auxiliarIds');
  if (d.veiculoId) {
    const [v] = await tx.select({ ativo: t.veiculos.ativo }).from(t.veiculos).where(eq(t.veiculos.id, d.veiculoId));
    if (!v) throw regra('Veículo não encontrado.', 'veiculoId');
    if (!v.ativo && !jaEram.has(d.veiculoId)) throw regra('Este veículo está inativo.', 'veiculoId');
  }
}
async function conferirEscopos(tx: Db, osId: string, ids: string[]) {
  const escopos = await tx.select().from(t.escopos).where(emIds(t.escopos.id, ids)).orderBy(t.escopos.id).for('update');
  if (escopos.length !== ids.length || escopos.some((e) => e.osId !== osId)) throw regra('Todos os escopos devem ser da mesma OS.', 'escopoIds');
  for (const e of escopos) {
    if (e.canceladoEm) throw regra(`O escopo ${e.codigo} está cancelado.`, 'escopoIds');
    if (e.dataLiberacao) throw regra(`O escopo ${e.codigo} já teve liberação técnica. Desfaça a liberação antes.`, 'escopoIds');
  }
  return escopos;
}
const reservaDe = (id: string, estado: EstadoAtendimento, d: Dados): Reserva => ({ id, estado, dataInicio: d.dataInicio, dataFim: d.dataFim, horaInicio: d.horaInicio, horaFim: d.horaFim, veiculoId: d.veiculoId, profissionalIds: [d.responsavelId, ...d.auxiliarIds] });
async function pedidoConflito(tx: Db, r: Reserva): Promise<PedidoConfirmacao[]> {
  const c = await conflitosDe(tx, r);
  return c.length ? [{ codigo: 'conflito_agenda', mensagem: 'Técnico ou veículo já está em outro atendimento no período.', exigeMotivo: true, itens: c.map((x) => ({ id: x.atendimentoId, texto: x.texto })) }] : [];
}
const pedidoMaterial = (escopos: { id: string; codigo: string; material: string }[]): PedidoConfirmacao[] => {
  const faltam = escopos.filter((e) => e.material === 'aguardando_material' || e.material === 'aguardando_cliente');
  return faltam.length ? [{ codigo: 'material_pendente', mensagem: 'Há escopo com material ainda não entregue.', exigeMotivo: false, itens: faltam.map((e) => ({ id: e.id, texto: e.codigo })) }] : [];
};
const equipeDe = (tx: Db, id: string) => tx.select({ id: t.atendimentoEquipe.profissionalId, papel: t.atendimentoEquipe.papel }).from(t.atendimentoEquipe).where(eq(t.atendimentoEquipe.atendimentoId, id));
const gravarEquipe = async (tx: Db, atendimentoId: string, d: Dados) => {
  await tx.delete(t.atendimentoEquipe).where(eq(t.atendimentoEquipe.atendimentoId, atendimentoId));
  await tx.insert(t.atendimentoEquipe).values([{ atendimentoId, profissionalId: d.responsavelId, papel: 'responsavel' as const }, ...d.auxiliarIds.map((profissionalId) => ({ atendimentoId, profissionalId, papel: 'auxiliar' as const }))]);
};
const avisarEncaminhado = (tx: Db, q: Quem, id: string, profissionais: string[], data: string) => notificar(tx, q, { profissionais }, { tipo: 'atendimento_encaminhado', titulo: `Novo atendimento em ${formatarData(data)}`, link: `/campo/${id}` });

export const atendimentos = {
  'agenda': async ({ db, query: f }) => {
    const linhas = await consultaAtendimentos(db).where(and(ne(A.estado, 'cancelado'), periodoSobrepoe(f.de, f.ate), f.profissionalId ? daEquipe(f.profissionalId) : undefined, f.veiculoId ? eq(A.veiculoId, f.veiculoId) : undefined)).orderBy(A.dataInicio, sql`${A.horaInicio} asc nulls first`, A.id);
    return {
      itens: await saidaAtendimentos(db, linhas),
      profissionais: await db.select({ id: t.profissionais.id, nome: t.profissionais.nome }).from(t.profissionais).where(eq(t.profissionais.ativo, true)).orderBy(t.profissionais.nomeBusca),
      veiculos: await db.select({ id: t.veiculos.id, nome: t.veiculos.descricao }).from(t.veiculos).where(eq(t.veiculos.ativo, true)).orderBy(t.veiculos.descricao),
    };
  },
  'atendimentos.listar': ({ db, query: f }) => {
    const n = f.q ? numeroOsDaBusca(f.q) : null;
    const filtro = and(f.estado?.length ? inArray(A.estado, f.estado) : undefined, f.osId ? eq(A.osId, f.osId) : undefined, f.escopoId ? sql`exists (select 1 from atendimento_escopos x where x.atendimento_id = ${A.id} and x.escopo_id = ${f.escopoId})` : undefined,
      f.profissionalId ? daEquipe(f.profissionalId) : undefined, f.veiculoId ? eq(A.veiculoId, f.veiculoId) : undefined, periodoSobrepoe(f.de, f.ate), f.q ? or(contem(t.clientes.busca, f.q), n == null ? undefined : eq(t.ordensServico.numero, n)) : undefined);
    return paginar(f, (l, d) => consultaAtendimentos(db).where(filtro).orderBy(ordem(f.ordenar === 'criadoEm' ? A.criadoEm : A.dataInicio, f.direcao), A.id).limit(l).offset(d), (ls) => saidaAtendimentos(db, ls));
  },
  'atendimentos.obter': (c) => lerAtendimento(c.db, c, c.params.id),
  'atendimentos.criar': (c) => transacao(c.db, async (tx) => {
    const { osId, encaminhar, confirmacoes: _c, motivoConfirmacao: _m, escopoIds, auxiliarIds, responsavelId, ...dados } = c.corpo;
    if (!(await tx.select({ id: t.ordensServico.id }).from(t.ordensServico).where(eq(t.ordensServico.id, osId))).length) throw regra('OS não encontrada.', 'osId');
    const escopos = await conferirEscopos(tx, osId, escopoIds);
    await conferirRecursos(tx, c.corpo);
    const estado = encaminhar ? 'encaminhado' : 'agendado';
    const conf = exigirConfirmacoes(c.corpo, [...(await pedidoConflito(tx, reservaDe('novo', estado, c.corpo))), ...(encaminhar ? pedidoMaterial(escopos) : [])]);
    const [a] = await tx.insert(A).values({ osId, estado, ...dados, criadoPor: c.usuario.id }).returning({ id: A.id });
    await gravarEquipe(tx, a!.id, c.corpo);
    await tx.insert(t.atendimentoEscopos).values(escopos.map((e) => ({ atendimentoId: a!.id, escopoId: e.id })));
    for (const e of escopos) await checklistDoEscopo(tx, a!.id, e);
    if (encaminhar) await avisarEncaminhado(tx, c, a!.id, [responsavelId, ...auxiliarIds], dados.dataInicio);
    const novo = await lerAtendimento(tx, c, a!.id);
    await auditar(tx, c, { acao: 'criar', entidade: 'atendimento', entidadeId: a!.id, resumo: `Agendou atendimento para ${formatarData(dados.dataInicio)}${encaminhar ? ' e encaminhou' : ''}`, motivo: conf.motivo, depois: { ...resumoAgenda(novo), confirmacoes: conf.confirmacoes } });
    return novo;
  }),
  'atendimentos.atualizar': (c) => transacao(c.db, async (tx) => {
    const d = c.corpo;
    const a = await travar(tx, c, c.params.id, d.versao);
    if (!['agendado', 'encaminhado', 'em_andamento', 'pausado'].includes(a.estado)) throw transicaoInvalida('Este atendimento já terminou e não pode ser replanejado.');
    const antes = await lerAtendimento(tx, c, a.id);
    const equipe = await equipeDe(tx, a.id);
    const antigos = antes.escopos.map((e) => e.id);
    const mudouEscopos = antigos.length !== d.escopoIds.length || antigos.some((e) => !d.escopoIds.includes(e));
    const mudouDatas = a.dataInicio !== d.dataInicio || a.dataFim !== d.dataFim || a.horaInicio !== d.horaInicio || a.horaFim !== d.horaFim;
    if ((mudouEscopos || mudouDatas) && a.estado !== 'agendado' && a.estado !== 'encaminhado') throw transicaoInvalida('Depois de iniciado, só equipe, veículo e observação podem mudar.');
    await conferirRecursos(tx, d, new Set([...equipe.map((e) => e.id), ...(a.veiculoId ? [a.veiculoId] : [])]));
    const novosIds = [d.responsavelId, ...d.auxiliarIds];
    const mudouEquipe = equipe.find((e) => e.papel === 'responsavel')?.id !== d.responsavelId || equipe.length !== novosIds.length || equipe.some((e) => !novosIds.includes(e.id));
    const conf = exigirConfirmacoes(d, mudouDatas || mudouEquipe || a.veiculoId !== d.veiculoId ? await pedidoConflito(tx, reservaDe(a.id, a.estado, d)) : []);
    if (mudouEscopos) {
      const novos = d.escopoIds.filter((e) => !antigos.includes(e));
      const escopos = novos.length ? await conferirEscopos(tx, a.osId, novos) : [];
      const saem = antigos.filter((e) => !d.escopoIds.includes(e));
      if (saem.length) {
        await tx.delete(t.atendimentoChecklist).where(and(eq(t.atendimentoChecklist.atendimentoId, a.id), emIds(t.atendimentoChecklist.escopoId, saem)));
        await tx.delete(t.atendimentoEscopos).where(and(eq(t.atendimentoEscopos.atendimentoId, a.id), emIds(t.atendimentoEscopos.escopoId, saem)));
      }
      if (escopos.length) await tx.insert(t.atendimentoEscopos).values(escopos.map((e) => ({ atendimentoId: a.id, escopoId: e.id })));
      for (const e of escopos) await checklistDoEscopo(tx, a.id, e);
      // Rateio manual não vale mais para outro conjunto de escopos.
      await tx.update(t.atendimentoEscopos).set({ parteBp: null }).where(eq(t.atendimentoEscopos.atendimentoId, a.id));
    }
    if (mudouEquipe) await gravarEquipe(tx, a.id, d);
    await tx.update(A).set({ dataInicio: d.dataInicio, dataFim: d.dataFim, horaInicio: d.horaInicio, horaFim: d.horaFim, veiculoId: d.veiculoId, observacao: d.observacao, ...(mudouEscopos && { rateioManual: false, rateioVersao: a.rateioVersao + 1 }), versao: a.versao + 1 }).where(eq(A.id, a.id));
    const depois = await lerAtendimento(tx, c, a.id);
    const m = mudancas(resumoAgenda(antes), resumoAgenda(depois));
    if (m) {
      await auditar(tx, c, { acao: 'alterar', entidade: 'atendimento', entidadeId: a.id, resumo: mudouDatas ? `Mudou o atendimento para ${formatarData(d.dataInicio)}` : 'Alterou o planejamento do atendimento', motivo: conf.motivo, ...m });
      if (a.estado !== 'agendado') {
        const ficaram = equipe.map((e) => e.id);
        await notificar(tx, c, { profissionais: ficaram.filter((p) => novosIds.includes(p)) }, { tipo: 'atendimento_alterado', titulo: 'Atendimento alterado pelo Planejamento', texto: `Agora em ${formatarData(d.dataInicio)}`, link: `/campo/${a.id}` });
        await notificar(tx, c, { profissionais: ficaram.filter((p) => !novosIds.includes(p)) }, { tipo: 'atendimento_alterado', titulo: 'Você saiu de um atendimento', texto: `Previsto para ${formatarData(a.dataInicio)}` });
        await avisarEncaminhado(tx, c, a.id, novosIds.filter((p) => !ficaram.includes(p)), d.dataInicio);
      }
    }
    return depois;
  }),
  'atendimentos.encaminhar': (c) => transacao(c.db, async (tx) => {
    const a = await travar(tx, c, c.params.id, c.corpo.versao);
    const estado = mover(a.estado, 'encaminhar');
    const escopos = await tx.select({ id: t.escopos.id, codigo: t.escopos.codigo, material: t.escopos.material }).from(t.atendimentoEscopos).innerJoin(t.escopos, eq(t.escopos.id, t.atendimentoEscopos.escopoId)).where(eq(t.atendimentoEscopos.atendimentoId, a.id));
    const conf = exigirConfirmacoes(c.corpo, pedidoMaterial(escopos));
    await tx.update(A).set({ estado, versao: a.versao + 1 }).where(eq(A.id, a.id));
    await avisarEncaminhado(tx, c, a.id, (await equipeDe(tx, a.id)).map((e) => e.id), a.dataInicio);
    await auditar(tx, c, { acao: 'transicao', entidade: 'atendimento', entidadeId: a.id, resumo: 'Encaminhou o atendimento à equipe', motivo: conf.motivo, antes: { estado: a.estado }, depois: { estado, confirmacoes: conf.confirmacoes } });
    return lerAtendimento(tx, c, a.id);
  }),
  'atendimentos.recolher': (c) => transacao(c.db, async (tx) => {
    const a = await travar(tx, c, c.params.id, c.corpo.versao);
    const estado = mover(a.estado, 'recolher');
    await tx.update(A).set({ estado, versao: a.versao + 1 }).where(eq(A.id, a.id));
    await notificar(tx, c, { profissionais: (await equipeDe(tx, a.id)).map((e) => e.id) }, { tipo: 'atendimento_alterado', titulo: 'Atendimento recolhido pelo Planejamento', texto: `Previsto para ${formatarData(a.dataInicio)}` });
    await auditar(tx, c, { acao: 'transicao', entidade: 'atendimento', entidadeId: a.id, resumo: 'Recolheu o atendimento', antes: { estado: a.estado }, depois: { estado } });
    return lerAtendimento(tx, c, a.id);
  }),
  'atendimentos.cancelar': (c) => transacao(c.db, async (tx) => {
    const a = await travar(tx, c, c.params.id, c.corpo.versao);
    const estado = mover(a.estado, 'cancelar');
    await tx.update(A).set({ estado, motivo: c.corpo.motivo, versao: a.versao + 1 }).where(eq(A.id, a.id));
    if (a.estado === 'encaminhado') await notificar(tx, c, { profissionais: (await equipeDe(tx, a.id)).map((e) => e.id) }, { tipo: 'atendimento_alterado', titulo: 'Atendimento cancelado', texto: `Previsto para ${formatarData(a.dataInicio)}` });
    await auditar(tx, c, { acao: 'transicao', entidade: 'atendimento', entidadeId: a.id, resumo: 'Cancelou o atendimento', motivo: c.corpo.motivo, antes: { estado: a.estado }, depois: { estado } });
    return lerAtendimento(tx, c, a.id);
  }),
  'atendimentos.reabrir': (c) => transacao(c.db, async (tx) => {
    const a = await travar(tx, c, c.params.id, c.corpo.versao);
    const estado = mover(a.estado, 'reabrir');
    const escopos = await tx.select({ codigo: t.escopos.codigo, dataLiberacao: t.escopos.dataLiberacao, canceladoEm: t.escopos.canceladoEm }).from(t.atendimentoEscopos).innerJoin(t.escopos, eq(t.escopos.id, t.atendimentoEscopos.escopoId)).where(eq(t.atendimentoEscopos.atendimentoId, a.id)).orderBy(t.escopos.id).for('update', { of: t.escopos });
    const preso = escopos.find((e) => e.dataLiberacao || e.canceladoEm);
    if (preso) throw regra(`O escopo ${preso.codigo} já teve liberação técnica ou está cancelado. Desfaça antes.`);
    await tx.update(A).set({ estado, terminoReal: null, revisao: a.revisao + 1, motivoReabertura: c.corpo.motivo, dispensaTipo: null, dispensaObservacao: null, dispensaEm: null, dispensaPor: null, versao: a.versao + 1 }).where(eq(A.id, a.id));
    await tx.update(t.atendimentoEscopos).set({ executadoRelatorio: null, executadoCertificado: null, executadoLaudo: null, executadoArt: null }).where(eq(t.atendimentoEscopos.atendimentoId, a.id));
    await notificar(tx, c, { profissionais: (await equipeDe(tx, a.id)).map((e) => e.id) }, { tipo: 'atendimento_alterado', titulo: 'Atendimento reaberto', texto: c.corpo.motivo, link: `/campo/${a.id}` });
    await auditar(tx, c, { acao: 'transicao', entidade: 'atendimento', entidadeId: a.id, resumo: `Reabriu o atendimento (revisão ${a.revisao + 1})`, motivo: c.corpo.motivo, antes: { estado: a.estado, revisao: a.revisao }, depois: { estado, revisao: a.revisao + 1 } });
    return lerAtendimento(tx, c, a.id);
  }),
  'atendimentos.apontamentos': async ({ db, params }) => {
    if (!(await db.select({ id: A.id }).from(A).where(eq(A.id, params.id))).length) throw naoEncontrado();
    return lerApontamentos(db, params.id);
  },
  'atendimentos.corrigirApontamento': (c) => transacao(c.db, async (tx) => {
    const [a] = await tx.select({ id: A.id, estado: A.estado }).from(A).where(eq(A.id, c.params.id)).for('update');
    if (!a) throw naoEncontrado();
    if (a.estado === 'cancelado') throw transicaoInvalida('Este atendimento está cancelado.');
    const { saida, mudou } = await salvarApontamento(tx, a.id, c.corpo);
    if (mudou) await auditar(tx, c, { acao: 'alterar', entidade: 'atendimento', entidadeId: a.id, resumo: `Corrigiu horas, km ou despesas de ${saida.profissional.nome}`, motivo: c.corpo.motivo, ...mudou });
    return saida;
  }),
  'atendimentos.anexar': (c) => comArquivo(c.arquivos[0]!, (g) => transacao(c.db, async (tx) => {
    const [a] = await tx.select({ id: A.id }).from(A).where(eq(A.id, c.params.id)).for('update');
    if (!a) throw naoEncontrado();
    const id = await inserirAnexo(tx, g, { atendimentoId: a.id, ...c.corpo, enviadoPor: c.usuario.id });
    await auditar(tx, c, { acao: 'criar', entidade: 'atendimento', entidadeId: a.id, resumo: c.corpo.finalidade === 'via_assinada' ? 'Anexou a via assinada' : 'Anexou um arquivo ao atendimento', depois: { arquivo: g.nome, sha256: g.sha256 } });
    return saidaAnexo((await consultaAnexos(tx).where(eq(t.anexos.id, id)))[0]!);
  })),
  'atendimentos.retrato': async ({ db, params }) => {
    const r = await lerRetratoCompleto(db, params.id, Number(params.revisao));
    if (!r) throw naoEncontrado();
    return r;
  },
} satisfies Manipuladores;

type Lido = Awaited<ReturnType<typeof lerAtendimento>>;
const resumoAgenda = (a: Lido) => ({ escopos: a.escopos.map((e) => e.codigo), responsavel: a.responsavel.nome, auxiliares: a.auxiliares.map((x) => x.nome), veiculo: a.veiculo?.nome ?? null, dataInicio: a.dataInicio, dataFim: a.dataFim, horaInicio: a.horaInicio, horaFim: a.horaFim, observacao: a.observacao });
