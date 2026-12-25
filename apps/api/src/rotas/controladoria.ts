import { type CustoOs, type DespesaLista, formatarBp, formatarData, numeroOs, type PedidoConfirmacao, ROTULO_CATEGORIA_DESPESA, ROTULO_FATURAMENTO, ROTULO_FORMA_PAGAMENTO, ROTULO_SITUACAO_DESPESA, ROTULO_STATUS_NOTA, ROTULO_TIPO_NOTA, type Tarifa } from '@rrvm/shared';
import { and, asc, desc, eq, inArray, isNull, ne, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { Contexto, Manipuladores } from '../http/registrar.ts';
import { preencherTarifas, saidaDespesa } from '../nucleo/apontamentos.ts';
import { comArquivo, inserirAnexo } from '../nucleo/arquivos.ts';
import { auditar, type Corte, dataEntre, duplicado, emIds, exigirConfirmacoes, exigirVersao, iso, mudancas, ordem, paginar, type Quem, reaisCsv, regra, responderCsv, totalLinhas, transacao, transicaoInvalida, TUDO } from '../nucleo/comum.ts';
import { carregarCustos, lerCustos, linhaCusto, listarCustos, resumir } from '../nucleo/custos.ts';
import { E, escoposPorIds } from '../nucleo/escopos.ts';
import { alocadosDe, lerNota, listarFaturamento, listarNotas, N, veValorNota } from '../nucleo/notas.ts';

/* ---------- Notas ---------- */
type CorpoNota = Omit<Contexto<'notas.criar'>['corpo'], never>;
const colunasNota = (c: CorpoNota) => ({
  emitenteCnpj: c.emitenteCnpj, tipo: c.tipo, numero: c.numero, serie: c.serie, dataEmissao: c.dataEmissao, clienteId: c.clienteId, municipioEmissor: c.municipioEmissor, chaveAcesso: c.chaveAcesso, valorBrutoCentavos: c.valorBrutoCentavos, valorIbsCentavos: c.valorIbsCentavos, valorCbsCentavos: c.valorCbsCentavos, observacao: c.observacao,
});
/** Trava os escopos, confere cliente, envio e saldo, unicidade e avisos. */
async function conferirNota(tx: Db, c: CorpoNota, atual?: { id: string; numero: string; clienteId: string }) {
  if (!(await tx.select({ id: t.clientes.id }).from(t.clientes).where(eq(t.clientes.id, c.clienteId))).length) throw regra('Cliente não encontrado.', 'clienteId');
  const ids = c.alocacoes.map((a) => a.escopoId);
  const escopos = await tx.select({ e: E, clienteId: t.ordensServico.clienteId }).from(E).innerJoin(t.ordensServico, eq(t.ordensServico.id, E.osId)).where(emIds(E.id, ids)).orderBy(E.id).for('update', { of: E });
  const alocados = await alocadosDe(tx, ids, atual?.id);
  const jaEra = atual ? new Set((await tx.select({ id: t.notaEscopos.escopoId }).from(t.notaEscopos).where(eq(t.notaEscopos.notaId, atual.id))).map((x) => x.id)) : new Set<string>();
  for (const [i, a] of c.alocacoes.entries()) {
    const x = escopos.find((y) => y.e.id === a.escopoId);
    const caminho = `alocacoes.${i}.escopoId`;
    if (!x) throw regra('Escopo não encontrado.', caminho);
    if (x.clienteId !== c.clienteId) throw regra(`O escopo ${x.e.codigo} é de outro cliente.`, caminho);
    if (!jaEra.has(x.e.id)) {
      if (x.e.canceladoEm) throw regra(`O escopo ${x.e.codigo} está cancelado.`, caminho);
      if (!x.e.envioControladoria) throw regra(`O escopo ${x.e.codigo} ainda não foi enviado à Controladoria.`, caminho);
      if (x.e.encerramentoFaturamentoEm) throw regra(`O faturamento do escopo ${x.e.codigo} está encerrado. Reabra antes.`, caminho);
    }
    if (x.e.valorCentavos == null) continue; // importado sem valor: não há saldo para comparar
    const saldo = x.e.valorCentavos - (alocados.get(x.e.id) ?? []).reduce((s, n) => s + (n.valorCentavos ?? 0), 0);
    if (a.valorCentavos > saldo) throw regra(`O valor passa do saldo do escopo ${x.e.codigo}. Ajuste o valor do escopo antes, se for o caso.`, `alocacoes.${i}.valorCentavos`);
  }
  const outra = atual ? ne(N.id, atual.id) : undefined;
  if ((await tx.select({ id: N.id }).from(N).where(and(eq(N.emitenteCnpj, c.emitenteCnpj), eq(N.tipo, c.tipo), eq(N.serie, c.serie), eq(N.numero, c.numero), outra))).length) throw duplicado('Já existe uma nota com este emitente, tipo, série e número.', 'numero');
  const pedidos: PedidoConfirmacao[] = [];
  if (atual?.numero !== c.numero || atual.clienteId !== c.clienteId) {
    const iguais = await tx.select({ id: N.id, cliente: t.clientes.razaoSocial, data: N.dataEmissao }).from(N).innerJoin(t.clientes, eq(t.clientes.id, N.clienteId)).where(and(eq(N.numero, c.numero), ne(N.clienteId, c.clienteId), outra)).limit(10);
    if (iguais.length) pedidos.push({ codigo: 'nota_numero_outro_cliente', mensagem: 'Este número já foi usado para outro cliente.', exigeMotivo: false, itens: iguais.map((i) => ({ id: i.id, texto: `${i.cliente}, ${formatarData(i.data)}` })) });
  }
  return exigirConfirmacoes(c, pedidos);
}
async function gravarPartes(tx: Db, notaId: string, c: CorpoNota) {
  await tx.delete(t.notaEscopos).where(eq(t.notaEscopos.notaId, notaId));
  await tx.insert(t.notaEscopos).values(c.alocacoes.map((a) => ({ notaId, ...a })));
  await tx.delete(t.notaRetencoes).where(eq(t.notaRetencoes.notaId, notaId));
  if (c.retencoes.length) await tx.insert(t.notaRetencoes).values(c.retencoes.map((r, i) => ({ notaId, ordem: i, ...r })));
}
async function travarNota(tx: Db, q: Quem, id: string, versao?: number) {
  const [n] = await tx.select().from(N).where(eq(N.id, id)).for('update');
  if (!n) throw naoEncontrado();
  if (versao !== undefined) await exigirVersao(n.versao, versao, () => lerNota(tx, q, id));
  return n;
}
type NotaLida = Awaited<ReturnType<typeof lerNota>>;
const retratoNota = ({ avisos: _a, versao: _v, anexo: _x, ...n }: NotaLida) => n;

/* ---------- Despesas ---------- */
const decisor = sql<string | null>`(select u.nome from usuarios u where u.id = ${t.despesas.decididaPor})`;
const consultaDespesas = (tx: Db) => tx.select({ d: t.despesas, profissional: { id: t.profissionais.id, nome: t.profissionais.nome }, os: { id: t.ordensServico.id, numero: t.ordensServico.numero }, atendimentoId: t.apontamentos.atendimentoId, decididaPor: decisor, total: totalLinhas }).from(t.despesas)
  .innerJoin(t.apontamentos, eq(t.apontamentos.id, t.despesas.apontamentoId)).innerJoin(t.profissionais, eq(t.profissionais.id, t.apontamentos.profissionalId)).innerJoin(t.atendimentos, eq(t.atendimentos.id, t.apontamentos.atendimentoId)).innerJoin(t.ordensServico, eq(t.ordensServico.id, t.atendimentos.osId));
const saidaDespesas = (ls: Omit<Awaited<ReturnType<typeof consultaDespesas>>[number], 'total'>[]): DespesaLista[] => ls.map((l) => ({ ...saidaDespesa(l.d), profissional: l.profissional, os: { id: l.os.id, numero: numeroOs(l.os.numero) }, atendimentoId: l.atendimentoId, decididaPor: l.decididaPor }));
function listarDespesas(tx: Db, f: Contexto<'despesas.csv'>['query'], corte: Corte) {
  const filtro: SQL | undefined = and(f.situacao?.length ? inArray(t.despesas.situacao, f.situacao) : undefined, f.profissionalId ? eq(t.apontamentos.profissionalId, f.profissionalId) : undefined, f.osId ? eq(t.atendimentos.osId, f.osId) : undefined, dataEntre(t.despesas.data, f.de, f.ate));
  return paginar(corte, (l, d) => consultaDespesas(tx).where(filtro).orderBy(ordem(t.despesas.data, f.direcao), t.despesas.id).limit(l).offset(d), (ls) => saidaDespesas(ls));
}
const decidir = (c: Quem & { db: Db; params: { id: string } }, situacao: 'aprovada' | 'recusada', motivoRecusa: string | null) => transacao(c.db, async (tx) => {
  const [d] = await tx.select().from(t.despesas).where(eq(t.despesas.id, c.params.id)).for('update');
  if (!d) throw naoEncontrado();
  await tx.update(t.despesas).set({ situacao, motivoRecusa, decididaPor: c.usuario.id, decididaEm: new Date() }).where(eq(t.despesas.id, d.id));
  await auditar(tx, c, { acao: 'transicao', entidade: 'despesa', entidadeId: d.id, resumo: `${situacao === 'aprovada' ? 'Aprovou' : 'Recusou'} uma despesa de ${formatarData(d.data)}`, motivo: motivoRecusa, antes: { situacao: d.situacao }, depois: { situacao, valorCentavos: d.valorCentavos } });
  return saidaDespesas(await consultaDespesas(tx).where(eq(t.despesas.id, d.id)))[0]!;
});

/* ---------- Tarifas ---------- */
const lerTarifas = async (tx: Db, filtro?: SQL): Promise<Tarifa[]> => (await tx.select({ x: t.tarifasCusto, profissional: { id: t.profissionais.id, nome: t.profissionais.nome }, autor: t.usuarios.nome }).from(t.tarifasCusto).leftJoin(t.profissionais, eq(t.profissionais.id, t.tarifasCusto.profissionalId)).innerJoin(t.usuarios, eq(t.usuarios.id, t.tarifasCusto.autorId))
  .where(filtro).orderBy(asc(t.tarifasCusto.tipo), sql`${t.profissionais.nomeBusca} asc nulls first`, desc(t.tarifasCusto.vigenciaInicio))).map(({ x, profissional, autor }) => ({ id: x.id, tipo: x.tipo, profissional, valorCentavos: x.valorCentavos, vigenciaInicio: x.vigenciaInicio, autor, criadoEm: iso(x.criadoEm) }));

export const controladoria = {
  'faturamento.listar': ({ db, query }) => listarFaturamento(db, query, query),
  'faturamento.csv': async (c) => responderCsv(c, 'escopo', 'faturamento', (await listarFaturamento(c.db, c.query, TUDO)).itens, [
    ['Código', (i) => i.escopo.codigo], ['OS', (i) => i.os.numero], ['Cliente', (i) => i.cliente.nome], ['Serviço', (i) => i.servico.nome], ['Envio à Controladoria', (i) => formatarData(i.envioControladoria)], ['Devolução ao Suporte', (i) => formatarData(i.devolucaoSuporte)], ['Dias de trabalho', (i) => i.diasTrabalho],
    ['Situação', (i) => ROTULO_FATURAMENTO[i.situacao]], ['Valor (R$)', (i) => reaisCsv(i.valorCentavos)], ['Faturado (R$)', (i) => reaisCsv(i.faturadoCentavos)], ['Saldo (R$)', (i) => reaisCsv(i.saldoCentavos)], ['Notas', (i) => i.notas.join('/')],
  ]),
  'notas.listar': (c) => listarNotas(c.db, c, c.query, c.query),
  'notas.csv': async (c) => {
    const { itens } = await listarNotas(c.db, c, c.query, TUDO);
    return responderCsv(c, 'nota', 'notas', itens, [
      ['Número', (i) => i.numero], ['Série', (i) => i.serie], ['Tipo', (i) => ROTULO_TIPO_NOTA[i.tipo]], ['Emissão', (i) => formatarData(i.dataEmissao)], ['Situação', (i) => ROTULO_STATUS_NOTA[i.status]], ['Cliente', (i) => i.cliente.nome], ['Escopos', (i) => i.escopos.map((e) => e.codigo).join('/')],
      ...(veValorNota(c) ? [['Valor bruto (R$)', (i: (typeof itens)[number]) => reaisCsv(i.valorBrutoCentavos)] as [string, (i: (typeof itens)[number]) => number | null]] : []),
    ]);
  },
  'notas.obter': (c) => lerNota(c.db, c, c.params.id),
  'notas.criar': (c) => transacao(c.db, async (tx) => {
    const conf = await conferirNota(tx, c.corpo);
    const [n] = await tx.insert(N).values(colunasNota(c.corpo)).returning({ id: N.id });
    await gravarPartes(tx, n!.id, c.corpo);
    const nova = await lerNota(tx, c, n!.id);
    await auditar(tx, c, { acao: 'criar', entidade: 'nota', entidadeId: nova.id, resumo: `Registrou a nota ${nova.numero}`, motivo: conf.motivo, depois: { ...retratoNota(nova), confirmacoes: conf.confirmacoes } });
    return nova;
  }),
  'notas.atualizar': (c) => transacao(c.db, async (tx) => {
    const n = await travarNota(tx, c, c.params.id, c.corpo.versao);
    if (n.status !== 'valida') throw transicaoInvalida('Nota cancelada não pode ser alterada.');
    const antes = await lerNota(tx, c, n.id);
    const conf = await conferirNota(tx, c.corpo, n);
    await tx.update(N).set({ ...colunasNota(c.corpo), versao: n.versao + 1 }).where(eq(N.id, n.id));
    await gravarPartes(tx, n.id, c.corpo);
    const depois = await lerNota(tx, c, n.id);
    const m = mudancas(retratoNota(antes), retratoNota(depois));
    if (m) await auditar(tx, c, { acao: 'alterar', entidade: 'nota', entidadeId: n.id, resumo: `Alterou a nota ${depois.numero}`, motivo: c.corpo.motivo, antes: m.antes, depois: { ...m.depois, confirmacoes: conf.confirmacoes } });
    return depois;
  }),
  'notas.cancelar': (c) => transacao(c.db, async (tx) => {
    const { versao, data, motivo, notaSubstitutaId } = c.corpo;
    const n = await travarNota(tx, c, c.params.id, versao);
    if (n.status !== 'valida') throw transicaoInvalida('Esta nota já está cancelada.');
    if (data < n.dataEmissao) throw regra('O cancelamento não pode ser antes da emissão.', 'data');
    if (notaSubstitutaId) {
      const [s] = await tx.select().from(N).where(eq(N.id, notaSubstitutaId));
      if (!s || s.id === n.id || s.clienteId !== n.clienteId || s.status !== 'valida') throw regra('A nota substituta deve ser outra nota válida do mesmo cliente.', 'notaSubstitutaId');
    }
    // A mesma trava de quem registra nota: o saldo devolvido não é usado duas vezes.
    await tx.select({ id: E.id }).from(E).where(inArray(E.id, tx.select({ id: t.notaEscopos.escopoId }).from(t.notaEscopos).where(eq(t.notaEscopos.notaId, n.id)))).orderBy(E.id).for('update');
    await tx.update(N).set({ status: 'cancelada', canceladaEm: data, canceladaMotivo: motivo, canceladaPor: c.usuario.id, notaSubstitutaId, versao: n.versao + 1 }).where(eq(N.id, n.id));
    await auditar(tx, c, { acao: 'transicao', entidade: 'nota', entidadeId: n.id, resumo: `Cancelou a nota ${n.numero}`, motivo, antes: { status: n.status }, depois: { status: 'cancelada', data, notaSubstitutaId } });
    return lerNota(tx, c, n.id);
  }),
  'notas.anexar': (c) => comArquivo(c.arquivos[0]!, (g) => transacao(c.db, async (tx) => {
    const n = await travarNota(tx, c, c.params.id);
    await tx.update(t.anexos).set({ removidoEm: new Date() }).where(and(eq(t.anexos.notaId, n.id), isNull(t.anexos.removidoEm)));
    await inserirAnexo(tx, g, { notaId: n.id, finalidade: 'nota', enviadoPor: c.usuario.id });
    await auditar(tx, c, { acao: 'alterar', entidade: 'nota', entidadeId: n.id, resumo: `Anexou o arquivo da nota ${n.numero}`, depois: { arquivo: g.nome, sha256: g.sha256 } });
    return lerNota(tx, c, n.id);
  })),

  'despesas.listar': ({ db, query }) => listarDespesas(db, query, query),
  'despesas.csv': async (c) => responderCsv(c, 'despesa', 'despesas', (await listarDespesas(c.db, c.query, TUDO)).itens, [
    ['Data', (i) => formatarData(i.data)], ['OS', (i) => i.os.numero], ['Profissional', (i) => i.profissional.nome], ['Categoria', (i) => ROTULO_CATEGORIA_DESPESA[i.categoria]], ['Valor (R$)', (i) => reaisCsv(i.valorDespesaCentavos)], ['Descrição', (i) => i.descricao], ['Fornecedor', (i) => i.fornecedor], ['CNPJ', (i) => i.fornecedorCnpj],
    ['Documento', (i) => i.documentoNumero], ['Pagamento', (i) => ROTULO_FORMA_PAGAMENTO[i.formaPagamento]], ['Comprovante', (i) => (i.comprovanteId ? 'Sim' : `Não: ${i.justificativaSemComprovante}`)], ['Situação', (i) => ROTULO_SITUACAO_DESPESA[i.situacao]], ['Motivo da recusa', (i) => i.motivoRecusa],
  ]),
  'despesas.aprovar': (c) => decidir(c, 'aprovada', null),
  'despesas.recusar': (c) => decidir(c, 'recusada', c.corpo.motivo),

  'custos.listar': ({ db, query }) => listarCustos(db, query, query),
  'custos.csv': async (c) => responderCsv(c, 'custo', 'custos', (await listarCustos(c.db, c.query, TUDO)).itens, [
    ['Código', (i) => i.escopo.codigo], ['OS', (i) => i.os.numero], ['Cliente', (i) => i.cliente.nome], ['Serviço', (i) => i.servico.nome], ['Término', (i) => formatarData(i.termino)], ['Receita (R$)', (i) => reaisCsv(i.receitaCentavos)], ['Previsto (R$)', (i) => reaisCsv(i.previstoCentavos)],
    ['Realizado (R$)', (i) => (i.incompleto ? 'Custo incompleto' : reaisCsv(i.realizadoCentavos))], ['Margem antes de impostos e custos indiretos (R$)', (i) => reaisCsv(i.margemCentavos)], ['Margem (%)', (i) => formatarBp(i.margemBp)], ['Desvio (R$)', (i) => reaisCsv(i.desvioCentavos)], ['Desvio (%)', (i) => formatarBp(i.desvioBp)],
  ]),
  'custos.obterEscopo': async ({ db, params }) => (await lerCustos(db, [params.id]))[0]!,
  'custos.obterOs': async ({ db, params }): Promise<CustoOs> => {
    const [o] = await db.select({ id: t.ordensServico.id, numero: t.ordensServico.numero }).from(t.ordensServico).where(eq(t.ordensServico.id, params.id));
    if (!o) throw naoEncontrado();
    const linhas = await escoposPorIds(db, (await db.select({ id: E.id }).from(E).where(eq(E.osId, o.id)).orderBy(asc(E.indice), asc(E.mesReferencia), asc(E.codigo))).map((e) => e.id));
    const custos = await carregarCustos(db, linhas.map((l) => l.e.id));
    const escopos = linhas.map((l) => linhaCusto(l, custos.get(l.e.id)!)).filter((x, i) => !linhas[i]!.e.canceladoEm || custos.get(linhas[i]!.e.id)!.lancamentos.length);
    const todos = (v: (number | null)[]) => (!v.length || v.includes(null) ? null : v.reduce<number>((s, x) => s + x!, 0));
    const comPrevisto = escopos.map((e) => e.previstoCentavos).filter((v) => v != null);
    const lancados = escopos.filter((e) => e.incompleto || e.realizadoCentavos != null);
    const incompleto = escopos.some((e) => e.incompleto);
    const conhecido = escopos.reduce((s, e) => s + e.realizadoConhecidoCentavos, 0);
    // Previsto parcial (só alguns escopos) distorceria o desvio: só soma quando todos têm.
    const previsto = comPrevisto.length === escopos.length ? todos(comPrevisto) : null;
    return { ...resumir(todos(escopos.map((e) => e.receitaCentavos)), previsto, { total: incompleto || !lancados.length ? null : conhecido, conhecido, incompleto }), os: { id: o.id, numero: numeroOs(o.numero) }, escopos };
  },
  'custos.salvarLancamentos': (c) => transacao(c.db, async (tx) => {
    const L = t.lancamentosCusto;
    const [e] = await tx.select().from(E).where(eq(E.id, c.params.id)).for('update');
    if (!e) throw naoEncontrado();
    const antes = (await lerCustos(tx, [e.id]))[0]!;
    await exigirVersao(e.custosVersao, c.corpo.versao, async () => antes);
    // Materiais que vieram do campo: mesmo id, agora com preço. Não podem sumir, só ganhar tarifa.
    const doCampo = new Map(antes.lancamentos.filter((l) => l.fase === 'realizado' && l.tipo === 'material' && l.origem === 'campo').map((l) => [l.id, l.atendimentoId!]));
    const meus = new Set([...antes.lancamentos.filter((l) => l.origem === 'digitado').map((l) => l.id), ...doCampo.keys()]);
    const { previstos, materiaisRealizados } = c.corpo;
    const ids = [...previstos, ...materiaisRealizados].flatMap((l) => l.id ?? []);
    if (new Set(ids).size !== ids.length || ids.some((id) => !meus.has(id)) || previstos.some((l) => l.id && doCampo.has(l.id))) throw regra('Um dos lançamentos não é deste escopo ou está repetido.');
    await tx.delete(L).where(and(eq(L.escopoId, e.id), isNull(L.atendimentoId)));
    const enviadosDoCampo = materiaisRealizados.filter((m) => m.id && doCampo.has(m.id));
    if (enviadosDoCampo.length) await tx.delete(L).where(emIds(L.id, enviadosDoCampo.map((m) => m.id!)));
    const valores = [
      ...previstos.map(({ id, ...l }, i) => ({ ...(id && { id }), ...l, escopoId: e.id, fase: 'previsto' as const, ordem: i })),
      ...materiaisRealizados.map(({ id, ...l }, i) => ({ ...(id && { id }), ...l, escopoId: e.id, fase: 'realizado' as const, ordem: i, atendimentoId: (id && doCampo.get(id)) || null })),
    ];
    if (valores.length) await tx.insert(L).values(valores);
    // Preço de material dividido muda também os outros escopos do atendimento.
    const afetados = [e.id, ...antes.rateios.filter((r) => enviadosDoCampo.some((m) => doCampo.get(m.id!) === r.atendimentoId)).flatMap((r) => r.partes.map((p) => p.escopoId))];
    await tx.update(E).set({ custosVersao: sql`${E.custosVersao} + 1` }).where(emIds(E.id, afetados));
    const depois = (await lerCustos(tx, [e.id]))[0]!;
    const so = (x: typeof depois) => ({ lancamentos: x.lancamentos.filter((l) => l.origem === 'digitado' || l.tipo === 'material').map(({ fase, tipo, descricao, quantidade, tarifaCentavos }) => ({ fase, tipo, descricao, quantidade, tarifaCentavos })) });
    const m = mudancas(so(antes), so(depois));
    if (m) await auditar(tx, c, { acao: 'alterar', entidade: 'custo', entidadeId: e.id, resumo: `Alterou os custos do escopo ${e.codigo}`, ...m });
    return depois;
  }),
  'custos.ratear': (c) => transacao(c.db, async (tx) => {
    const [a] = await tx.select().from(t.atendimentos).where(eq(t.atendimentos.id, c.params.id)).for('update');
    if (!a) throw naoEncontrado();
    const partes = await tx.select({ id: t.atendimentoEscopos.escopoId, parteBp: t.atendimentoEscopos.parteBp, codigo: E.codigo }).from(t.atendimentoEscopos).innerJoin(E, eq(E.id, t.atendimentoEscopos.escopoId)).where(eq(t.atendimentoEscopos.atendimentoId, a.id)).orderBy(E.codigo);
    const ids = partes.map((p) => p.id);
    await exigirVersao(a.rateioVersao, c.corpo.versao, () => lerCustos(tx, ids));
    const novas = c.corpo.partes;
    if (novas.length && (novas.length !== ids.length || new Set(novas.map((p) => p.escopoId)).size !== ids.length || novas.some((p) => !ids.includes(p.escopoId)))) throw regra('Informe a parte de todos os escopos do atendimento, sem repetir.', 'partes');
    for (const id of ids) await tx.update(t.atendimentoEscopos).set({ parteBp: novas.find((p) => p.escopoId === id)?.parteBp ?? null }).where(and(eq(t.atendimentoEscopos.atendimentoId, a.id), eq(t.atendimentoEscopos.escopoId, id)));
    await tx.update(t.atendimentos).set({ rateioManual: novas.length > 0, rateioVersao: a.rateioVersao + 1 }).where(eq(t.atendimentos.id, a.id));
    await auditar(tx, c, { acao: 'alterar', entidade: 'custo', entidadeId: a.id, resumo: novas.length ? 'Definiu o rateio de custo do atendimento' : 'Voltou o rateio de custo do atendimento para partes iguais',
      antes: Object.fromEntries(partes.map((p) => [p.codigo, p.parteBp])), depois: Object.fromEntries(partes.map((p) => [p.codigo, novas.find((n) => n.escopoId === p.id)?.parteBp ?? null])) });
    return lerCustos(tx, ids);
  }),
  'custos.listarTarifas': ({ db }) => lerTarifas(db),
  'custos.criarTarifa': (c) => transacao(c.db, async (tx) => {
    const T = t.tarifasCusto;
    const d = c.corpo;
    if (d.profissionalId && !(await tx.select({ id: t.profissionais.id }).from(t.profissionais).where(eq(t.profissionais.id, d.profissionalId))).length) throw regra('Profissional não encontrado.', 'profissionalId');
    if ((await tx.select({ id: T.id }).from(T).where(and(eq(T.tipo, d.tipo), eq(T.vigenciaInicio, d.vigenciaInicio), d.profissionalId ? eq(T.profissionalId, d.profissionalId) : isNull(T.profissionalId)))).length) throw duplicado('Já existe uma tarifa com esta vigência.', 'vigenciaInicio');
    const [n] = await tx.insert(T).values({ ...d, autorId: c.usuario.id }).returning({ id: T.id });
    await preencherTarifas(tx);
    await auditar(tx, c, { acao: 'criar', entidade: 'tarifa', entidadeId: n!.id, resumo: `Cadastrou tarifa de ${d.tipo === 'hora' ? 'hora' : 'km'} a partir de ${formatarData(d.vigenciaInicio)}`, depois: d });
    return (await lerTarifas(tx, eq(T.id, n!.id)))[0]!;
  }),
} satisfies Manipuladores;
