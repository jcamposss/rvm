import {
  type Aviso, custoLancamento, type CustoEscopo, type CustoLista, type Data, dataSP, desvio, div, formatarData, type LancamentoCustoDetalhe, margem, numeroOs, ratear, type RegistroCampo, type ResumoCusto, ROTULO_CATEGORIA_DESPESA, type TipoCusto,
} from '@rrvm/shared';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { Contexto } from '../http/registrar.ts';
import { agrupar, type Corte, dataEntre, emIds, ordem } from './comum.ts';
import { enquantoNaoMuda } from './cache.ts';
import { buscaEscopo, C, E, escoposPorIds, type LinhaEscopo, paginarEscopos } from './escopos.ts';

/** Partes iguais em Bp, na ordem do código, ou as definidas à mão. A soma é sempre 10.000. */
const iguais = (l: { parteBp: number | null }[]): boolean => l.some((x) => x.parteBp == null);
const partesDe = (l: { parteBp: number | null }[]): number[] => (iguais(l) ? ratear(10_000, l.map(() => 1)) : l.map((x) => x.parteBp!));
type Origem = { id: string; tipo: TipoCusto; descricao: string; quantidade: number; tarifaCentavos: number | null; data: Data | null; origem: 'digitado' | 'campo'; pendente: boolean };
export type CustosDoEscopo = { lancamentos: LancamentoCustoDetalhe[]; rateios: CustoEscopo['rateios'] };

/**
 * Lançamentos de vários escopos em um número fixo de consultas. Custo de atendimento que cobre vários escopos é dividido com ratear():
 * a soma das partes é igual ao lançamento inteiro.
 */
export async function carregarCustos(tx: Db, ids: string[]): Promise<Map<string, CustosDoEscopo>> {
  const saida = new Map<string, CustosDoEscopo>(ids.map((id) => [id, { lancamentos: [], rateios: [] }]));
  if (!ids.length) return saida;
  const AE = t.atendimentoEscopos;
  const L = t.lancamentosCusto;
  const vinculos = await tx.select({ atendimentoId: AE.atendimentoId, escopoId: AE.escopoId, codigo: E.codigo, parteBp: AE.parteBp, manual: t.atendimentos.rateioManual, versao: t.atendimentos.rateioVersao }).from(AE).innerJoin(E, eq(E.id, AE.escopoId)).innerJoin(t.atendimentos, eq(t.atendimentos.id, AE.atendimentoId))
    .where(and(sql`${AE.atendimentoId} in (select x.atendimento_id from atendimento_escopos x where ${emIds(sql`x.escopo_id`, ids)})`, ne(t.atendimentos.estado, 'cancelado'))).orderBy(E.codigo, E.id);
  const porAtendimento = agrupar(vinculos, (v) => v.atendimentoId);
  const ats = [...porAtendimento.keys()];
  const doAtendimento = new Map<string, Origem[]>(ats.map((a) => [a, []]));
  const digitados = await tx.select().from(L).where(ats.length ? sql`(${emIds(L.escopoId, ids)} or ${emIds(L.atendimentoId, ats)})` : emIds(L.escopoId, ids)).orderBy(asc(L.fase), asc(L.ordem), L.id);
  if (ats.length) {
    const quem = { at: t.apontamentos.atendimentoId, nome: t.profissionais.nome };
    for (const h of await tx.select({ h: t.apontamentoHoras, ...quem }).from(t.apontamentoHoras).innerJoin(t.apontamentos, eq(t.apontamentos.id, t.apontamentoHoras.apontamentoId)).innerJoin(t.profissionais, eq(t.profissionais.id, t.apontamentos.profissionalId)).where(emIds(t.apontamentos.atendimentoId, ats)).orderBy(asc(t.apontamentoHoras.inicio)))
      doAtendimento.get(h.at)!.push({ id: h.h.id, tipo: 'hora', descricao: h.nome, quantidade: div(h.h.fim.getTime() - h.h.inicio.getTime(), 60_000), tarifaCentavos: h.h.tarifaCentavos, data: dataSP(h.h.inicio), origem: 'campo', pendente: false });
    for (const d of await tx.select({ d: t.deslocamentos, ...quem }).from(t.deslocamentos).innerJoin(t.apontamentos, eq(t.apontamentos.id, t.deslocamentos.apontamentoId)).innerJoin(t.profissionais, eq(t.profissionais.id, t.apontamentos.profissionalId)).where(emIds(t.apontamentos.atendimentoId, ats)).orderBy(asc(t.deslocamentos.data)))
      doAtendimento.get(d.at)!.push({ id: d.d.id, tipo: 'km', descricao: `Deslocamento de ${d.nome}`, quantidade: d.d.kmFinalMetros - d.d.kmInicialMetros, tarifaCentavos: d.d.tarifaCentavos, data: d.d.data, origem: 'campo', pendente: false });
    for (const g of await tx.select({ g: t.despesas, ...quem }).from(t.despesas).innerJoin(t.apontamentos, eq(t.apontamentos.id, t.despesas.apontamentoId)).innerJoin(t.profissionais, eq(t.profissionais.id, t.apontamentos.profissionalId)).where(and(emIds(t.apontamentos.atendimentoId, ats), ne(t.despesas.situacao, 'recusada'))).orderBy(asc(t.despesas.data)))
      doAtendimento.get(g.at)!.push({ id: g.g.id, tipo: 'despesa', descricao: `${ROTULO_CATEGORIA_DESPESA[g.g.categoria]}: ${g.nome}`, quantidade: 1, tarifaCentavos: g.g.valorCentavos, data: g.g.data, origem: 'campo', pendente: g.g.situacao === 'pendente' });
    const comPreco = new Map(digitados.filter((d) => d.atendimentoId).map((d) => [d.id, d]));
    const usados = await tx.select({ at: t.registrosCampo.atendimentoId, materiais: sql<RegistroCampo['materiaisUsados']>`coalesce(${t.registrosCampo.registro} -> 'materiaisUsados', '[]'::jsonb)` }).from(t.registrosCampo).where(and(emIds(t.registrosCampo.atendimentoId, ats), sql`jsonb_array_length(coalesce(${t.registrosCampo.registro} -> 'materiaisUsados', '[]'::jsonb)) > 0`));
    for (const u of usados) for (const m of u.materiais) if (!comPreco.has(m.id)) doAtendimento.get(u.at)!.push({ id: m.id, tipo: 'material', descricao: `${m.descricao} (${m.unidade})`, quantidade: m.quantidadeMilesimos, tarifaCentavos: null, data: null, origem: 'campo', pendente: false });
    for (const d of comPreco.values()) doAtendimento.get(d.atendimentoId!)?.push({ id: d.id, tipo: 'material', descricao: d.descricao, quantidade: d.quantidade, tarifaCentavos: d.tarifaCentavos, data: d.data, origem: 'campo', pendente: false });
  }
  for (const [atendimentoId, partes] of porAtendimento) {
    const bp = partesDe(partes);
    // Dividir o dinheiro por 1/n, não por 33,34% / 33,33%: em valor alto a diferença aparece.
    const pesos = iguais(partes) ? partes.map(() => 1) : bp;
    const rateio = { atendimentoId, versao: partes[0]!.versao, manual: partes[0]!.manual, partes: partes.map((p, i) => ({ escopoId: p.escopoId, codigo: p.codigo, parteBp: bp[i]! })) };
    for (const [i, p] of partes.entries()) {
      const alvo = saida.get(p.escopoId);
      if (!alvo) continue;
      alvo.rateios.push(rateio);
      for (const l of doAtendimento.get(atendimentoId)!) {
        const inteiro = custoLancamento(l);
        alvo.lancamentos.push({ ...l, fase: 'realizado', atendimentoId, parteBp: bp[i]!, valorCentavos: inteiro == null ? null : ratear(inteiro, pesos)[i]! });
      }
    }
  }
  for (const d of digitados) if (!d.atendimentoId) saida.get(d.escopoId)?.lancamentos.push({ id: d.id, fase: d.fase, tipo: d.tipo, descricao: d.descricao, quantidade: d.quantidade, tarifaCentavos: d.tarifaCentavos, valorCentavos: custoLancamento(d), data: d.data, origem: 'digitado', atendimentoId: null, parteBp: 10_000, pendente: false });
  return saida;
}

/** null quando não há lançamento (sem dados) ou falta tarifa (incompleto); nunca zero no lugar de "não sei". */
function somar(l: LancamentoCustoDetalhe[]): { total: number | null; conhecido: number; incompleto: boolean } {
  const conhecido = l.reduce((s, x) => s + (x.valorCentavos ?? 0), 0);
  const incompleto = l.some((x) => x.valorCentavos == null);
  return { total: !l.length || incompleto ? null : conhecido, conhecido, incompleto };
}
export function resumir(receitaCentavos: number | null, previstoCentavos: number | null, r: { total: number | null; conhecido: number; incompleto: boolean }): ResumoCusto {
  const mp = margem(receitaCentavos, previstoCentavos);
  const m = margem(receitaCentavos, r.total);
  const d = desvio(previstoCentavos, r.total);
  return { receitaCentavos, previstoCentavos, realizadoCentavos: r.total, realizadoConhecidoCentavos: r.conhecido, incompleto: r.incompleto, margemPrevistaCentavos: mp.centavos, margemPrevistaBp: mp.bp, margemCentavos: m.centavos, margemBp: m.bp, desvioCentavos: d.centavos, desvioBp: d.bp };
}
type LinhaDoCusto = { e: Pick<LinhaEscopo['e'], 'id' | 'codigo' | 'canceladoEm' | 'valorCentavos'>; os: Pick<LinhaEscopo['os'], 'id' | 'numero'>; cliente: LinhaEscopo['cliente']; servico: LinhaEscopo['servico']; calc: Pick<LinhaEscopo['calc'], 'termino'> };
export function linhaCusto(l: LinhaDoCusto, c: CustosDoEscopo): CustoLista {
  const previsto = somar(c.lancamentos.filter((x) => x.fase === 'previsto'));
  // Cancelado não gera receita, mas o custo já lançado continua no comparativo (B3).
  const resumo = resumir(l.e.canceladoEm ? 0 : l.e.valorCentavos, previsto.total, somar(c.lancamentos.filter((x) => x.fase === 'realizado')));
  return { ...resumo, escopo: { id: l.e.id, codigo: l.e.codigo }, os: { id: l.os.id, numero: numeroOs(l.os.numero) }, cliente: l.cliente, servico: l.servico, termino: l.calc.termino };
}
export async function listarCustos(tx: Db, f: Contexto<'custos.csv'>['query'], corte: Corte) {
  const filtro = and(eq(C.futuro, false), sql`(${E.canceladoEm} is null or exists (select 1 from lancamentos_custo x where x.escopo_id = ${E.id}) or exists (select 1 from atendimento_escopos x join apontamentos p on p.atendimento_id = x.atendimento_id where x.escopo_id = ${E.id}))`,
    f.clienteId ? eq(t.ordensServico.clienteId, f.clienteId) : undefined, dataEntre(C.termino, f.de, f.ate), f.q ? buscaEscopo(f.q) : undefined);
  const montar = async (ls: LinhaDoCusto[]) => { const c = await carregarCustos(tx, ls.map((l) => l.e.id)); return ls.map((l) => linhaCusto(l, c.get(l.e.id)!)); };
  if (f.ordenar !== 'desvio' && f.incompleto === undefined) {
    const col = { codigo: E.codigo, cliente: t.clientes.razaoBusca, termino: C.termino }[f.ordenar as 'codigo']!;
    return paginarEscopos(tx, corte, filtro, ordem(col, f.direcao), montar);
  }
  // Desvio e "incompleto" só existem depois da conta; a conta é a do shared, então o filtro é feito aqui, com tudo em memória.
  const col = f.ordenar === 'cliente' ? t.clientes.razaoBusca : f.ordenar === 'codigo' ? E.codigo : C.termino;
  const { pagina: _p, porPagina: _q, ...filtros } = f as typeof f & Partial<Corte>;
  const todos = await enquantoNaoMuda(tx, `custos:${JSON.stringify(filtros)}`, async () => {
    let todos = await montar(await tx.select({ e: { id: E.id, codigo: E.codigo, canceladoEm: E.canceladoEm, valorCentavos: E.valorCentavos }, os: { id: t.ordensServico.id, numero: t.ordensServico.numero }, cliente: { id: t.clientes.id, nome: t.clientes.razaoSocial }, servico: { id: t.servicos.id, nome: t.servicos.nome }, calc: { termino: C.termino } })
      .from(E).innerJoin(C, eq(C.escopoId, E.id)).innerJoin(t.ordensServico, eq(t.ordensServico.id, E.osId)).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId)).innerJoin(t.servicos, eq(t.servicos.id, E.servicoId)).where(filtro).orderBy(ordem(col, f.direcao), E.id));
    if (f.incompleto !== undefined) todos = todos.filter((x) => x.incompleto === f.incompleto);
    if (f.ordenar === 'desvio') todos.sort((a, b) => (a.desvioCentavos == null ? (b.desvioCentavos == null ? 0 : 1) : b.desvioCentavos == null ? -1 : (a.desvioCentavos - b.desvioCentavos) * (f.direcao === 'asc' ? 1 : -1)));
    return todos;
  });
  const inicio = (corte.pagina - 1) * corte.porPagina;
  return { itens: todos.slice(inicio, inicio + corte.porPagina), total: todos.length, pagina: corte.pagina, porPagina: corte.porPagina };
}
export async function lerCustos(tx: Db, ids: string[]): Promise<CustoEscopo[]> {
  const linhas = (await escoposPorIds(tx, ids)).sort((a, b) => (a.e.codigo < b.e.codigo ? -1 : 1));
  if (!linhas.length) throw naoEncontrado();
  const custos = await carregarCustos(tx, ids);
  return linhas.map((l) => {
    const c = custos.get(l.e.id)!;
    const avisos: Aviso[] = [];
    if (c.lancamentos.some((x) => x.fase === 'realizado' && x.valorCentavos == null)) {
      const faltam = [...new Set(c.lancamentos.filter((x) => x.valorCentavos == null && x.fase === 'realizado').map((x) => `${x.descricao}${x.data ? ` em ${formatarData(x.data)}` : ''}`))];
      avisos.push({ codigo: 'custo_incompleto', mensagem: `Falta tarifa ou preço: ${faltam.slice(0, 5).join('; ')}${faltam.length > 5 ? '…' : ''}.` });
    }
    if (c.lancamentos.some((x) => x.tipo === 'km' && x.fase === 'realizado') && c.lancamentos.some((x) => x.tipo === 'despesa' && x.descricao.startsWith(ROTULO_CATEGORIA_DESPESA.combustivel))) avisos.push({ codigo: 'km_e_combustivel', mensagem: 'Há km e combustível: o mesmo gasto pode contar duas vezes.' });
    return { ...linhaCusto(l, c), lancamentos: c.lancamentos, rateios: c.rateios, avisos, versao: l.e.custosVersao };
  });
}
