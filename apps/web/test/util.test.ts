import { describe, expect, test } from 'vitest';
import { ajustar } from '../src/campo/imagem.ts';
import { traduzirProblema, validarCorpo } from '../src/nucleo/consulta.ts';
import { diferencas } from '../src/nucleo/rotulos.ts';
import { doCampoDataHora, escreverDecimal, formatarPeriodo, iguais, inicioSemana, lerDecimal, paraCampoDataHora, relativo } from '../src/nucleo/util.ts';
import { escalaBonita } from '../src/ui/grafico.tsx';

describe('números digitados', () => {
  test.each([['1,5', 1000, 1500], ['1.234,5', 100, 123_450], ['1.234', 1000, 1_234_000], ['0.5', 1000, 500], ['12', 1, 12], ['', 100, null], ['abc', 100, null], ['-1', 100, null], ['1,2,3', 100, null]])('%s × %i', (t, e, r) => expect(lerDecimal(t, e)).toBe(r));
  test('ida e volta', () => { for (const v of [0, 1, 1500, 123_456]) expect(lerDecimal(escreverDecimal(v, 1000), 1000)).toBe(v); });
  test('vazio não vira zero', () => expect(escreverDecimal(null, 100)).toBe(''));
});
describe('datas', () => {
  test('campo de data e hora é sempre de São Paulo', () => {
    expect(paraCampoDataHora('2026-08-01T01:00:00.000Z')).toBe('2026-07-31T22:00');
    expect(doCampoDataHora('2026-07-31T22:00')).toBe('2026-08-01T01:00:00.000Z');
    expect(doCampoDataHora('')).toBeNull();
  });
  test('semana começa na segunda', () => { expect(inicioSemana('2026-12-23')).toBe('2026-12-21'); expect(inicioSemana('2026-12-27')).toBe('2026-12-21'); expect(inicioSemana('2026-12-21')).toBe('2026-12-21'); });
  test('relativo', () => { expect(relativo('2026-12-24', '2026-12-23')).toBe('Amanhã'); expect(relativo('2026-12-22', '2026-12-23')).toBe('Ontem'); });
  test('períodos por extenso', () => { expect(formatarPeriodo('2026-T4')).toBe('4º trimestre de 2026'); expect(formatarPeriodo('2026-07')).toBe('Julho de 2026'); expect(formatarPeriodo('2026')).toBe('2026'); });
});
test('iguais ignora ordem das chaves, mas não a das listas', () => {
  expect(iguais({ a: 1, b: [1, { c: null }] }, { b: [1, { c: null }], a: 1 })).toBe(true);
  expect(iguais([1, 2], [2, 1])).toBe(false);
  expect(iguais({ a: undefined }, {})).toBe(false);
  expect(iguais([], {})).toBe(false);
});
test('foto reduzida mantém proporção e nunca amplia', () => { expect(ajustar(4000, 3000, 1920)).toEqual({ largura: 1920, altura: 1440 }); expect(ajustar(800, 600, 1920)).toEqual({ largura: 800, altura: 600 }); });
test('escala do gráfico cobre o máximo', () => { for (const m of [0, 1, 7, 24, 401, 1234]) { const e = escalaBonita(m); expect(e.topo).toBeGreaterThanOrEqual(m); expect(e.marcas).toHaveLength(5); } });
test('erros de validação saem em português', () => {
  expect(traduzirProblema({ code: 'invalid_type', message: 'Invalid input: expected string' })).toBe('Preencha este campo');
  const e = validarCorpo('clientes.criar', { razaoSocial: '', cpfCnpj: '123' })!;
  expect(e.razaoSocial).toBe('Campo obrigatório');
  expect(e.cpfCnpj).toMatch(/inválido/);
  expect(validarCorpo('clientes.criar', { razaoSocial: 'Empresa Exemplo' })).toBeNull();
});
test('diferenças mostram só o que muda e dá para ler', () => {
  const d = diferencas({ versao: 1, nome: 'A', cpfCnpj: '529.982.247-25', valorCentavos: 100, clienteId: '3f2c1f0e-0000-4000-8000-000000000001' }, { versao: 2, nome: 'B', cpfCnpj: '52998224725', valorCentavos: 250, clienteId: '3f2c1f0e-0000-4000-8000-000000000002' }, iguais);
  expect(d.map((x) => x.rotulo)).toEqual(['Nome', 'Valor']);
  expect(d[1]!.atual).toContain('2,50');
});
