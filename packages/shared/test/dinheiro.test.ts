import { describe, expect, test } from 'vitest';
import { calcularProposta, custoLancamento, desvio, div, faturamento, formatarBp, formatarReais, type LancamentoCusto, lerReais, margem, mulDiv, ratear, somarCustos, type TipoCusto } from '../src/index.ts';

test('div arredonda meio para longe do zero', () => {
  expect([div(5, 2), div(-5, 2), div(4, 3), div(0, 3), div(5, -2), div(-1, 3)]).toEqual([3, -3, 1, 0, -3, 0]);
  expect(mulDiv(-5, 1, 2)).toBe(-3);
  expect(mulDiv(9_000_000_000_000, 10_000, 10_000)).toBe(9_000_000_000_000);
  expect(() => div(1, 0)).toThrow();
});
test('rateio fecha sem sobra', () => {
  expect(ratear(100_000, [1, 1, 1])).toEqual([33_334, 33_333, 33_333]);
  expect(ratear(10, [0, 0, 0])).toEqual([4, 3, 3]);
  expect(ratear(100, [1, 0, 2])).toEqual([33, 0, 67]);
  expect(ratear(5, [])).toEqual([]);
  expect(() => ratear(-1, [1])).toThrow();
});
describe('proposta', () => {
  test('1 × R$ 149,00 com 5%', () => {
    const p = calcularProposta([{ quantidadeMilesimos: 1000, unitarioCentavos: 14_900, desconto: { tipo: 'percentual', valor: 500 } }]);
    expect(p).toMatchObject({ subtotalCentavos: 14_900, descontoCentavos: 745, totalCentavos: 14_155 });
  });
  test('desconto geral rateado; contrato multiplica os meses', () => {
    const item = { quantidadeMilesimos: 1000, unitarioCentavos: 3333 };
    const p = calcularProposta([item, item, item], { tipo: 'valor', valor: 100 }, 12);
    expect(p.itens.reduce((s, i) => s + i.liquidoCentavos, 0)).toBe(p.totalMensalCentavos);
    expect(p.totalMensalCentavos).toBe(9899);
    expect(p.totalCentavos).toBe(9899 * 12);
  });
  test('total negativo é bloqueado', () => {
    expect(() => calcularProposta([{ quantidadeMilesimos: 1000, unitarioCentavos: 100, desconto: { tipo: 'valor', valor: 101 } }])).toThrow();
    expect(() => calcularProposta([{ quantidadeMilesimos: 1000, unitarioCentavos: 100 }], { tipo: 'valor', valor: 101 })).toThrow();
  });
});
describe('custo e margem: caso da seção 2.4 do doc contábil', () => {
  const l = (tipo: TipoCusto, quantidade: number, tarifaCentavos: number | null): LancamentoCusto => ({ tipo, quantidade, tarifaCentavos });
  const previsto = [l('hora', 960, 6537), l('hora', 960, 4215), l('km', 180_000, 137), l('material', 2500, 1899), l('despesa', 1, 42_000)];
  const realizado = [l('hora', 1070, 6537), l('hora', 1010, 4215), l('km', 193_400, 137), l('material', 3250, 1899), l('despesa', 1, 45_790)];
  test('parcelas', () => {
    expect(previsto.map(custoLancamento)).toEqual([104_592, 67_440, 24_660, 4748, 42_000]);
    expect(realizado.map(custoLancamento)).toEqual([116_577, 70_953, 26_496, 6172, 45_790]);
  });
  test('totais, margens e desvio', () => {
    expect(somarCustos(previsto).totalCentavos).toBe(243_440);
    expect(somarCustos(realizado).totalCentavos).toBe(265_988);
    expect(margem(475_000, 243_440)).toEqual({ centavos: 231_560, bp: 4875 });
    expect(margem(475_000, 265_988)).toEqual({ centavos: 209_012, bp: 4400 });
    expect(desvio(243_440, 265_988)).toEqual({ centavos: 22_548, bp: 926 });
  });
  test('sem tarifa é incompleto, nunca zero', () => {
    expect(somarCustos([l('hora', 60, null), l('despesa', 1, 500)])).toEqual({ conhecidoCentavos: 500, incompleto: true, totalCentavos: null });
    expect(margem(100, null)).toEqual({ centavos: null, bp: null });
    expect(margem(0, 10)).toEqual({ centavos: -10, bp: null });
    expect(desvio(null, 1)).toEqual({ centavos: null, bp: null });
    expect(desvio(0, 1)).toEqual({ centavos: 1, bp: null });
  });
});
test('situação do faturamento (B2)', () => {
  expect(faturamento(100_000, [])).toEqual({ faturadoCentavos: 0, saldoCentavos: 100_000, situacao: 'a_faturar' });
  expect(faturamento(100_000, [40_000])).toEqual({ faturadoCentavos: 40_000, saldoCentavos: 60_000, situacao: 'parcial' });
  expect(faturamento(100_000, [40_000, 60_000]).situacao).toBe('faturado');
  expect(faturamento(100_000, [40_000], true).situacao).toBe('encerrado');
  expect(faturamento(null, []).situacao).toBe('valor_nao_informado');
  expect(faturamento(100_000, [null])).toMatchObject({ saldoCentavos: null, situacao: 'valor_nao_informado' });
  expect(faturamento(0, []).situacao).toBe('sem_valor');
});
test('formatação e leitura', () => {
  expect(formatarReais(123_456).replace(/\s/g, ' ')).toBe('R$ 1.234,56');
  expect(formatarReais(null)).toBe('');
  expect([formatarBp(4875), formatarBp(null)]).toEqual(['48,75%', '']);
  expect(['1.234,56', 'R$ 149', '1234.5', '1.234', '0,05', 'abc', '1,234', ''].map(lerReais)).toEqual([123_456, 14_900, 123_450, 123_400, 5, null, null, null]);
});
