import type { SituacaoFaturamento, TipoCusto } from './enums.ts';
import { div, mulDiv } from './dinheiro.ts';

/**
 * Quantidade inteira: hora = minutos; km = metros; material = milésimos da unidade; despesa = 1.
 * Tarifa em centavos: por hora, por km, por unidade; na despesa é o próprio valor.
 */
export type LancamentoCusto = { tipo: TipoCusto; quantidade: number; tarifaCentavos: number | null };
const DIVISOR: Record<TipoCusto, number> = { hora: 60, km: 1000, material: 1000, despesa: 1 };

/** null = sem tarifa cadastrada; nunca vale zero. */
export const custoLancamento = (l: LancamentoCusto): number | null =>
  l.tarifaCentavos == null ? null : mulDiv(l.quantidade, l.tarifaCentavos, DIVISOR[l.tipo]);

export type TotalCusto = { conhecidoCentavos: number; incompleto: boolean; /** null se incompleto */ totalCentavos: number | null };
export function somarCustos(lancamentos: LancamentoCusto[]): TotalCusto {
  const valores = lancamentos.map(custoLancamento);
  const conhecido = valores.reduce<number>((s, v) => s + (v ?? 0), 0);
  const incompleto = valores.includes(null);
  return { conhecidoCentavos: conhecido, incompleto, totalCentavos: incompleto ? null : conhecido };
}

/** Margem antes de impostos e custos indiretos. Não é lucro. */
export function margem(receita: number | null, custo: number | null): { centavos: number | null; bp: number | null } {
  if (receita == null || custo == null) return { centavos: null, bp: null };
  const m = receita - custo;
  return { centavos: m, bp: receita === 0 ? null : div(m * 10_000, receita) };
}
/** Positivo = custou mais que o previsto. */
export function desvio(previsto: number | null, realizado: number | null): { centavos: number | null; bp: number | null } {
  if (previsto == null || realizado == null) return { centavos: null, bp: null };
  const d = realizado - previsto;
  return { centavos: d, bp: previsto === 0 ? null : div(d * 10_000, previsto) };
}

/** `alocados`: valores das notas válidas; null = nota importada sem valor (fora da soma). */
export function faturamento(valorEscopo: number | null, alocados: (number | null)[], encerrado = false):
  { faturadoCentavos: number; saldoCentavos: number | null; situacao: SituacaoFaturamento } {
  const faturado = alocados.reduce<number>((s, v) => s + (v ?? 0), 0);
  if (valorEscopo == null || alocados.includes(null)) {
    return { faturadoCentavos: faturado, saldoCentavos: null, situacao: 'valor_nao_informado' };
  }
  const saldo = valorEscopo - faturado;
  const situacao = valorEscopo === 0 ? 'sem_valor' : saldo <= 0 ? 'faturado' : encerrado ? 'encerrado' : faturado === 0 ? 'a_faturar' : 'parcial';
  return { faturadoCentavos: faturado, saldoCentavos: saldo, situacao };
}
