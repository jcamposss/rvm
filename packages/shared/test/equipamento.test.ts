import { expect, test } from 'vitest';
import { equipamentosDaVisita, equipamentosDoRegistro, nomeEquipamento, pendenciasParaConcluir, registroVazio } from '../src/index.ts';

const base = { marca: null, modelo: null, patrimonio: null, acessorios: null };
const vaso = { id: 'v', nome: 'Vaso', serie: '10', ...base }, psv = { id: 'p', nome: 'PSV', serie: null, ...base, patrimonio: 'PT-1' };
const linha = (e: typeof vaso | typeof psv, x: { atendido: boolean | null; observacao?: string }) => ({ observacao: null, ...e, id: `l-${e.id}`, equipamentoId: e.id, ...x });

test('nome curto usa a série e, sem ela, o patrimônio', () => {
  expect([nomeEquipamento(vaso), nomeEquipamento(psv), nomeEquipamento({ nome: null })]).toEqual(['Vaso, série 10', 'PSV, patrimônio PT-1', 'Equipamento sem nome']);
});
test('registro antigo, de um equipamento só, vira lista; o novo tem preferência; vazio não inventa', () => {
  const { equipamentos: _, ...antigo } = { ...registroVazio(), equipamento: { equipamentoId: null, nome: 'Digitado', serie: '7', ...base } };
  expect(equipamentosDoRegistro(antigo)).toMatchObject([{ nome: 'Digitado', serie: '7', atendido: true }]);
  expect(equipamentosDoRegistro({ ...antigo, equipamentos: [linha(vaso, { atendido: true })] })).toHaveLength(1);
  expect(equipamentosDoRegistro(registroVazio())).toEqual([]);
});
test('previstos vêm primeiro, sem resposta, e o incluído no local não se perde', () => {
  const l = equipamentosDaVisita({ ...registroVazio(), equipamentos: [linha(psv, { atendido: true })] }, [vaso]);
  expect(l.map((x) => [x.nome, x.previsto, x.atendido])).toEqual([['Vaso', true, null], ['PSV', false, true]]);
});
test('concluir pede resposta para cada previsto e motivo do que não foi atendido', () => {
  const ctx = { checklist: [], escopos: [], equipamentosPrevistos: [vaso, psv], assinaturaTecnicoValida: true, clienteResolvido: true };
  const r = { ...registroVazio(), descricao: 'Feito' };
  const m = (equipamentos: ReturnType<typeof linha>[]) => pendenciasParaConcluir({ ...r, equipamentos }, ctx).map((p) => p.mensagem);
  expect(m([])).toEqual(['Vaso, série 10: diga se foi atendido', 'PSV, patrimônio PT-1: diga se foi atendido']);
  expect(m([linha(vaso, { atendido: true }), linha(psv, { atendido: false })])).toEqual(['PSV, patrimônio PT-1: diga por que não foi atendido']);
  expect(m([linha(vaso, { atendido: true }), linha(psv, { atendido: false, observacao: 'Em operação' })])).toEqual([]);
});
