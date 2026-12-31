import { describe, expect, it } from 'vitest';
import { escopoDoItem, type ModeloEscopo, previstoPelaQuantidade, retiradasDoEscopo, zModeloEscopo } from '../src/index.ts';

const modelo: ModeloEscopo = {
  atividades: [{ texto: 'Bloquear energia', obrigatoria: true }, { texto: 'Aplicar etiqueta', obrigatoria: false }],
  materiais: [{ descricao: 'Etiqueta', quantidadeMilesimos: 2000, unidade: 'un', porUnidade: true }, { descricao: 'Pano', quantidadeMilesimos: 1000, unidade: 'kit' }],
  ferramentas: [], epis: ['Capacete', 'Luvas'], instrumentos: [], profissionais: [], diasPlanejados: 2, previsto: { relatorio: 1, certificado: 1, laudo: null, art: 0 }, previstoPorUnidade: ['certificado', 'laudo'],
};

describe('escopo do item pela quantidade cotada', () => {
  it('multiplica só o que é por unidade e não deixa a marca do modelo no escopo', () => {
    const e = escopoDoItem(modelo, { quantidadeMilesimos: 10_000 });
    expect(e.previsto).toEqual({ relatorio: 1, certificado: 10, laudo: null, art: 0 });
    expect(e.materiais).toEqual([{ descricao: 'Etiqueta', quantidadeMilesimos: 20_000, unidade: 'un' }, { descricao: 'Pano', quantidadeMilesimos: 1000, unidade: 'kit' }]);
    expect(e).not.toHaveProperty('previstoPorUnidade');
    expect(modelo.previsto.certificado).toBe(1);
  });
  it('fração arredonda para cima; modelo antigo, sem marca, não muda', () => {
    expect(previstoPelaQuantidade(modelo, 1500).certificado).toBe(2);
    expect(previstoPelaQuantidade({ previsto: modelo.previsto }, 10_000).certificado).toBe(1);
  });
  it('o que o comercial definiu vale mais que o cálculo', () => {
    const e = escopoDoItem(modelo, { quantidadeMilesimos: 3000, previsto: { relatorio: 0, certificado: 7, laudo: 0, art: 0 }, diasPlanejados: 0, escopo: { ...modelo, epis: ['Capacete', 'Luvas', 'Máscara'] } });
    expect([e.previsto.certificado, e.diasPlanejados, e.epis.length, e.materiais[0]!.quantidadeMilesimos]).toEqual([7, 0, 3, 6000]);
  });
  it('quantidade enorme fica dentro do que o escopo aceita', () => {
    const { previsto, materiais, ...r } = escopoDoItem(modelo, { quantidadeMilesimos: 1_000_000_000 });
    expect(zModeloEscopo.safeParse({ ...r, previsto, materiais }).success).toBe(true);
  });
});
describe('retiradas do escopo', () => {
  it('conta EPI que saiu e atividade obrigatória que saiu ou virou opcional', () => {
    expect(retiradasDoEscopo(modelo, { epis: ['capacete '], atividades: [{ texto: 'Bloquear energia', obrigatoria: false }] })).toEqual({ epis: ['Luvas'], atividades: ['Bloquear energia'] });
  });
  it('tirar opcional, incluir itens ou não ajustar nada não conta', () => {
    const nada = { epis: [], atividades: [] };
    expect(retiradasDoEscopo(modelo, null)).toEqual(nada);
    expect(retiradasDoEscopo(modelo, { epis: ['Luvas', 'Capacete', 'Cinto'], atividades: [{ texto: 'Bloquear  energia', obrigatoria: true }, { texto: 'Nova', obrigatoria: true }] })).toEqual(nada);
  });
});
