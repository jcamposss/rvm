/** Dinheiro em centavos inteiros. Percentuais em centésimos de ponto ("pontos-base", sufixo Bp): 500 = 5,00%. */

/** Inteiro mais próximo, meio para longe do zero (doc 04, 2.2). Aceita até o limite seguro por usar BigInt. */
export function div(n: number, d: number): number {
  if (d === 0) throw new Error('Divisão por zero');
  const neg = n < 0 !== d < 0;
  const a = BigInt(Math.abs(n));
  const b = BigInt(Math.abs(d));
  const q = Number((a * 2n + b) / (b * 2n));
  return neg && q !== 0 ? -q : q;
}
/** round(a × b ÷ d) sem perder precisão no produto. */
export function mulDiv(a: number, b: number, d: number): number {
  const p = BigInt(a) * BigInt(b);
  const abs = p < 0n ? -p : p;
  const q = Number((abs * 2n + BigInt(d)) / (BigInt(d) * 2n));
  return p < 0n && q !== 0 ? -q : q;
}

/**
 * Divide `total` proporcionalmente aos pesos, sem sobra: arredonda para baixo e
 * distribui os centavos restantes às maiores sobras (empate: ordem da lista).
 * Pesos todos zero → partes iguais.
 */
export function ratear(total: number, pesos: number[]): number[] {
  if (total < 0 || pesos.some((p) => p < 0)) throw new Error('Rateio não aceita valores negativos');
  if (pesos.length === 0) return [];
  const w = pesos.some((p) => p > 0) ? pesos : pesos.map(() => 1);
  const soma = w.reduce((s, p) => s + BigInt(p), 0n);
  const partes = w.map((p, i) => {
    const n = BigInt(total) * BigInt(p);
    return { i, base: Number(n / soma), sobra: n % soma };
  });
  let resto = total - partes.reduce((s, p) => s + p.base, 0);
  for (const p of [...partes].sort((a, b) => (a.sobra === b.sobra ? a.i - b.i : a.sobra > b.sobra ? -1 : 1))) {
    if (resto-- <= 0) break;
    p.base += 1;
  }
  return partes.map((p) => p.base);
}

/** `percentual`: valor em Bp (0–10000). `valor`: centavos. */
export type Desconto = { tipo: 'percentual' | 'valor'; valor: number };
export function valorDesconto(base: number, d: Desconto | null | undefined): number {
  if (!d) return 0;
  return d.tipo === 'percentual' ? mulDiv(base, d.valor, 10_000) : d.valor;
}

export type ItemCalculo = { quantidadeMilesimos: number; unitarioCentavos: number; desconto?: Desconto | null };
export type ItemCalculado = {
  subtotalCentavos: number;
  descontoItemCentavos: number;
  /** Parte do desconto geral da proposta que coube a este item. */
  descontoRateadoCentavos: number;
  /** subtotal − desconto do item − desconto rateado. É o valor do escopo (mensal, em contrato). */
  liquidoCentavos: number;
};
export type PropostaCalculada = {
  itens: ItemCalculado[];
  subtotalCentavos: number;
  /** Soma dos descontos dos itens com o desconto geral. */
  descontoCentavos: number;
  /** Total mensal em contrato; total em SPOT. */
  totalMensalCentavos: number;
  /** totalMensal × meses (SPOT: meses = 1). */
  totalCentavos: number;
};
/** Lança Error se algum desconto deixar valor negativo. */
export function calcularProposta(itens: ItemCalculo[], desconto: Desconto | null = null, meses = 1): PropostaCalculada {
  const parciais = itens.map((i) => {
    const subtotal = mulDiv(i.quantidadeMilesimos, i.unitarioCentavos, 1000);
    const doItem = valorDesconto(subtotal, i.desconto);
    if (doItem < 0 || doItem > subtotal) throw new Error('Desconto do item maior que o subtotal');
    return { subtotal, doItem, liquido: subtotal - doItem };
  });
  const base = parciais.reduce((s, p) => s + p.liquido, 0);
  const geral = valorDesconto(base, desconto);
  if (geral < 0 || geral > base) throw new Error('Desconto da proposta maior que o total dos itens');
  const rateio = ratear(geral, parciais.map((p) => p.liquido));
  const calculados = parciais.map((p, i) => ({
    subtotalCentavos: p.subtotal, descontoItemCentavos: p.doItem, descontoRateadoCentavos: rateio[i]!,
    liquidoCentavos: p.liquido - rateio[i]!,
  }));
  const subtotalCentavos = parciais.reduce((s, p) => s + p.subtotal, 0);
  const totalMensalCentavos = base - geral;
  return {
    itens: calculados, subtotalCentavos, descontoCentavos: subtotalCentavos - totalMensalCentavos,
    totalMensalCentavos, totalCentavos: totalMensalCentavos * meses,
  };
}

const fmtReais = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const formatarReais = (c: number | null | undefined): string => (c == null ? '' : fmtReais.format(c / 100));
export const formatarBp = (bp: number | null | undefined): string =>
  bp == null ? '' : `${(bp / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
/** "1.234,56" ou "1234.5" → centavos; null se não for um valor. */
export function lerReais(texto: string): number | null {
  const t = texto.replace(/[R$\s\u00a0]/g, '');
  const n = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
  if (!/^\d+(\.\d{1,2})?$/.test(n)) return null;
  const [i, f = ''] = n.split('.');
  return Number(i) * 100 + Number(f.padEnd(2, '0'));
}
