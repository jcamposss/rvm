import { type AcaoProposta, codigoEscopo, formatarData, hojeSP, MAQUINA_PROPOSTA, retiradasDoEscopo, ROTULO_ESTADO_PROPOSTA, ROTULO_TIPO_PROPOSTA, somarMeses, textoRetiradas, transitar } from '@rrvm/shared';
import { and, asc, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { Manipuladores } from '../http/registrar.ts';
import { auditar, duplicado, emIds, exigirConfirmacoes, exigirVersao, iso, mudancas, notificar, reaisCsv, regra, responderCsv, transacao, transicaoInvalida, TUDO } from '../nucleo/comum.ts';
import { cancelarEscopos, copiarModelo, historiar } from '../nucleo/escopos.ts';
import { estaVencida, lerProposta, listarPropostas, prepararProposta } from '../nucleo/propostas.ts';

const P = t.propostas;
async function travar(tx: Db, id: string, versao?: number) {
  const [p] = await tx.select().from(P).where(eq(P.id, id)).for('update');
  if (!p) throw naoEncontrado();
  if (versao !== undefined) await exigirVersao(p.versao, versao, () => lerProposta(tx, id));
  return p;
}
function mover(p: typeof P.$inferSelect, acao: AcaoProposta) {
  const para = transitar(MAQUINA_PROPOSTA, p.estado, acao);
  if (!para) throw transicaoInvalida(`A proposta está ${ROTULO_ESTADO_PROPOSTA[p.estado].toLowerCase()}; esta ação não é possível.`);
  return para;
}
/** Usa o próximo número e soma 1. A linha fica travada até o fim da transação: não repete nem em criação simultânea. */
async function numerar(tx: Db, coluna: 'proximoNumeroProposta' | 'proximoNumeroOs'): Promise<number> {
  const [c] = await tx.select({ n: t.configuracoes[coluna] }).from(t.configuracoes).for('update');
  await tx.update(t.configuracoes).set({ [coluna]: c!.n + 1 });
  return c!.n;
}

export const propostas = {
  'propostas.listar': ({ db, query }) => listarPropostas(db, query, query),
  'propostas.csv': async (c) => responderCsv(c, 'proposta', 'propostas', (await listarPropostas(c.db, c.query, TUDO)).itens, [
    ['Número', (i) => i.numero], ['Revisão', (i) => i.revisao], ['Cliente', (i) => i.cliente.nome], ['Tipo', (i) => ROTULO_TIPO_PROPOSTA[i.tipo]], ['Estado', (i) => (i.vencida ? 'Vencida' : ROTULO_ESTADO_PROPOSTA[i.estado])], ['Validade', (i) => formatarData(i.validade)],
    ['Criada em', (i) => formatarData(hojeSP(new Date(i.criadoEm)))], ['Enviada em', (i) => formatarData(i.enviadaEm)], ['Decidida em', (i) => (i.decididaEm ? formatarData(hojeSP(new Date(i.decididaEm))) : '')], ['Itens', (i) => i.qtdItens], ['Total (R$)', (i) => reaisCsv(i.totalCentavos)],
  ]),
  'propostas.obter': ({ db, params }) => lerProposta(db, params.id),
  'propostas.obterRevisao': async ({ db, params }) => {
    const [r] = await db.select({ r: t.propostaRevisoes, numero: P.numero }).from(t.propostaRevisoes).innerJoin(P, eq(P.id, t.propostaRevisoes.propostaId)).where(and(eq(t.propostaRevisoes.propostaId, params.id), eq(t.propostaRevisoes.revisao, Math.min(Number(params.revisao), 1e6))));
    if (!r) throw naoEncontrado();
    return { propostaId: r.r.propostaId, numero: r.numero, revisao: r.r.revisao, criadaEm: iso(r.r.criadaEm), conteudo: r.r.conteudo };
  },
  'propostas.criar': (c) => transacao(c.db, async (tx) => {
    const { colunas, gravarItens } = await prepararProposta(tx, c.corpo);
    const numero = await numerar(tx, 'proximoNumeroProposta');
    const [p] = await tx.insert(P).values({ ...colunas, numero, autorId: c.usuario.id }).returning({ id: P.id });
    await gravarItens(p!.id);
    const nova = await lerProposta(tx, p!.id);
    await auditar(tx, c, { acao: 'criar', entidade: 'proposta', entidadeId: nova.id, resumo: `Criou a proposta ${numero}`, depois: { cliente: nova.cliente.nome, tipo: nova.tipo, itens: nova.itens, desconto: nova.desconto, totalCentavos: nova.totalCentavos } });
    return nova;
  }),
  'propostas.atualizar': (c) => transacao(c.db, async (tx) => {
    const p = await travar(tx, c.params.id, c.corpo.versao);
    if (p.estado !== 'rascunho') throw transicaoInvalida('Só o rascunho pode ser editado. Crie uma nova revisão.');
    const antes = await lerProposta(tx, p.id);
    const { colunas, gravarItens } = await prepararProposta(tx, c.corpo, p);
    await tx.update(P).set({ ...colunas, versao: p.versao + 1 }).where(eq(P.id, p.id));
    await gravarItens(p.id);
    const depois = await lerProposta(tx, p.id);
    const m = mudancas({ ...antes }, { ...depois });
    if (m) await auditar(tx, c, { acao: 'alterar', entidade: 'proposta', entidadeId: p.id, resumo: `Alterou a proposta ${p.numero}`, ...m });
    return depois;
  }),
  'propostas.enviar': (c) => transacao(c.db, async (tx) => {
    const p = await travar(tx, c.params.id, c.corpo.versao);
    const estado = mover(p, 'enviar');
    const itens = await tx.select({ id: t.propostaItens.id }).from(t.propostaItens).where(eq(t.propostaItens.propostaId, p.id));
    if (!itens.length) throw regra('Inclua ao menos um item.', 'itens');
    if (!p.validade) throw regra('Informe a validade.', 'validade');
    const enviadaEm = c.corpo.data ?? hojeSP();
    if (p.validade < enviadaEm) throw regra('A validade não pode ser antes do envio.', 'validade');
    await tx.update(P).set({ estado, enviadaEm, versao: p.versao + 1 }).where(eq(P.id, p.id));
    await auditar(tx, c, { acao: 'transicao', entidade: 'proposta', entidadeId: p.id, resumo: `Marcou a proposta ${p.numero} como enviada`, antes: { estado: p.estado }, depois: { estado, enviadaEm } });
    return lerProposta(tx, p.id);
  }),
  'propostas.aprovar': (c) => transacao(c.db, async (tx) => {
    const p = await travar(tx, c.params.id);
    if (p.estado === 'aprovada') return lerProposta(tx, p.id);
    await exigirVersao(p.versao, c.corpo.versao, () => lerProposta(tx, p.id));
    const estado = mover(p, 'aprovar');
    const conf = exigirConfirmacoes(c.corpo, estaVencida(p) ? [{ codigo: 'proposta_vencida', mensagem: `A proposta venceu em ${formatarData(p.validade)}.`, exigeMotivo: false, itens: [{ id: p.id, texto: `Proposta ${p.numero}` }] }] : []);
    const itens = await tx.select({ i: t.propostaItens, s: t.servicos }).from(t.propostaItens).innerJoin(t.servicos, eq(t.servicos.id, t.propostaItens.servicoId)).where(eq(t.propostaItens.propostaId, p.id)).orderBy(asc(t.propostaItens.ordem));
    // O serviço pode ter ganhado EPI ou atividade obrigatória depois que a proposta foi montada.
    for (const { i, s } of itens) {
      const r = retiradasDoEscopo(s.modelo, i.escopo);
      if ((r.epis.length || r.atividades.length) && !i.motivoEscopo) throw regra(`O serviço ${s.nome} mudou e o escopo desta proposta não tem ${textoRetiradas(r)}. Abra uma nova revisão para ajustar.`, 'itens');
    }
    const hoje = hojeSP();
    const numero = await numerar(tx, 'proximoNumeroOs');
    const [os] = await tx.insert(t.ordensServico).values({ numero, codigoBase: String(p.numero), clienteId: p.clienteId, propostaId: p.id, contatoId: p.contatoId, enderecoId: p.enderecoId, tipo: p.tipo }).returning({ id: t.ordensServico.id });
    const meses = p.contratoMesInicial ? Array.from({ length: p.contratoMeses! }, (_, m) => somarMeses(p.contratoMesInicial!, m)) : [null];
    const novos = itens.flatMap(({ i, s }, indice) => meses.map((mes): typeof t.escopos.$inferInsert => ({
      ...copiarModelo(s, i), osId: os!.id, propostaItemId: i.id, codigo: codigoEscopo(p.numero, indice, mes), ano: Number((mes ?? hoje).slice(0, 4)), indice, equipamentoIds: i.equipamentoIds, natureza: i.natureza, descricao: i.descricao, municipioExecucao: i.municipioExecucao, mesReferencia: mes,
      dataEnvioEscopo: hoje, valorCentavos: i.liquidoCentavos,
    })));
    const repetido = await tx.select({ codigo: t.escopos.codigo }).from(t.escopos).where(and(inArray(t.escopos.codigo, [...new Set(novos.map((n) => n.codigo))]), inArray(t.escopos.ano, [...new Set(novos.map((n) => n.ano))]))).limit(1);
    if (repetido.length) throw duplicado(`Já existe um escopo ${repetido[0]!.codigo}, provavelmente importado. Ajuste o próximo número de proposta na configuração.`);
    for (let k = 0; k < novos.length; k += 500) {
      const criados = await tx.insert(t.escopos).values(novos.slice(k, k + 500)).returning({ id: t.escopos.id, itemId: t.escopos.propostaItemId });
      // O que o comercial tirou do serviço fica no histórico de cada escopo, com o motivo, à vista do Planejamento.
      for (const { i, s } of itens) {
        const r = retiradasDoEscopo(s.modelo, i.escopo);
        if (r.epis.length || r.atividades.length) for (const e of criados.filter((x) => x.itemId === i.id)) await historiar(tx, c, e.id, [{ campo: 'escopoServico', rotulo: 'Retirado do escopo padrão na proposta', antes: textoRetiradas(r), depois: null }], i.motivoEscopo);
      }
    }
    await tx.update(P).set({ estado, decididaEm: new Date(), versao: p.versao + 1 }).where(eq(P.id, p.id));
    await auditar(tx, c, { acao: 'transicao', entidade: 'proposta', entidadeId: p.id, resumo: `Aprovou a proposta ${p.numero}`, motivo: conf.motivo, antes: { estado: p.estado }, depois: { estado, confirmacoes: conf.confirmacoes } },
      { acao: 'criar', entidade: 'os', entidadeId: os!.id, resumo: `Criou a OS com ${novos.length} escopo(s) pela aprovação da proposta ${p.numero}`, depois: { numero, escopos: novos.map((n) => n.codigo) } });
    await notificar(tx, c, { perfis: ['planejamento'] }, { tipo: 'proposta_aprovada', titulo: `Proposta ${p.numero} aprovada`, texto: `${novos.length} escopo(s) para planejar`, link: `/os/${os!.id}` });
    return lerProposta(tx, p.id);
  }),
  'propostas.recusar': (c) => transacao(c.db, async (tx) => {
    const p = await travar(tx, c.params.id, c.corpo.versao);
    const estado = mover(p, 'recusar');
    await tx.update(P).set({ estado, motivo: c.corpo.motivo, decididaEm: new Date(), versao: p.versao + 1 }).where(eq(P.id, p.id));
    await auditar(tx, c, { acao: 'transicao', entidade: 'proposta', entidadeId: p.id, resumo: `Marcou a proposta ${p.numero} como recusada`, motivo: c.corpo.motivo, antes: { estado: p.estado }, depois: { estado } });
    return lerProposta(tx, p.id);
  }),
  'propostas.novaRevisao': (c) => transacao(c.db, async (tx) => {
    const p = await travar(tx, c.params.id, c.corpo.versao);
    const estado = mover(p, 'nova_revisao');
    await tx.insert(t.propostaRevisoes).values({ propostaId: p.id, revisao: p.revisao, estado: p.estado, totalCentavos: p.totalCentavos, conteudo: await lerProposta(tx, p.id), autorId: c.usuario.id });
    await tx.update(P).set({ estado, revisao: p.revisao + 1, enviadaEm: null, decididaEm: null, motivo: null, versao: p.versao + 1 }).where(eq(P.id, p.id));
    await auditar(tx, c, { acao: 'transicao', entidade: 'proposta', entidadeId: p.id, resumo: `Abriu a revisão ${p.revisao + 1} da proposta ${p.numero}`, antes: { estado: p.estado, revisao: p.revisao }, depois: { estado, revisao: p.revisao + 1 } });
    return lerProposta(tx, p.id);
  }),
  'propostas.cancelar': (c) => transacao(c.db, async (tx) => {
    const p = await travar(tx, c.params.id, c.corpo.versao);
    const estado = mover(p, 'cancelar');
    if (p.estado === 'aprovada') {
      const ids = (await tx.select({ id: t.escopos.id }).from(t.escopos).innerJoin(t.ordensServico, eq(t.ordensServico.id, t.escopos.osId)).where(eq(t.ordensServico.propostaId, p.id)).orderBy(t.escopos.id).for('update', { of: t.escopos })).map((e) => e.id);
      if ((await escoposComExecucao(tx, ids)).size) throw regra('Não é possível cancelar: já há atendimento iniciado, documento ou nota. Cancele os escopos restantes um a um ou encerre o contrato.');
      await cancelarEscopos(tx, c, ids, `Proposta cancelada: ${c.corpo.motivo}`);
    }
    await tx.update(P).set({ estado, motivo: c.corpo.motivo, canceladaEm: new Date(), versao: p.versao + 1 }).where(eq(P.id, p.id));
    await auditar(tx, c, { acao: 'transicao', entidade: 'proposta', entidadeId: p.id, resumo: `Cancelou a proposta ${p.numero}`, motivo: c.corpo.motivo, antes: { estado: p.estado }, depois: { estado } });
    return lerProposta(tx, p.id);
  }),
  'propostas.encerrarContrato': (c) => transacao(c.db, async (tx) => {
    const p = await travar(tx, c.params.id, c.corpo.versao);
    if (p.tipo !== 'CONTRATO' || p.estado !== 'aprovada') throw transicaoInvalida('Só contrato aprovado pode ser encerrado.');
    const meses = await tx.select({ id: t.escopos.id, codigo: t.escopos.codigo }).from(t.escopos).innerJoin(t.ordensServico, eq(t.ordensServico.id, t.escopos.osId))
      .where(and(eq(t.ordensServico.propostaId, p.id), isNull(t.escopos.canceladoEm), sql`${t.escopos.mesReferencia} >= ${c.corpo.aPartirDe}`)).orderBy(t.escopos.id).for('update', { of: t.escopos });
    const ocupados = await escoposComExecucao(tx, meses.map((e) => e.id));
    const livres = meses.filter((e) => !ocupados.has(e.id));
    if (!livres.length) throw regra('Nenhum escopo sem execução a partir deste mês.', 'aPartirDe');
    await cancelarEscopos(tx, c, livres.map((e) => e.id), `Contrato encerrado: ${c.corpo.motivo}`);
    await tx.update(P).set({ versao: p.versao + 1 }).where(eq(P.id, p.id));
    await auditar(tx, c, { acao: 'transicao', entidade: 'proposta', entidadeId: p.id, resumo: `Encerrou o contrato da proposta ${p.numero} a partir de ${c.corpo.aPartirDe}`, motivo: c.corpo.motivo, depois: { aPartirDe: c.corpo.aPartirDe, escoposCancelados: livres.map((e) => e.codigo) } });
    return lerProposta(tx, p.id);
  }),
} satisfies Manipuladores;

/** Escopos com atendimento iniciado, documento, nota válida ou conclusão administrativa. */
async function escoposComExecucao(tx: Db, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const a = await tx.select({ id: t.atendimentoEscopos.escopoId }).from(t.atendimentoEscopos).innerJoin(t.atendimentos, eq(t.atendimentos.id, t.atendimentoEscopos.atendimentoId)).where(and(emIds(t.atendimentoEscopos.escopoId, ids), sql`${t.atendimentos.inicioReal} is not null`));
  const d = await tx.select({ id: t.documentos.escopoId }).from(t.documentos).where(and(emIds(t.documentos.escopoId, ids), notInArray(t.documentos.estado, ['cancelado'])));
  const n = await tx.select({ id: t.notaEscopos.escopoId }).from(t.notaEscopos).innerJoin(t.notas, eq(t.notas.id, t.notaEscopos.notaId)).where(and(emIds(t.notaEscopos.escopoId, ids), eq(t.notas.status, 'valida')));
  const e = await tx.select({ id: t.escopos.id }).from(t.escopos).where(and(emIds(t.escopos.id, ids), sql`num_nonnulls(${t.escopos.conclusaoAdministrativa}, ${t.escopos.dataLiberacao}, ${t.escopos.envioControladoria}) > 0`));
  return new Set([...a, ...d, ...n, ...e].map((x) => x.id));
}
