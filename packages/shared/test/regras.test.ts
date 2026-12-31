import { describe, expect, test } from 'vitest';
import {
  acoesPossiveis, alcance, avaliarPrazo, classificar, cnpjValido, codigoEscopo, cpfCnpjValido, cpfValido, dataSP, dataValida, definicaoIndicador, descreverLimite, diasEntre, type Faixa, formatarCpfCnpj, formatarData, formatarDataHora,
  hojeSP, INDICADORES, intervaloDoPeriodo, letraEscopo, MAQUINA_ATENDIMENTO, MAQUINA_DOCUMENTO, MAQUINA_PROPOSTA, mediaDias, mesDe, nivel, normalizarCodigo, normalizarTexto, numeroOs, paraCsv, pendenciasParaConcluir, PERFIS,
  periodicidadeDaChave, periodoDoMes, pode, RECURSOS, registroVazio, somarMeses, transitar, ultimoDia, validarFaixas, vendasSobreMeta,
} from '../src/index.ts';

describe('indicadores', () => {
  test('são 21, com códigos únicos e faixas coerentes', () => {
    expect(new Set(INDICADORES.map((i) => i.codigo)).size).toBe(21);
    for (const i of INDICADORES) expect(validarFaixas(i.faixas), i.codigo).toBeNull();
  });
  // Tabela do briefing: valores nas bordas de cada faixa.
  test.each<[Parameters<typeof definicaoIndicador>[0], [number, Faixa][]]>([
    ['prazo_documentos', [[20, 'A'], [20.1, 'B'], [30, 'B'], [40, 'C'], [40.1, 'D']]],
    ['prazo_eletrica', [[10, 'A'], [15, 'B'], [20, 'C'], [20.1, 'D']]],
    ['prazo_inspecao', [[10, 'A'], [10.1, 'B'], [20, 'C'], [21, 'D']]],
    ['prazo_instrumentacao', [[10, 'A'], [15, 'B'], [20, 'C'], [21, 'D']]],
    ['prazo_suporte', [[7, 'A'], [10, 'B'], [15, 'C'], [15.1, 'D']]],
    ['certificados_emitidos', [[401, 'A'], [400, 'B'], [201, 'C'], [200, 'D']]],
    ['relatorios_emitidos', [[151, 'A'], [150, 'B'], [51, 'C'], [50, 'D']]],
    ['clientes_finalizados', [[51, 'A'], [50, 'B'], [11, 'C'], [10, 'D']]],
    ['laudos_finalizados', [[301, 'A'], [300, 'B'], [101, 'C'], [100, 'D']]],
    ['vendas_meta', [[100.1, 'A'], [100, 'B'], [75, 'C'], [74.9, 'D']]],
    ['nao_conformidades', [[0, 'A'], [2, 'B'], [3, 'C'], [4, 'D']]],
    ['absenteismo', [[1, 'A'], [2, 'B'], [3, 'C'], [3.1, 'D']]],
    ['precisao_estoque', [[81, 'A'], [80, 'B'], [60.1, 'C'], [60, 'D']]],
    ['saving_compras', [[5, 'A'], [4, 'B'], [3, 'C'], [2.9, 'D']]],
    ['satisfacao_clientes', [[95.1, 'A'], [95, 'B'], [85, 'C'], [60, 'D']]],
    ['avaliacao_fornecedores', [[9, 'A'], [7, 'B'], [6, 'C'], [5.9, 'D']]],
    ['satisfacao_colaborador', [[9, 'A'], [7, 'B'], [6, 'C'], [5.9, 'D']]],
    ['hoteis_reprovados', [[0, 'A'], [1, 'B'], [2, 'C'], [3, 'D']]],
    ['programa_5s', [[81, 'A'], [80, 'B'], [40.1, 'C'], [40, 'D']]],
    ['treinamentos', [[9, 'A'], [8, 'B'], [7, 'C'], [6, 'D']]],
    ['acidentes', [[0, 'A'], [1, 'D']]],
  ])('%s', (codigo, casos) => {
    for (const [v, f] of casos) expect(classificar(v, definicaoIndicador(codigo).faixas), String(v)).toBe(f);
    expect(classificar(null, definicaoIndicador(codigo).faixas)).toBeNull();
  });
  test('faixas fora de ordem são recusadas', () => {
    const l = (valor: number, inclui = true) => ({ valor, inclui });
    expect(validarFaixas({ sentido: 'menor', a: l(10), b: l(9), c: null })).not.toBeNull();
    expect(validarFaixas({ sentido: 'maior', a: l(100), b: l(100), c: null })).not.toBeNull();
    expect(validarFaixas({ sentido: 'maior', a: l(100, false), b: l(100), c: l(75) })).toBeNull();
    expect([descreverLimite(l(1), 'menor'), descreverLimite(l(1, false), 'maior'), descreverLimite(null, 'maior')]).toEqual(['≤ 1', '> 1', '–']);
  });
  test('média, vendas e filtro dos prazos', () => {
    expect(mediaDias([])).toBeNull();
    expect(mediaDias([10, 10, 11])).toBe(10.3);
    expect(vendasSobreMeta(0, 100)).toBe(0);
    expect(vendasSobreMeta(100, null)).toBeNull();
    const b = { cancelado: false, previsto: 1, inicial: '2026-06-30', final: '2026-07-08' };
    expect(avaliarPrazo(b)).toEqual({ dias: 8 });
    expect(avaliarPrazo({ ...b, cancelado: true })).toEqual({ exclusao: 'cancelado' });
    expect(avaliarPrazo({ ...b, previsto: 0 })).toEqual({ exclusao: 'sem_previsto' });
    expect(avaliarPrazo({ ...b, inicial: null })).toEqual({ exclusao: 'sem_data' });
    expect(avaliarPrazo({ ...b, final: '2026-06-29' })).toEqual({ exclusao: 'datas_invertidas' });
  });
});
test('códigos', () => {
  expect([0, 25, 26, 51, 52, 701, 702].map(letraEscopo)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
  expect([codigoEscopo(90001, 1), codigoEscopo(90001, 0, '2027-01')]).toEqual(['90001B', '90001A-JAN27']);
  expect(normalizarCodigo(' 90002 jan ')).toBe('90002JAN');
  expect(numeroOs(1)).toBe('OS-000001');
  expect(normalizarTexto('  Fictícia   SILVA ')).toBe('ficticia silva');
});
test('datas em São Paulo', () => {
  expect(dataSP('2026-08-01T01:00:00Z')).toBe('2026-07-31');
  expect(hojeSP(new Date('2027-01-01T02:59:59Z'))).toBe('2026-12-31');
  expect([dataValida('2026-02-29'), dataValida('2028-02-29'), dataValida('x')]).toEqual([false, true, false]);
  expect([diasEntre('2026-06-30', '2026-07-08'), diasEntre('2026-01-01', '2026-01-01'), diasEntre('2026-01-02', '2026-01-01')]).toEqual([8, 0, -1]);
  expect([somarMeses('2026-11', 3), somarMeses('2026-01', -1), ultimoDia('2028-02'), mesDe('2026-07-01')]).toEqual(['2027-02', '2025-12', '2028-02-29', '2026-07']);
  expect((['mensal', 'trimestral', 'semestral', 'anual'] as const).map((p) => periodoDoMes('2026-08', p))).toEqual(['2026-08', '2026-T3', '2026-S2', '2026']);
  expect(['2026-08', '2026-T3', '2026-S2', '2026'].map(intervaloDoPeriodo)).toEqual([
    { inicio: '2026-08-01', fim: '2026-08-31' }, { inicio: '2026-07-01', fim: '2026-09-30' }, { inicio: '2026-07-01', fim: '2026-12-31' }, { inicio: '2026-01-01', fim: '2026-12-31' }]);
  expect(() => periodicidadeDaChave('2026-13')).toThrow();
  expect([formatarData('2026-07-08'), formatarData(null), formatarDataHora(null)]).toEqual(['08/07/2026', '', '']);
  expect(formatarDataHora('2026-08-01T01:00:00Z')).toContain('31/07/2026');
});
test('CPF e CNPJ, inclusive alfanumérico', () => {
  expect([cpfValido('529.982.247-25'), cpfValido('529.982.247-24'), cpfValido('111.111.111-11')]).toEqual([true, false, false]);
  expect([cnpjValido('11.222.333/0001-81'), cnpjValido('11.222.333/0001-80'), cnpjValido('00000000000000')]).toEqual([true, false, false]);
  expect([cnpjValido('12.ABC.345/01DE-35'), cnpjValido('12abc34501de35'), cnpjValido('12.ABC.345/01DE-36')]).toEqual([true, true, false]);
  expect([cpfCnpjValido('52998224725'), cpfCnpjValido('123')]).toEqual([true, false]);
  expect([formatarCpfCnpj('52998224725'), formatarCpfCnpj('12ABC34501DE35'), formatarCpfCnpj(null)]).toEqual(['529.982.247-25', '12.ABC.345/01DE-35', '']);
});
test('máquinas de estado', () => {
  expect(transitar(MAQUINA_PROPOSTA, 'rascunho', 'aprovar')).toBeNull();
  expect(transitar(MAQUINA_PROPOSTA, 'enviada', 'aprovar')).toBe('aprovada');
  expect(acoesPossiveis(MAQUINA_PROPOSTA, 'aprovada')).toEqual(['cancelar']);
  expect(acoesPossiveis(MAQUINA_ATENDIMENTO, 'encaminhado')).toEqual(['recolher', 'iniciar', 'nao_realizado', 'cancelar']);
  for (const fim of ['cancelado', 'nao_realizado'] as const) expect(acoesPossiveis(MAQUINA_ATENDIMENTO, fim)).toEqual([]);
  expect(acoesPossiveis(MAQUINA_DOCUMENTO, 'enviado')).toEqual(['reabrir']);
  expect(transitar(MAQUINA_DOCUMENTO, 'pendente', 'corrigir')).toBe('aguardando_revisao');
});
describe('permissões', () => {
  test('todas as células são válidas e o admin lê tudo', () => {
    for (const r of RECURSOS) {
      for (const p of PERFIS) expect(['A', 'L', 'R', 'PA', 'PL', '-'], `${r}/${p}`).toContain(nivel(p, r));
      expect(pode(['admin'], `${r}:ler`)).toBe(true);
    }
  });
  test('casos sensíveis', () => {
    for (const r of ['precos', 'escopo_valor', 'notas', 'custos', 'administracao', 'auditoria'] as const) expect(alcance(['tecnico'], `${r}:ler`)).toBeNull();
    expect(alcance(['tecnico'], 'execucao:alterar')).toBe('proprios');
    expect(pode(['tecnico'], 'execucao:alterar')).toBe(false);
    expect(alcance(['tecnico', 'planejamento'], 'execucao:alterar')).toBe('tudo');
    expect(alcance(['suporte'], 'notas:ler')).toBe('parcial');
    expect(alcance(['suporte', 'controladoria'], 'notas:ler')).toBe('tudo');
    expect(pode(['diretoria'], 'proposta_decisao:alterar')).toBe(true);
    expect(pode(['admin'], 'auditoria:alterar')).toBe(false);
    expect(alcance([], 'clientes:ler')).toBeNull();
  });
});
test('CSV protege separador, aspas e fórmulas', () =>
  expect(paraCsv(['a', 'b'], [['x;"y"', 1.5], ['=1+1', null]])).toBe('\ufeffa;b\r\n"x;""y""";1,5\r\n\'=1+1;\r\n'));
test('CSV neutraliza fórmula com espaço ou largura cheia e não estraga número negativo', () =>
  expect(paraCsv(['a', 'b', 'c', 'd'], [[' =1+1', '＝1+1', '-5,00%', '-1+cmd()']])).toBe("\ufeffa;b;c;d\r\n' =1+1;'＝1+1;-5,00%;'-1+cmd()\r\n"));
test('pendências para concluir', () => {
  const ctx = { checklist: [{ id: 'c1', texto: 'Isolar', obrigatoria: true }, { id: 'c2', texto: 'Limpar', obrigatoria: false }], escopos: [{ id: 'e1', codigo: '1A' }], equipamentosPrevistos: [], assinaturaTecnicoValida: false, clienteResolvido: false };
  expect(pendenciasParaConcluir({ ...registroVazio(), tiposServico: ['outros'], testes: [{ teste: 'end.outros', quantidade: 1, outro: null }], avarias: [{ id: 'a', tipo: 'avaria', descricao: null, anexoIds: [] }] }, ctx).map((p) => p.caminho)).toEqual([
    'checklist.c1', 'descricao', 'tipoServicoOutro', 'testes.0.outro', 'avarias.0.descricao', 'executados.e1.relatorio', 'executados.e1.certificado', 'executados.e1.laudo', 'assinaturas.tecnico', 'assinaturas.cliente']);
  expect(pendenciasParaConcluir({ ...registroVazio(), descricao: 'Feito', checklist: [{ id: 'c1', concluido: true, observacao: null }], executados: [{ escopoId: 'e1', relatorio: 0, certificado: 0, laudo: 0, art: null }] }, { ...ctx, assinaturaTecnicoValida: true, clienteResolvido: true })).toEqual([]);
});
