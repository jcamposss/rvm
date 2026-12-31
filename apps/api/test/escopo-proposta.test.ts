import { type ModeloTecnico, somarMeses } from '@rrvm/shared';
import { eq, sql } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as t from '../src/db/schema.ts';
import { type Ambiente, criarCliente, previsto, servicoPorNome, subir, uuid } from './apoio.ts';

let a: Ambiente;
beforeAll(async () => { a = await subir(); }, 120_000);
afterAll(() => a.fechar());
const tecnicoDe = (m: ModeloTecnico): ModeloTecnico => ({ atividades: m.atividades, materiais: m.materiais, ferramentas: m.ferramentas, epis: m.epis, instrumentos: m.instrumentos, profissionais: m.profissionais });
const corpo = async (itens: object[], extra = {}) => ({ corpo: { clienteId: (await criarCliente(a)).id, tipo: 'SPOT', validade: '2099-12-31', itens, ...extra } }) as never;
async function aprovar(p: { id: string; versao: number }) {
  const e = await a.ok('comercial', 'propostas.enviar', { params: { id: p.id }, corpo: { versao: p.versao } });
  const r = await a.ok('comercial', 'propostas.aprovar', { params: { id: p.id }, corpo: { versao: e.versao } });
  const os = await a.ok('admin', 'os.obter', { params: { id: r.os!.id } });
  return Promise.all(os.escopos.map((x) => a.ok('planejamento', 'escopos.obter', { params: { id: x.id } })));
}

describe('escopo definido na proposta', () => {
  it('cotou 10 calibrações: 10 certificados e 10 etiquetas, sem ninguém digitar', async () => {
    const s = await servicoPorNome(a, 'Calib.PSV');
    const p = await a.ok('comercial', 'propostas.criar', await corpo([{ servicoId: s.id, unitarioCentavos: 100, quantidadeMilesimos: 10_000 }]));
    expect(p.itens[0]!.escopoPronto!.previsto.certificado).toBe(10);
    const [e] = await aprovar(p);
    expect(e!.previsto).toEqual(previsto(0, 10));
    expect(e!.materiais.find((m) => m.descricao.startsWith('Etiqueta'))).toEqual({ descricao: 'Etiqueta de identificação', quantidadeMilesimos: 10_000, unidade: 'un' });
    expect(e!.epis).toEqual(s.modelo.epis);
  });

  it('incluir é livre; tirar EPI ou atividade obrigatória pede motivo, que chega ao Planejamento', async () => {
    const s = await servicoPorNome(a, 'Eletr.');
    const base = tecnicoDe(s.modelo);
    const item = { servicoId: s.id, unitarioCentavos: 100 };
    await a.ok('comercial', 'propostas.criar', await corpo([{ ...item, escopo: { ...base, epis: [...base.epis, 'Colete'] } }]));
    const menos = { ...base, epis: base.epis.slice(1), atividades: [...base.atividades, { texto: 'Trocar o quadro 3', obrigatoria: true }] };
    const r = await a.chamar('comercial', 'propostas.criar', await corpo([{ ...item, escopo: menos }]));
    expect([r.status, r.corpo.erro!.campos![0]!.caminho]).toEqual([422, 'itens.0.motivoEscopo']);
    const semObrigatoria = { ...base, atividades: base.atividades.map((x) => ({ ...x, obrigatoria: false })) };
    expect((await a.chamar('comercial', 'propostas.criar', await corpo([{ ...item, escopo: semObrigatoria }]))).status).toBe(422);
    const p = await a.ok('comercial', 'propostas.criar', await corpo([{ ...item, escopo: menos, motivoEscopo: 'Cliente fornece o capacete' }]));
    const [e] = await aprovar(p);
    expect(e!.epis).toEqual(menos.epis);
    expect(e!.atividades.at(-1)!.texto).toBe('Trocar o quadro 3');
    const h = await a.ok('planejamento', 'escopos.historico', { params: { id: e!.id } });
    expect(h[0]).toMatchObject({ motivo: 'Cliente fornece o capacete', alteracoes: [{ antes: `EPI: ${base.epis[0]}` }] });
    // O ajuste é só desta proposta.
    expect((await servicoPorNome(a, 'Eletr.')).modelo).toEqual(s.modelo);
  });

  it('ajuste sobrevive à edição e à nova revisão; motivo some quando nada foi tirado', async () => {
    const s = await servicoPorNome(a, 'Manut.');
    const escopo = { ...tecnicoDe(s.modelo), ferramentas: ['Só esta'] };
    let p = await a.ok('comercial', 'propostas.criar', await corpo([{ servicoId: s.id, unitarioCentavos: 100, escopo, motivoEscopo: 'sobrou aqui' }]));
    expect([p.itens[0]!.escopo!.ferramentas, p.itens[0]!.motivoEscopo]).toEqual([['Só esta'], null]);
    p = await a.ok('comercial', 'propostas.enviar', { params: { id: p.id }, corpo: { versao: p.versao } });
    p = await a.ok('comercial', 'propostas.novaRevisao', { params: { id: p.id }, corpo: { versao: p.versao } });
    expect(p.itens[0]!.escopo!.ferramentas).toEqual(['Só esta']);
  });

  it('serviço ganhou EPI depois da proposta ajustada: aprovar pede nova revisão', async () => {
    const m = (await servicoPorNome(a, 'Insp.')).modelo;
    const dados = { nome: `Inspeção de vaso ${uuid().slice(0, 6)}`, grupo: 'inspecao', exigeCampo: true, modelo: m } as const;
    const s = await a.ok('planejamento', 'servicos.criar', { corpo: dados as never });
    let p = await a.ok('comercial', 'propostas.criar', await corpo([{ servicoId: s.id, unitarioCentavos: 100, escopo: tecnicoDe(m) }]));
    p = await a.ok('comercial', 'propostas.enviar', { params: { id: p.id }, corpo: { versao: p.versao } });
    await a.ok('planejamento', 'servicos.atualizar', { params: { id: s.id }, corpo: { ...dados, ativo: true, versao: s.versao, modelo: { ...m, epis: [...m.epis, 'Cinto'] } } as never });
    const r = await a.chamar('comercial', 'propostas.aprovar', { params: { id: p.id }, corpo: { versao: p.versao } });
    expect([r.status, r.corpo.erro!.mensagem]).toEqual([422, expect.stringContaining('Cinto')]);
  });

  it('o comercial cadastra o serviço com o escopo dele e cota em contrato: cada mês nasce pronto', async () => {
    const modelo = { atividades: [{ texto: 'Calibrar balança', obrigatoria: true }], materiais: [{ descricao: 'Lacre', quantidadeMilesimos: 2000, unidade: 'un', porUnidade: true }], epis: ['Luvas'], previsto: { certificado: 1 }, previstoPorUnidade: ['certificado'], diasPlanejados: 1 };
    const s = await a.ok('comercial', 'servicos.criar', { corpo: { nome: 'Calibração de balança', grupo: 'instrumentacao', exigeCampo: true, modelo } as never });
    const p = await a.ok('comercial', 'propostas.criar', await corpo([{ servicoId: s.id, unitarioCentavos: 100, quantidadeMilesimos: 4000 }], { tipo: 'CONTRATO', contrato: { mesInicial: somarMeses('2027-01', 0), meses: 3 } }));
    const es = await aprovar(p);
    expect(es).toHaveLength(3);
    for (const e of es) expect([e.previsto.certificado, e.materiais[0]!.quantidadeMilesimos, e.epis]).toEqual([4, 8000, ['Luvas']]);
  });
});

it('migração marca a calibração do catálogo que ninguém editou e poupa a editada', async () => {
  const texto = readFileSync(new URL('../drizzle/0004_escopo_na_proposta.sql', import.meta.url), 'utf8').split('--> statement-breakpoint').at(-1)!;
  const antigo = { previsto: { relatorio: 0, certificado: 1, laudo: 0, art: 0 }, materiais: [{ descricao: 'Etiqueta de identificação', quantidadeMilesimos: 1000, unidade: 'un' }, { descricao: 'Pano', quantidadeMilesimos: 1000, unidade: 'kit' }] };
  const por = (n: string) => eq(t.servicos.nomeMapa, n);
  await a.db.update(t.servicos).set({ modelo: antigo as never, versao: 1 }).where(por('Calib.PI'));
  await a.db.update(t.servicos).set({ modelo: antigo as never, versao: 2 }).where(por('Calib.'));
  await a.db.execute(sql.raw(texto));
  const ler = async (n: string) => (await a.db.select().from(t.servicos).where(por(n)))[0]!.modelo;
  expect(await ler('Calib.PI')).toEqual({ ...antigo, previstoPorUnidade: ['certificado'], materiais: [{ ...antigo.materiais[0], porUnidade: true }, antigo.materiais[1]] });
  expect(await ler('Calib.')).toEqual(antigo);
});
