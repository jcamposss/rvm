import type { GrupoServico } from './enums.ts';
import { type Data, type Periodicidade, diasEntre } from './datas.ts';
import { div } from './dinheiro.ts';

export type Faixa = 'A' | 'B' | 'C' | 'D';
export const ROTULO_FAIXA: Record<Faixa, string> = { A: 'Meta superada', B: 'Aceitável', C: 'Abaixo da meta', D: 'Muito abaixo' };
/** Um limite fecha a faixa: `inclui` diz se o próprio valor pertence a ela (≤/≥) ou não (</>). */
export type Limite = { valor: number; inclui: boolean };
/** menor = quanto menor, melhor. D é sempre o que sobra. null = faixa não usada. */
export type Faixas = { sentido: 'menor' | 'maior'; a: Limite; b: Limite | null; c: Limite | null };

const dentro = (v: number, l: Limite, s: Faixas['sentido']) => (l.inclui && v === l.valor) || (s === 'menor' ? v < l.valor : v > l.valor);
/** Recebe o valor já arredondado a 1 casa, o mesmo da tela. */
export function classificar(valor: number | null, f: Faixas): Faixa | null {
  if (valor == null) return null;
  if (dentro(valor, f.a, f.sentido)) return 'A';
  if (f.b && dentro(valor, f.b, f.sentido)) return 'B';
  if (f.c && dentro(valor, f.c, f.sentido)) return 'C';
  return 'D';
}
/** Cada faixa precisa conter a anterior e ir além dela; assim não há lacuna nem sobreposição. Devolve a mensagem de erro ou null. */
export function validarFaixas(f: Faixas): string | null {
  const usados = [f.a, f.b, f.c].filter((l) => l != null);
  for (let i = 1; i < usados.length; i++) {
    const ant = usados[i - 1]!;
    const at = usados[i]!;
    const alem = f.sentido === 'menor' ? at.valor > ant.valor : at.valor < ant.valor;
    if (!alem && !(at.valor === ant.valor && at.inclui && !ant.inclui)) return 'Cada faixa deve ir além da anterior, na ordem A, B, C';
  }
  return null;
}
export const descreverLimite = (l: Limite | null, s: Faixas['sentido']): string =>
  l ? `${s === 'menor' ? (l.inclui ? '≤' : '<') : l.inclui ? '≥' : '>'} ${l.valor.toLocaleString('pt-BR')}` : '–';

export type Unidade = 'dias' | 'quantidade' | 'percentual' | 'nota';
export type DefinicaoIndicador = {
  codigo: string; nome: string; origem: 'automatico' | 'manual'; periodicidade: Periodicidade; unidade: Unidade;
  faixas: Faixas; aConfirmar: boolean;
};
const menor = (a: number, b: number | null, c: number | null): Faixas =>
  ({ sentido: 'menor', a: { valor: a, inclui: true }, b: b == null ? null : { valor: b, inclui: true }, c: c == null ? null : { valor: c, inclui: true } });
/** Prefixe com '>' para limite exclusivo; número = ≥. */
type L = number | `>${number}`;
const lim = (l: L): Limite => (typeof l === 'number' ? { valor: l, inclui: true } : { valor: Number(l.slice(1)), inclui: false });
const maior = (a: L, b: L, c: L): Faixas => ({ sentido: 'maior', a: lim(a), b: lim(b), c: lim(c) });

const def = <C extends string>(codigo: C, nome: string, origem: 'automatico' | 'manual', periodicidade: Periodicidade, unidade: Unidade, faixas: Faixas) =>
  ({ codigo, nome, origem, periodicidade, unidade, faixas, aConfirmar: true });
/** Valores iniciais (seed). Depois disso valem as faixas do banco, com vigência. Ordem = ordem do painel. */
export const INDICADORES = [
  def('prazo_documentos', 'Prazo de liberação de relatórios/certificados', 'automatico', 'mensal', 'dias', menor(20, 30, 40)),
  def('prazo_eletrica', 'Liberação de escopos Elétrica', 'automatico', 'mensal', 'dias', menor(10, 15, 20)),
  def('prazo_inspecao', 'Liberação de escopos Inspeção', 'automatico', 'mensal', 'dias', menor(10, 15, 20)),
  def('prazo_instrumentacao', 'Liberação de escopos Instrumentação', 'automatico', 'mensal', 'dias', menor(10, 15, 20)),
  def('prazo_suporte', 'Liberação Suporte ao Cliente', 'automatico', 'mensal', 'dias', menor(7, 10, 15)),
  def('certificados_emitidos', 'Certificados emitidos', 'automatico', 'mensal', 'quantidade', maior(401, 400, '>200')),
  def('relatorios_emitidos', 'Relatórios emitidos', 'automatico', 'mensal', 'quantidade', maior(151, 150, '>50')),
  def('clientes_finalizados', 'Clientes finalizados e enviados', 'automatico', 'mensal', 'quantidade', maior(51, 50, '>10')),
  def('laudos_finalizados', 'Laudos finalizados', 'automatico', 'mensal', 'quantidade', maior(301, 300, '>100')),
  def('vendas_meta', 'Vendas sobre a meta', 'automatico', 'mensal', 'percentual', maior('>100', 100, 75)),
  def('nao_conformidades', 'Não conformidades', 'manual', 'mensal', 'quantidade', menor(0, 2, 3)),
  def('absenteismo', 'Absenteísmo', 'manual', 'mensal', 'percentual', menor(1, 2, 3)),
  def('precisao_estoque', 'Precisão de estoque', 'manual', 'mensal', 'percentual', maior(81, 80, '>60')),
  def('saving_compras', 'Saving de compras', 'manual', 'mensal', 'percentual', maior(5, 4, 3)),
  def('satisfacao_clientes', 'Satisfação dos clientes', 'manual', 'trimestral', 'percentual', maior('>95', '>85', '>60')),
  def('avaliacao_fornecedores', 'Avaliação de fornecedores', 'manual', 'mensal', 'nota', maior(9, 7, 6)),
  def('satisfacao_colaborador', 'Satisfação do colaborador', 'manual', 'anual', 'nota', maior(9, 7, 6)),
  def('hoteis_reprovados', 'Hotéis reprovados', 'manual', 'mensal', 'quantidade', menor(0, 1, 2)),
  def('programa_5s', 'Programa 5S', 'manual', 'semestral', 'percentual', maior(81, 80, '>40')),
  def('treinamentos', 'Treinamentos realizados', 'manual', 'anual', 'quantidade', maior(9, 8, 7)),
  def('acidentes', 'Acidentes e incidentes', 'manual', 'trimestral', 'quantidade', menor(0, null, null)),
] as const;
export type CodigoIndicador = (typeof INDICADORES)[number]['codigo'];
export const CODIGOS_INDICADOR = INDICADORES.map((i) => i.codigo) as [CodigoIndicador, ...CodigoIndicador[]];
export const definicaoIndicador = (c: CodigoIndicador): DefinicaoIndicador => INDICADORES.find((i) => i.codigo === c)!;

/** Grupo de serviço de cada prazo por grupo. */
export const GRUPO_DO_PRAZO: Partial<Record<CodigoIndicador, GrupoServico>> = {
  prazo_eletrica: 'eletrica', prazo_inspecao: 'inspecao', prazo_instrumentacao: 'instrumentacao',
};

/** numerador ÷ denominador com 1 casa; null se não há dados. */
export const razao1Casa = (numerador: number, denominador: number): number | null =>
  denominador === 0 ? null : div(numerador * 10, denominador) / 10;
export const mediaDias = (dias: number[]): number | null => razao1Casa(dias.reduce((a, b) => a + b, 0), dias.length);
export const vendasSobreMeta = (vendasCentavos: number, metaCentavos: number | null): number | null =>
  metaCentavos ? razao1Casa(vendasCentavos * 100, metaCentavos) : null;

export type MotivoExclusao = 'cancelado' | 'sem_previsto' | 'sem_data' | 'datas_invertidas';
export const ROTULO_EXCLUSAO: Record<MotivoExclusao, string> = {
  cancelado: 'Escopo cancelado', sem_previsto: 'Sem documento previsto', sem_data: 'Falta uma das datas', datas_invertidas: 'Data final antes da inicial',
};
/** Filtro dos prazos (seção 5). Quem lista o período já escolheu os escopos pela data final; "sem_data" é data inicial vazia. */
export function avaliarPrazo(e: { cancelado: boolean; previsto: number | null; inicial: Data | null; final: Data | null }):
  { dias: number } | { exclusao: MotivoExclusao } {
  if (e.cancelado) return { exclusao: 'cancelado' };
  if (!e.previsto) return { exclusao: 'sem_previsto' };
  if (!e.inicial || !e.final) return { exclusao: 'sem_data' };
  const dias = diasEntre(e.inicial, e.final);
  return dias < 0 ? { exclusao: 'datas_invertidas' } : { dias };
}
