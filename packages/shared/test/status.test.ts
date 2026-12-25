import { describe, expect, test } from 'vitest';
import {
  acharConflitos, type AtendimentoParaStatus, calcularStatus, calcularStatusEscopo, calcularStatusSuporte, derivarDatas, type EntradaStatus, escopoFuturo, type Reserva, somaDocumentos, type Status,
} from '../src/index.ts';

const hoje = '2026-07-10';
const vazio: EntradaStatus = { cancelado: false, material: 'nao_aplicavel', statusEscopo: null, dataLiberacao: null, inicio: null, termino: null, hoje };
/** Condição de cada regra, na ordem do briefing. */
const regras: [Status, Partial<EntradaStatus>][] = [
  ['cancelado', { cancelado: true }],
  ['aguardando_suprimentos', { material: 'aguardando_material' }],
  ['reagendar', { statusEscopo: 'pendencia' }],
  ['finalizado', { dataLiberacao: '2026-07-09' }],
  ['relatorio', { statusEscopo: 'finalizado' }],
  ['executado_revisar_escopo', { statusEscopo: 'pendencia_revisar_escopo' }],
  ['devolvido', { material: 'devolvido' }],
  ['aguardando_cliente', { material: 'aguardando_cliente' }],
  ['agendar', {}],
  ['agendado', { inicio: '2026-07-11' }],
  ['em_atendimento', { inicio: '2026-07-10' }],
  ['executado', { inicio: '2026-07-08', termino: '2026-07-09' }],
];
describe('as 12 regras de status', () => {
  test.each(regras)('%s', (esperado, dados) => expect(calcularStatus({ ...vazio, ...dados })).toBe(esperado));
  test('ordem: cada regra vence as seguintes quando as condições podem coexistir', () => {
    for (let i = 0; i < regras.length; i++) for (let j = i + 1; j < regras.length; j++) {
      const [, a] = regras[i]!;
      const [, b] = regras[j]!;
      if (i >= 8 || Object.keys(a).some((k) => k in b)) continue; // 9 a 12 são excludentes entre si
      expect(calcularStatus({ ...vazio, ...b, ...a }), `${regras[i]![0]} × ${regras[j]![0]}`).toBe(regras[i]![0]);
    }
  });
  test('término sem início cai na regra 9', () => expect(calcularStatus({ ...vazio, termino: hoje })).toBe('agendar'));
});

test('status do escopo e do Suporte', () => {
  expect(calcularStatusEscopo(null, 2)).toBeNull();
  expect(calcularStatusEscopo(2, null)).toBeNull();
  expect(calcularStatusEscopo(0, 0)).toBe('finalizado');
  expect(calcularStatusEscopo(2, 3)).toBe('pendencia_revisar_escopo');
  expect(calcularStatusEscopo(3, 2)).toBe('pendencia');
  expect(calcularStatusSuporte(0, 0, false)).toBeNull();
  expect(calcularStatusSuporte(0, 0, true)).toBe('finalizado');
  expect(calcularStatusSuporte(2, 3, true)).toBe('pendencia');
  expect(calcularStatusSuporte(null, 0, true)).toBeNull();
});
test('soma ignora ART e distingue vazio de zero', () => {
  expect(somaDocumentos({ relatorio: null, certificado: null, laudo: null, art: 1 })).toBeNull();
  expect(somaDocumentos({ relatorio: 0, certificado: null, laudo: null, art: 1 })).toBe(0);
  expect(somaDocumentos({ relatorio: 1, certificado: 2, laudo: 3, art: 9 })).toBe(6);
});

const at = (p: Partial<AtendimentoParaStatus>): AtendimentoParaStatus => ({ estado: 'encaminhado', dataInicio: hoje, inicioReal: null, terminoReal: null, executado: null, ...p });
const q = (relatorio: number) => ({ relatorio, certificado: null, laudo: null, art: null });
describe('datas do escopo (D3)', () => {
  test('sem atendimento', () => expect(derivarDatas([], hoje)).toEqual({ inicio: null, termino: null, executado: null, atrasado: false }));
  test('planejado para hoje ou depois vira início; no passado, atrasado', () => {
    expect(derivarDatas([at({})], hoje).inicio).toBe(hoje);
    expect(derivarDatas([at({ dataInicio: '2026-07-01' })], hoje)).toMatchObject({ inicio: null, atrasado: true });
  });
  test('várias visitas: sem término nem executado até todas concluírem', () => {
    const feito = at({ estado: 'concluido', inicioReal: '2026-07-02T12:00:00Z', terminoReal: '2026-07-03T02:00:00Z', executado: q(1) });
    expect(derivarDatas([feito, at({ dataInicio: '2026-07-20' })], hoje)).toEqual({ inicio: '2026-07-02', termino: null, executado: null, atrasado: false });
    const outro = at({ estado: 'concluido', inicioReal: '2026-07-05T12:00:00Z', terminoReal: '2026-07-06T12:00:00Z', executado: q(2) });
    expect(derivarDatas([feito, outro, at({ estado: 'cancelado' }), at({ estado: 'nao_realizado' })], hoje)).toEqual({ inicio: '2026-07-02', termino: '2026-07-06', executado: 3, atrasado: false });
    expect(derivarDatas([feito], hoje).termino).toBe('2026-07-02'); // 02h UTC ainda é dia 2 em São Paulo
  });
  test('conclusão administrativa (B1)', () => expect(derivarDatas([], hoje, '2026-07-01')).toEqual({ inicio: '2026-07-01', termino: '2026-07-01', executado: 0, atrasado: false }));
  test('mês futuro de contrato aparece 30 dias antes', () => {
    expect(escopoFuturo('2026-08', '2026-07-01')).toBe(true);
    expect(escopoFuturo('2026-08', '2026-07-02')).toBe(false);
    expect(escopoFuturo(null, hoje)).toBe(false);
  });
});
describe('conflito de agenda', () => {
  const r = (p: Partial<Reserva>): Reserva => ({ id: 'a', estado: 'agendado', dataInicio: hoje, dataFim: hoje, horaInicio: null, horaFim: null, profissionalIds: ['p1'], veiculoId: 'v1', ...p });
  test('técnico e veículo no mesmo dia', () => expect(acharConflitos(r({}), [r({ id: 'b', profissionalIds: ['p1', 'p2'] })])).toEqual([{ atendimentoId: 'b', profissionalIds: ['p1'], veiculoId: 'v1' }]));
  test('horas separadas, outro dia, encerrado ou o próprio não conflitam', () => {
    const manha = r({ horaInicio: '08:00', horaFim: '12:00' });
    expect(acharConflitos(manha, [r({ id: 'b', horaInicio: '12:00', horaFim: '17:00' }), r({ id: 'c', dataInicio: '2026-07-11', dataFim: '2026-07-11' }), r({ id: 'd', estado: 'cancelado' }), r({ id: 'e', estado: 'concluido' }), r({})])).toEqual([]);
    expect(acharConflitos(manha, [r({ id: 'b', horaInicio: '11:00', horaFim: '17:00' })])).toHaveLength(1);
    expect(acharConflitos(manha, [r({ id: 'b', profissionalIds: ['p9'], veiculoId: null })])).toEqual([]);
  });
});
