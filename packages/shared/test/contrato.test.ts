import { describe, expect, test } from 'vitest';
import {
  alcance, esquemaParams, montarUrl, nomesParams, type Permissao, type Rota, rotas, zAtualizarCliente, zAtualizarEscopo, zConsultaEscopos, zCriarAtendimento, zCriarNota, zCriarProposta, zLancamentoIndicador, zMomentoCampo, zSalvarRegistro,
} from '../src/index.ts';

const todas = Object.entries(rotas) as [string, Rota][];
const id = '7b0c6a53-1f0e-4a52-9d0c-1a2b3c4d5e6f';
const id2 = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('tabela de rotas', () => {
  test('método + caminho não se repetem', () => {
    const chaves = todas.map(([, r]) => `${r.metodo} ${r.caminho.replace(/:[a-zA-Z]+/g, ':x')}`);
    expect(new Set(chaves).size).toBe(chaves.length);
  });
  test('só saúde e entrada são públicas', () => expect(todas.filter(([, r]) => r.permissao === 'publica').map(([n]) => n)).toEqual(['saude', 'auth.entrar']));
  test('GET não tem corpo e arquivo tem formato', () => {
    for (const [n, r] of todas) {
      if (r.metodo === 'GET') expect(r.corpo ?? r.arquivos, n).toBeUndefined();
      if (r.caminho.endsWith('.csv')) expect(r.formato, n).toBe('csv');
    }
  });
  test('toda escrita exige alterar', () => {
    for (const [n, r] of todas) {
      if (r.metodo === 'GET' || r.permissao === 'publica' || r.permissao === 'autenticado') continue;
      for (const p of [r.permissao].flat()) expect(p, n).toMatch(/:alterar$/);
    }
  });
  test('técnico só alcança rotas próprias', () => {
    const acessiveis = todas.filter(([, r]) => r.proprios && [r.permissao].flat().some((p) => alcance(['tecnico'], p as Permissao)));
    for (const [n] of acessiveis) expect(n).toMatch(/^(campo\.|documentos\.(obter|registrar|enviarArquivo|corrigir)$|atendimentos\.pdf$)/);
  });
  test('rotas de campo que alteram têm idempotência', () => {
    for (const [n, r] of todas) if (n.startsWith('campo.') && r.metodo !== 'GET' && r.metodo !== 'DELETE') {
      const e = r.corpo!.safeParse({});
      expect(e.error?.issues.some((i) => i.path[0] === 'clientRequestId'), n).toBe(true);
    }
  });
});
test('parâmetros e URL', () => {
  expect(nomesParams('/a/:id/b/:revisao')).toEqual(['id', 'revisao']);
  expect(esquemaParams(rotas['escopos.obter']).safeParse({ id: '1' }).success).toBe(false);
  expect(esquemaParams(rotas['metas.salvar']).safeParse({ mes: '2026-07' }).success).toBe(true);
  expect(montarUrl('escopos.listar', {}, { status: ['agendar', 'agendado'], q: '', pagina: 2, atrasado: false, grupo: undefined, material: [] })).toBe('/api/escopos?status=agendar%2Cagendado&pagina=2&atrasado=false');
  expect(montarUrl('indicadores.composicaoCsv', { codigo: 'vendas_meta' }, { periodo: '2026-07' })).toBe('/api/indicadores/vendas_meta/composicao.csv?periodo=2026-07');
  expect(() => montarUrl('escopos.obter')).toThrow();
});
test('consulta converte o texto da URL', () => {
  expect(zConsultaEscopos.parse({ status: 'agendar,agendado', atrasado: 'false' })).toMatchObject({ status: ['agendar', 'agendado'], atrasado: false, incluirFuturos: false, direcao: 'desc' });
  expect(zConsultaEscopos.safeParse({ status: 'inventado' }).success).toBe(false);
  expect(zConsultaEscopos.safeParse({ atrasado: 'talvez' }).success).toBe(false);
});
describe('corpos', () => {
  test('PATCH distingue ausente de null; status digitado é recusado', () => {
    const base = { versao: 1, motivo: 'Ajuste pedido' };
    expect(zAtualizarEscopo.parse(base)).toEqual(base);
    expect(zAtualizarEscopo.parse({ ...base, observacao: null, descricao: '' })).toEqual({ ...base, observacao: null, descricao: null });
    expect(zAtualizarEscopo.safeParse({ ...base, status: 'finalizado' }).success).toBe(false);
    expect(zAtualizarEscopo.safeParse({ versao: 1, motivo: 'oi' }).success).toBe(false);
  });
  test('PUT: opcional ausente vira null', () => {
    const c = zAtualizarCliente.parse({ versao: 1, razaoSocial: ' Exemplo ', cpfCnpj: '11.222.333/0001-81', ativo: true });
    expect(c).toMatchObject({ razaoSocial: 'Exemplo', nomeFantasia: null, cpfCnpj: '11222333000181', enderecos: [], confirmacoes: [], motivoConfirmacao: null });
    expect(zAtualizarCliente.parse({ versao: 1, razaoSocial: 'X', cpfCnpj: '', ativo: true }).cpfCnpj).toBeNull();
    expect(zAtualizarCliente.safeParse({ versao: 1, razaoSocial: 'X', cpfCnpj: '123', ativo: true }).success).toBe(false);
  });
  test('contrato só em CONTRATO', () => {
    expect(zCriarProposta.safeParse({ clienteId: id, tipo: 'CONTRATO' }).success).toBe(false);
    expect(zCriarProposta.safeParse({ clienteId: id, tipo: 'SPOT', contrato: { mesInicial: '2027-01', meses: 2 } }).success).toBe(false);
    expect(zCriarProposta.safeParse({ clienteId: id, tipo: 'SPOT' }).success).toBe(true);
  });
  test('agenda: datas, horas e equipe coerentes', () => {
    const a = { osId: id, escopoIds: [id], responsavelId: id, dataInicio: '2026-07-10', dataFim: '2026-07-10' };
    expect(zCriarAtendimento.safeParse(a).success).toBe(true);
    for (const ruim of [{ dataFim: '2026-07-09' }, { auxiliarIds: [id] }, { horaInicio: '10:00', horaFim: '09:00' }, { escopoIds: [id, id] }]) expect(zCriarAtendimento.safeParse({ ...a, ...ruim }).success).toBe(false);
  });
  test('nota fecha com as alocações', () => {
    const n = { emitenteCnpj: '11222333000181', tipo: 'servico', numero: '0115', dataEmissao: '2026-07-01', clienteId: id, valorBrutoCentavos: 300, alocacoes: [{ escopoId: id, valorCentavos: 100 }, { escopoId: id2, valorCentavos: 200 }] };
    expect(zCriarNota.parse(n)).toMatchObject({ numero: '0115', serie: '', valorIbsCentavos: null });
    expect(zCriarNota.safeParse({ ...n, valorBrutoCentavos: 301 }).success).toBe(false);
    expect(zCriarNota.safeParse({ ...n, dataEmissao: '2999-01-01' }).success).toBe(false);
  });
  test('campo: rascunho incompleto é aceito; horário corrigido pede motivo', () => {
    expect(zSalvarRegistro.safeParse({ clientRequestId: id, versao: 0, registro: { equipamento: {} } }).success).toBe(true);
    const m = { clientRequestId: id, versao: 0, em: '2026-07-10T08:00:00-03:00', emAparelho: '2026-07-10T11:00:30Z' };
    expect(zMomentoCampo.safeParse(m).success).toBe(true);
    expect(zMomentoCampo.safeParse({ ...m, em: '2026-07-10T07:00:00-03:00' }).success).toBe(false);
    expect(zMomentoCampo.safeParse({ ...m, em: '2026-07-10T07:00:00-03:00', motivoCorrecao: 'Esqueci de iniciar' }).success).toBe(true);
  });
  test('indicador aceita 1 casa decimal', () => {
    for (const valor of [0, 0.3, 2.7, 99.9, 100]) expect(zLancamentoIndicador.safeParse({ valor, versao: null }).success, String(valor)).toBe(true);
    expect(zLancamentoIndicador.safeParse({ valor: 1.25, versao: null }).success).toBe(false);
  });
});
