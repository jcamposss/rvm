import { type CodigoIndicador, definicaoIndicador, formatarData, hojeSP, intervaloDoPeriodo, type ItemComposicao, type Mes, mesDe, type MetaVendas, ROTULO_EXCLUSAO, ROTULO_PERIODICIDADE, type VigenciaFaixa } from '@rrvm/shared';
import { and, desc, eq, like } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import type { Contexto, Manipuladores } from '../http/registrar.ts';
import { auditar, exigirVersao, iso, mudancas, type Quem, reaisCsv, regra, responderCsv, simNao, tem, transacao } from '../nucleo/comum.ts';
import { enquantoNaoMuda } from '../nucleo/cache.ts';
import { composicao, painelDoMes, periodosAte, periodoValido, porFaixa, valores } from '../nucleo/indicadores.ts';

const comoCodigo = (c: string) => c as CodigoIndicador;
/** Só automáticos, no período certo. Valor de proposta só para quem lê preços. */
async function itensDaComposicao(c: Quem & { db: Db; params: { codigo: string }; query: Contexto<'indicadores.composicaoCsv'>['query'] }): Promise<ItemComposicao[]> {
  const codigo = comoCodigo(c.params.codigo);
  const def = definicaoIndicador(codigo);
  if (def.origem === 'manual') throw regra('Indicador manual não tem composição.');
  if (!periodoValido(codigo, c.query.periodo)) throw regra(`Este indicador é ${ROTULO_PERIODICIDADE[def.periodicidade].toLowerCase()}.`, 'periodo');
  const itens = await composicao(c.db, codigo, c.query.periodo, c.query.incluidos);
  return tem(c, 'precos:ler') ? itens : itens.map(({ valorCentavos: _v, ...i }) => i);
}
const lerFaixas = async (tx: Db, codigo: CodigoIndicador): Promise<VigenciaFaixa[]> => (await tx.select({ f: t.indicadorFaixas, autor: t.usuarios.nome }).from(t.indicadorFaixas).leftJoin(t.usuarios, eq(t.usuarios.id, t.indicadorFaixas.autorId)).where(eq(t.indicadorFaixas.codigo, codigo)).orderBy(desc(t.indicadorFaixas.vigenciaInicio)))
  .map(({ f, autor }) => ({ vigenciaInicio: f.vigenciaInicio, faixas: f.faixas, aConfirmar: f.aConfirmar, autor: autor ?? 'Sistema', criadoEm: iso(f.criadoEm), motivo: f.motivo }));
async function lerMetas(tx: Db, ano: number): Promise<MetaVendas[]> {
  const linhas = await tx.select({ m: t.metasVendas, autor: t.usuarios.nome }).from(t.metasVendas).innerJoin(t.usuarios, eq(t.usuarios.id, t.metasVendas.autorId)).where(like(t.metasVendas.mes, `${ano}-%`));
  return Array.from({ length: 12 }, (_, i) => {
    const mes = `${ano}-${String(i + 1).padStart(2, '0')}`;
    const x = linhas.find((l) => l.m.mes === mes);
    return { mes, valorCentavos: x?.m.valorCentavos ?? null, versao: x?.m.versao ?? null, autor: x?.autor ?? null };
  });
}
const lerMeta = async (tx: Db, mes: Mes): Promise<MetaVendas> => (await lerMetas(tx, Number(mes.slice(0, 4)))).find((m) => m.mes === mes)!;

export const qualidade = {
  'indicadores.painel': async ({ db, query }) => {
    const mes = query.mes ?? mesDe(hojeSP());
    const indicadores = await painelDoMes(db, mes);
    return { mes, indicadores, porFaixa: porFaixa(indicadores) };
  },
  'indicadores.historico': async ({ db, params, query }) => {
    const codigo = comoCodigo(params.codigo);
    const periodos = periodosAte(codigo, query.ate ?? mesDe(hojeSP()), query.quantidade);
    const pontos = await enquantoNaoMuda(db, `historico:${codigo}:${periodos.join()}`, () => valores(db, periodos.map((periodo) => ({ codigo, periodo }))));
    const L = t.indicadorLancamentos;
    const X = t.indicadorCorrecoes;
    const correcoes = await db.select({ x: X, periodo: L.periodo, autor: t.usuarios.nome }).from(X).innerJoin(L, eq(L.id, X.lancamentoId)).innerJoin(t.usuarios, eq(t.usuarios.id, X.autorId)).where(eq(L.codigo, codigo)).orderBy(desc(X.em)).limit(200);
    return { codigo, pontos: pontos.map(({ periodo, valor, faixa, parcial }) => ({ periodo, valor, faixa, parcial })), correcoes: correcoes.map(({ x, periodo, autor }) => ({ em: iso(x.em), autor, motivo: x.motivo, alteracoes: x.alteracoes, periodo })) };
  },
  'indicadores.composicao': async (c) => {
    const itens = await itensDaComposicao(c);
    const { pagina, porPagina } = c.query;
    return { itens: itens.slice((pagina - 1) * porPagina, pagina * porPagina), total: itens.length, pagina, porPagina };
  },
  'indicadores.composicaoCsv': async (c) => {
    const itens = await itensDaComposicao(c);
    const vendas = c.params.codigo === 'vendas_meta';
    return responderCsv(c, 'indicador', `composicao-${c.params.codigo.replaceAll('_', '-')}-${c.query.periodo}`, itens, [
      ['Código', (i) => i.codigo], ['Cliente', (i) => i.cliente], ['Serviço', (i) => i.servico], ['Data inicial', (i) => formatarData(i.dataInicial)], ['Data final', (i) => formatarData(i.dataFinal)], ['Dias', (i) => i.dias], ['Quantidade', (i) => i.quantidade],
      ...(vendas && tem(c, 'precos:ler') ? [['Valor (R$)', (i: ItemComposicao) => reaisCsv(i.valorCentavos)] as [string, (i: ItemComposicao) => number | null]] : []), ['Entrou no cálculo', (i) => simNao(i.incluido)], ['Motivo da exclusão', (i) => (i.exclusao ? ROTULO_EXCLUSAO[i.exclusao] : '')],
    ]);
  },
  'indicadores.lancar': (c) => transacao(c.db, async (tx) => {
    const codigo = comoCodigo(c.params.codigo);
    const { periodo } = c.params;
    const def = definicaoIndicador(codigo);
    if (def.origem === 'automatico') throw regra('Este indicador é calculado pelo sistema e não aceita lançamento.');
    if (!periodoValido(codigo, periodo)) throw regra(`Este indicador é ${ROTULO_PERIODICIDADE[def.periodicidade].toLowerCase()}. Escolha o período certo.`, 'periodo');
    if (intervaloDoPeriodo(periodo).inicio > hojeSP()) throw regra('O período ainda não começou.', 'periodo');
    const L = t.indicadorLancamentos;
    const { valor, observacao, motivo, versao } = c.corpo;
    const ler = async () => (await valores(tx, [{ codigo, periodo }]))[0]!;
    const [x] = await tx.select().from(L).where(and(eq(L.codigo, codigo), eq(L.periodo, periodo))).for('update');
    if (!x) {
      await exigirVersao(-1, versao ?? -1, ler);
      const [n] = await tx.insert(L).values({ codigo, periodo, valor, observacao, autorId: c.usuario.id }).onConflictDoNothing().returning({ id: L.id });
      if (!n) await exigirVersao(1, -1, ler); // outra pessoa lançou ao mesmo tempo
      await auditar(tx, c, { acao: 'criar', entidade: 'indicador', entidadeId: `${codigo}:${periodo}`, resumo: `Lançou ${def.nome} em ${periodo}`, depois: { valor, observacao } });
      return ler();
    }
    await exigirVersao(x.versao, versao ?? -1, ler);
    if ((motivo?.length ?? 0) < 5) throw regra('Explique a correção.', 'motivo');
    await tx.update(L).set({ valor, observacao, autorId: c.usuario.id, versao: x.versao + 1 }).where(eq(L.id, x.id));
    const numero = (n: number) => n.toLocaleString('pt-BR');
    await tx.insert(t.indicadorCorrecoes).values({ lancamentoId: x.id, autorId: c.usuario.id, motivo: motivo!, alteracoes: [
      ...(x.valor !== valor ? [{ campo: 'valor', rotulo: 'Valor', antes: numero(x.valor), depois: numero(valor) }] : []), ...(x.observacao !== observacao ? [{ campo: 'observacao', rotulo: 'Observação', antes: x.observacao, depois: observacao }] : []),
    ] });
    await auditar(tx, c, { acao: 'alterar', entidade: 'indicador', entidadeId: `${codigo}:${periodo}`, resumo: `Corrigiu ${def.nome} em ${periodo}`, motivo, ...mudancas({ valor: x.valor, observacao: x.observacao }, { valor, observacao }) });
    return ler();
  }),
  'indicadores.faixas': ({ db, params }) => lerFaixas(db, comoCodigo(params.codigo)),
  'indicadores.novaFaixa': (c) => transacao(c.db, async (tx) => {
    const F = t.indicadorFaixas;
    const codigo = comoCodigo(c.params.codigo);
    const { vigenciaInicio, faixas, aConfirmar, motivo } = c.corpo;
    const def = definicaoIndicador(codigo);
    if (faixas.sentido !== def.faixas.sentido) throw regra(def.faixas.sentido === 'menor' ? 'Neste indicador, quanto menor, melhor.' : 'Neste indicador, quanto maior, melhor.', 'faixas.sentido');
    const [x] = await tx.select().from(F).where(and(eq(F.codigo, codigo), eq(F.vigenciaInicio, vigenciaInicio))).for('update');
    const dados = { faixas, aConfirmar, motivo, autorId: c.usuario.id, criadoEm: new Date() };
    await tx.insert(F).values({ codigo, vigenciaInicio, ...dados }).onConflictDoUpdate({ target: [F.codigo, F.vigenciaInicio], set: dados });
    await auditar(tx, c, { acao: x ? 'alterar' : 'criar', entidade: 'indicador', entidadeId: codigo, resumo: `Definiu as faixas de ${def.nome} a partir de ${vigenciaInicio}`, motivo, antes: x ? { faixas: x.faixas, aConfirmar: x.aConfirmar } : null, depois: { vigenciaInicio, faixas, aConfirmar } });
    return lerFaixas(tx, codigo);
  }),
  'metas.listar': ({ db, query }) => lerMetas(db, query.ano),
  'metas.salvar': (c) => transacao(c.db, async (tx) => {
    const M = t.metasVendas;
    const { mes } = c.params;
    const { valorCentavos, motivo, versao } = c.corpo;
    const ler = () => lerMeta(tx, mes);
    const [x] = await tx.select().from(M).where(eq(M.mes, mes)).for('update');
    if (!x) {
      await exigirVersao(-1, versao ?? -1, ler);
      if (!(await tx.insert(M).values({ mes, valorCentavos, autorId: c.usuario.id }).onConflictDoNothing().returning({ mes: M.mes })).length) await exigirVersao(1, -1, ler);
    } else {
      await exigirVersao(x.versao, versao ?? -1, ler);
      if ((motivo?.length ?? 0) < 5) throw regra('Explique por que a meta mudou.', 'motivo');
      await tx.update(M).set({ valorCentavos, autorId: c.usuario.id, versao: x.versao + 1 }).where(eq(M.mes, mes));
    }
    await auditar(tx, c, { acao: x ? 'alterar' : 'criar', entidade: 'meta_vendas', entidadeId: mes, resumo: `Definiu a meta de vendas de ${mes}`, motivo, antes: x ? { valorCentavos: x.valorCentavos } : null, depois: { valorCentavos } });
    return ler();
  }),
} satisfies Manipuladores;
