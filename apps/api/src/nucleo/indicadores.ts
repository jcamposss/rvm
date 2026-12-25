import {
  avaliarPrazo, type ChavePeriodo, classificar, CODIGOS_INDICADOR, type CodigoIndicador, type Data, dataSP, definicaoIndicador, type Faixas, GRUPO_DO_PRAZO, hojeSP, INDICADORES, intervaloDoPeriodo, type ItemComposicao, mediaDias, type Mes, mesDe, type MotivoExclusao, periodicidadeDaChave, periodoDoMes, somarMeses, ultimoDia, type ValorIndicador, vendasSobreMeta,
} from '@rrvm/shared';
import { and, asc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { dataEntre, instanteEntre, iso } from './comum.ts';
import { enquantoNaoMuda } from './cache.ts';
import { C, E } from './escopos.ts';

/**
 * Os 10 indicadores automáticos (docs/02, seção 5). O valor sai SEMPRE da lista de composição, que é a mesma mostrada na tela:
 * por isso a lista reproduz o valor. Tudo é carregado uma vez para o intervalo e separado por mês.
 */
type Item = ItemComposicao & { mes: Mes };
type Dados = { itens: Map<CodigoIndicador, Item[]>; /** Meses com documento liberado ou enviado, de qualquer tipo. */ mesesComDocumento: Set<Mes>; metas: Map<Mes, number>; complementar: Map<Mes, number[]> };
const PRAZOS = ['prazo_documentos', 'prazo_eletrica', 'prazo_inspecao', 'prazo_instrumentacao', 'prazo_suporte'] as const;
const CONTAGENS: readonly CodigoIndicador[] = ['certificados_emitidos', 'relatorios_emitidos', 'clientes_finalizados', 'laudos_finalizados'];

export async function carregar(tx: Db, de: Data, ate: Data, codigos: readonly CodigoIndicador[]): Promise<Dados> {
  const itens = new Map<CodigoIndicador, Item[]>(codigos.map((c) => [c, []]));
  const quer = (c: CodigoIndicador) => itens.has(c);
  const dentro = (d: Data | null): d is Data => d != null && d >= de && d <= ate;
  const por = (c: CodigoIndicador, i: Omit<Item, 'mes'>) => itens.get(c)?.push({ ...i, mes: mesDe(i.dataFinal!) });
  const complementar = new Map<Mes, number[]>();

  if (PRAZOS.some(quer) || quer('clientes_finalizados')) {
    // Só as colunas da conta e só as datas dos indicadores pedidos: em 12 meses são quase todos os escopos.
    const linhas = await tx.select({
      e: { id: E.id, codigo: E.codigo, grupo: E.grupo, canceladoEm: E.canceladoEm, dataLiberacao: E.dataLiberacao, envioControladoria: E.envioControladoria },
      calc: { previsto: C.previsto, termino: C.termino, envioCliente: C.envioCliente, statusSuporte: C.statusSuporte }, cliente: { nome: t.clientes.razaoSocial }, servico: { nome: t.servicos.nome },
    }).from(E).innerJoin(C, eq(C.escopoId, E.id)).innerJoin(t.ordensServico, eq(t.ordensServico.id, E.osId)).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId)).innerJoin(t.servicos, eq(t.servicos.id, E.servicoId))
      .where(or(PRAZOS.some((c) => GRUPO_DO_PRAZO[c] && quer(c)) ? dataEntre(E.dataLiberacao, de, ate) : undefined, quer('prazo_suporte') ? dataEntre(E.envioControladoria, de, ate) : undefined,
        quer('prazo_documentos') || quer('prazo_suporte') || quer('clientes_finalizados') ? dataEntre(C.envioCliente, de, ate) : undefined));
    type LinhaEscopo = (typeof linhas)[number];
    const base = (l: LinhaEscopo) => ({ tipo: 'escopo' as const, id: l.e.id, codigo: l.e.codigo, escopoId: l.e.id, cliente: l.cliente.nome, servico: l.servico.nome });
    const prazo = (l: LinhaEscopo, inicial: Data | null, final: Data) => {
      const r = avaliarPrazo({ cancelado: l.e.canceladoEm != null, previsto: l.calc.previsto, inicial, final });
      return 'dias' in r ? { dias: r.dias, incluido: true, exclusao: null } : { dias: null, incluido: false, exclusao: r.exclusao };
    };
    for (const l of linhas) {
      const { e, calc: c } = l;
      const item = (codigo: CodigoIndicador, inicial: Data | null, final: Data) => por(codigo, { ...base(l), dataInicial: inicial, dataFinal: final, quantidade: null, ...prazo(l, inicial, final) });
      if (dentro(c.envioCliente)) {
        item('prazo_documentos', c.termino, c.envioCliente);
        const p = avaliarPrazo({ cancelado: e.canceladoEm != null, previsto: c.previsto, inicial: e.dataLiberacao, final: c.envioCliente });
        if ('dias' in p) complementar.set(mesDe(c.envioCliente), [...(complementar.get(mesDe(c.envioCliente)) ?? []), p.dias]);
        if (c.previsto && (c.statusSuporte === 'finalizado' || e.canceladoEm)) por('clientes_finalizados', { ...base(l), dataInicial: null, dataFinal: c.envioCliente, dias: null, quantidade: 1, incluido: !e.canceladoEm, exclusao: e.canceladoEm ? 'cancelado' : null });
      }
      if (dentro(e.dataLiberacao)) for (const codigo of PRAZOS) if (GRUPO_DO_PRAZO[codigo] === e.grupo) item(codigo, c.termino, e.dataLiberacao);
      if (dentro(e.envioControladoria)) item('prazo_suporte', e.dataLiberacao, e.envioControladoria);
    }
  }
  const mesesComDocumento = new Set<Mes>();
  if (CONTAGENS.some(quer)) {
    const D = t.documentos;
    const docs = await tx.select({ d: { id: D.id, tipo: D.tipo, quantidade: D.quantidade, estado: D.estado, liberacaoTecnicaEm: D.liberacaoTecnicaEm, liberadoEm: D.liberadoEm, enviadoClienteEm: D.enviadoClienteEm }, escopoId: E.id, codigo: E.codigo, cancelado: sql<boolean>`${E.canceladoEm} is not null`, cliente: t.clientes.razaoSocial, servico: t.servicos.nome }).from(D)
      .innerJoin(E, eq(E.id, D.escopoId)).innerJoin(t.ordensServico, eq(t.ordensServico.id, E.osId)).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId)).innerJoin(t.servicos, eq(t.servicos.id, E.servicoId))
      .where(and(ne(D.estado, 'em_elaboracao'), or(dataEntre(D.liberacaoTecnicaEm, de, ate), dataEntre(D.liberadoEm, de, ate), dataEntre(D.enviadoClienteEm, de, ate))));
    for (const { d, escopoId, codigo, cancelado, cliente, servico } of docs) {
      const fora = cancelado || d.estado === 'cancelado';
      if (!fora) for (const x of [d.liberacaoTecnicaEm, d.liberadoEm, d.enviadoClienteEm]) if (dentro(x)) mesesComDocumento.add(mesDe(x));
      const item = (c: CodigoIndicador, dataFinal: Data) => por(c, { tipo: 'documento', id: d.id, codigo, escopoId, cliente, servico, dataInicial: null, dataFinal, dias: null, quantidade: d.quantidade, incluido: !fora, exclusao: fora ? 'cancelado' : null });
      if (dentro(d.liberacaoTecnicaEm) && d.tipo === 'certificado') item('certificados_emitidos', d.liberacaoTecnicaEm);
      if (dentro(d.liberacaoTecnicaEm) && d.tipo === 'relatorio') item('relatorios_emitidos', d.liberacaoTecnicaEm);
      if (dentro(d.liberadoEm) && d.tipo !== 'art') item('laudos_finalizados', d.liberadoEm);
    }
  }
  const metas = new Map<Mes, number>();
  if (quer('vendas_meta')) {
    const P = t.propostas;
    for (const m of await tx.select({ mes: t.metasVendas.mes, v: t.metasVendas.valorCentavos }).from(t.metasVendas).where(and(sql`${t.metasVendas.mes} >= ${mesDe(de)}`, sql`${t.metasVendas.mes} <= ${mesDe(ate)}`))) metas.set(m.mes, m.v);
    for (const { p, cliente } of await tx.select({ p: { id: P.id, numero: P.numero, estado: P.estado, decididaEm: P.decididaEm, total: P.totalCentavos }, cliente: t.clientes.razaoSocial }).from(P).innerJoin(t.clientes, eq(t.clientes.id, P.clienteId)).where(and(inArray(P.estado, ['aprovada', 'cancelada']), instanteEntre(P.decididaEm, de, ate))))
      por('vendas_meta', { tipo: 'proposta', id: p.id, codigo: String(p.numero), escopoId: null, cliente, servico: null, dataInicial: null, dataFinal: dataSP(p.decididaEm!), dias: null, quantidade: null, valorCentavos: p.total, incluido: p.estado === 'aprovada', exclusao: p.estado === 'aprovada' ? null : 'cancelado' });
  }
  return { itens, mesesComDocumento, metas, complementar };
}
/** O valor do mês, a partir só dos itens incluídos. */
function valorDoMes(codigo: CodigoIndicador, mes: Mes, d: Dados): number | null {
  const dentro = d.itens.get(codigo)!.filter((i) => i.mes === mes && i.incluido);
  if (codigo === 'vendas_meta') return vendasSobreMeta(dentro.reduce((s, i) => s + i.valorCentavos!, 0), d.metas.get(mes) ?? null);
  if (CONTAGENS.includes(codigo)) return d.mesesComDocumento.has(mes) ? dentro.reduce((s, i) => s + i.quantidade!, 0) : null;
  return mediaDias(dentro.map((i) => i.dias!));
}

export type Vigencias = Map<CodigoIndicador, { mes: Mes; faixas: Faixas; aConfirmar: boolean }[]>;
export async function carregarVigencias(tx: Db, codigos: readonly CodigoIndicador[] = CODIGOS_INDICADOR): Promise<Vigencias> {
  const F = t.indicadorFaixas;
  const m: Vigencias = new Map();
  for (const f of await tx.select().from(F).where(inArray(F.codigo, [...codigos])).orderBy(asc(F.vigenciaInicio))) m.set(f.codigo, [...(m.get(f.codigo) ?? []), { mes: f.vigenciaInicio, faixas: f.faixas, aConfirmar: f.aConfirmar }]);
  return m;
}
/** A maior vigência até o último mês do período; assim, meses passados mantêm a faixa da época. */
function vigente(v: Vigencias, codigo: CodigoIndicador, fim: Data): { faixas: Faixas; aConfirmar: boolean } {
  return v.get(codigo)?.filter((f) => f.mes <= mesDe(fim)).at(-1) ?? definicaoIndicador(codigo);
}

/** Um ou mais períodos de vários indicadores, com um número fixo de consultas. */
export async function valores(tx: Db, pedidos: { codigo: CodigoIndicador; periodo: ChavePeriodo }[]): Promise<ValorIndicador[]> {
  const hoje = hojeSP();
  const autos = pedidos.filter((p) => definicaoIndicador(p.codigo).origem === 'automatico');
  const manuais = pedidos.filter((p) => definicaoIndicador(p.codigo).origem === 'manual');
  const meses = autos.map((p) => p.periodo).sort();
  const dados = autos.length ? await carregar(tx, `${meses[0]}-01`, ultimoDia(meses.at(-1)!), [...new Set(autos.map((p) => p.codigo))]) : null;
  const L = t.indicadorLancamentos;
  const lancados = manuais.length ? await tx.select({ l: L, autor: t.usuarios.nome }).from(L).innerJoin(t.usuarios, eq(t.usuarios.id, L.autorId)).where(and(inArray(L.codigo, [...new Set(manuais.map((p) => p.codigo))]), inArray(L.periodo, [...new Set(manuais.map((p) => p.periodo))]))) : [];
  const vigencias = await carregarVigencias(tx, [...new Set(pedidos.map((p) => p.codigo))]);
  return pedidos.map(({ codigo, periodo }): ValorIndicador => {
    const def = definicaoIndicador(codigo);
    const { inicio, fim } = intervaloDoPeriodo(periodo);
    const faixa = vigente(vigencias, codigo, fim);
    const comum = { codigo, nome: def.nome, origem: def.origem, periodicidade: def.periodicidade, unidade: def.unidade, periodo, inicio, fim, parcial: inicio <= hoje && fim >= hoje, faixas: faixa.faixas, aConfirmar: faixa.aConfirmar };
    if (def.origem === 'manual') {
      const x = lancados.find((l) => l.l.codigo === codigo && l.l.periodo === periodo);
      const valor = x?.l.valor ?? null;
      return { ...comum, valor, faixa: classificar(valor, faixa.faixas), considerados: null, excluidos: [], complementar: null, lancamento: x ? { observacao: x.l.observacao, autor: x.autor, em: iso(x.l.atualizadoEm), versao: x.l.versao } : null };
    }
    const itens = dados!.itens.get(codigo)!.filter((i) => i.mes === periodo);
    const fora = new Map<MotivoExclusao, number>();
    for (const i of itens) if (i.exclusao) fora.set(i.exclusao, (fora.get(i.exclusao) ?? 0) + 1);
    const valor = valorDoMes(codigo, periodo, dados!);
    return {
      ...comum, valor, faixa: classificar(valor, faixa.faixas), considerados: itens.filter((i) => i.incluido).length, excluidos: [...fora].map(([motivo, total]) => ({ motivo, total })), lancamento: null,
      complementar: codigo === 'prazo_suporte' ? { nome: 'Até o envio ao cliente', valor: mediaDias(dados!.complementar.get(periodo) ?? []) } : null,
    };
  });
}
/** Só leitura, fora de transação: usa o cache. */
export const painelDoMes = (db: Db, mes: Mes): Promise<ValorIndicador[]> => enquantoNaoMuda(db, `painelDoMes:${mes}`, () => valores(db, INDICADORES.map((i) => ({ codigo: i.codigo, periodo: periodoDoMes(mes, i.periodicidade) }))));
export const porFaixa = (v: Pick<ValorIndicador, 'faixa'>[]) => {
  const n = { A: 0, B: 0, C: 0, D: 0, sem_dados: 0 };
  for (const i of v) n[i.faixa ?? 'sem_dados']++;
  return n;
};
/** Do mais antigo ao mais novo, terminando no período que contém `ate`. */
export function periodosAte(codigo: CodigoIndicador, ate: Mes, quantidade: number): ChavePeriodo[] {
  const { periodicidade } = definicaoIndicador(codigo);
  const passo = { mensal: 1, trimestral: 3, semestral: 6, anual: 12 }[periodicidade];
  return Array.from({ length: quantidade }, (_, i) => periodoDoMes(somarMeses(ate, -passo * (quantidade - 1 - i)), periodicidade));
}
export async function composicao(tx: Db, codigo: CodigoIndicador, mes: ChavePeriodo, incluidos?: boolean): Promise<ItemComposicao[]> {
  const { itens } = await carregar(tx, `${mes}-01`, ultimoDia(mes), [codigo]);
  return itens.get(codigo)!.filter((i) => incluidos === undefined || i.incluido === incluidos).map(({ mes: _m, ...i }) => i)
    .sort((a, b) => (a.dataFinal !== b.dataFinal ? (a.dataFinal! < b.dataFinal! ? 1 : -1) : a.codigo !== b.codigo ? (a.codigo < b.codigo ? -1 : 1) : a.id < b.id ? -1 : 1));
}
export const periodoValido = (codigo: CodigoIndicador, periodo: ChavePeriodo): boolean => periodicidadeDaChave(periodo) === definicaoIndicador(codigo).periodicidade;
