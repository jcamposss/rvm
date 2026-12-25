import { hojeSP, type MapaImportacao, somarDias } from '@rrvm/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Banco, abrirBanco } from '../src/db/cliente.ts';
import { criarAdmin } from '../src/db/iniciais.ts';
import * as t from '../src/db/schema.ts';
import { confirmar, descartar, linhas, obter, simular, unificar } from '../src/importador/index.ts';
import { analisarCodigo, lerData, parearNotas, separarNomes, separarOs } from '../src/importador/limpeza.ts';
import { lerMapa } from '../src/importador/mapas.ts';
import { sugerirUnificacoes } from '../src/importador/nomes.ts';
import { ErroPlanilha, LIMITES } from '../src/importador/xlsx.ts';
import { mapaComercial, mapaControladoria, mapaPlanejamento, mapaSuporte, planilha, type Valor, zip } from './planilha.ts';

const HOJE = '2026-12-01';
describe('limpeza', () => {
  it('datas', () => {
    expect(lerData(46023)).toEqual({ valor: '2026-01-01' });
    expect(lerData('19/03/2026').valor).toBe('2026-03-19');
    expect(lerData('10/02/206').aviso).toMatch(/inválida/);
    expect(lerData(42000).aviso).toMatch(/fora de 2025/);
    expect(lerData('02/12/2026', { real: HOJE }).aviso).toMatch(/futura/);
    expect(lerData({ erro: '#REF!' })).toEqual({ valor: null, aviso: 'célula com erro #REF!' });
    expect(lerData(undefined)).toEqual({ valor: null });
  });
  it('técnicos e OS de papel', () => {
    expect(separarNomes('FULANO/ beltrano E Sicrano + Fulano').valor).toEqual(['FULANO', 'beltrano', 'Sicrano']);
    expect(separarNomes('10/02/2026').valor).toBeNull();
    expect(separarOs('9001/ 9002 / 5 a 7/-')).toEqual({ valor: ['9001', '9002', '5 a 7'], aviso: expect.stringContaining('-') });
  });
  it('notas e emissões', () => {
    const n = (a: Valor, b: Valor) => parearNotas(a ?? undefined, b ?? undefined, HOJE).notas.map((x) => `${x.numero}=${x.data}`);
    expect(n('9001/9002', 46023)).toEqual(['9001=2026-01-01', '9002=2026-01-01']);
    expect(n('9003/9004', '10/02/2026-11/03/2026')).toEqual(['9003=2026-02-10', '9004=2026-03-11']);
    expect(n('91/92 - 93', '10/02/2026- 11/03/2026')).toEqual(['91=2026-02-10', '92=2026-02-10', '93=2026-03-11']);
    expect(n('1/2/3', '06/02/2026 - 20/02/2026')).toEqual(['1=null', '2=null', '3=null']);
    expect(n('94 e 95', '10/02/2026 - 11/03/2026')).toEqual(['94=2026-02-10', '95=2026-03-11']);
    expect(n('96', '10/02/206')).toEqual(['96=null']);
    expect(n('ver depois', 46023)).toEqual([]);
  });
  it('códigos ERP', () => {
    expect(analisarCodigo('700A', 2026)).toEqual({ base: '700', indice: 0, mes: null });
    expect(analisarCodigo('700AA', 2026)).toEqual({ base: '700', indice: 26, mes: null });
    expect(analisarCodigo('600JAN', 2026)).toEqual({ base: '600', indice: 0, mes: '2026-01' });
    expect(analisarCodigo('800B-MAIO', 2026)).toEqual({ base: '800', indice: 1, mes: '2026-05' });
    expect(analisarCodigo('987', 2026)).toEqual({ base: '987', indice: 0, mes: null });
  });
  it('sugere nomes parecidos sem juntar o que é diferente', () => {
    const s = (tipo: 'cliente' | 'profissional', nomes: string[], ex: { id: string; nome: string }[] = []) => sugerirUnificacoes(tipo, new Map(nomes.map((n) => [n, 1])), ex).map((g) => g.grafias);
    expect(s('cliente', ['ACME UNIDADE 3', 'ACME UNIDADE 4', 'ACME - I', 'ACME - II'])).toEqual([]);
    expect(s('cliente', ['AIR FICTICIA', 'AIRFICTICIA', 'FICTICIA NORTE'])).toEqual([['AIR FICTICIA', 'AIRFICTICIA']]);
    expect(s('profissional', ['JOSE PEDRO', 'JOSE OTAVIO', 'JOSE P.', 'JOSE FELIPE', 'JOSEPEDRO', 'JOSE'])).toEqual([['JOSE P.', 'JOSE PEDRO', 'JOSEPEDRO']]);
    expect(s('profissional', ['Beltrana', 'BELTRANA'])).toEqual([]); // só muda a caixa: já é o mesmo nome
    const g = sugerirUnificacoes('profissional', new Map([['Beltrano S.', 1]]), [{ id: 'x', nome: 'Beltrano Silva' }]);
    expect(g).toEqual([{ grafias: ['Beltrano S.'], nomeSugerido: 'Beltrano Silva', destino: { id: 'x', nome: 'Beltrano Silva' } }]);
  });
});

describe('arquivo malicioso ou errado', () => {
  const ler = (b: Buffer) => () => lerMapa('comercial', b, HOJE);
  it('recusa com mensagem clara', () => {
    expect(ler(Buffer.from('não é zip, mas tem mais de vinte e dois bytes'))).toThrow(ErroPlanilha);
    expect(ler(mapaSuporte([]))).toThrow(/formato esperado/);
    expect(ler(planilha([['ERP']], '<!DOCTYPE x [<!ENTITY a "b">]>'))).toThrow(/não permitido/);
    expect(ler(planilha(Array.from({ length: LIMITES.linhas + 2 }, (_, i) => [i])))).toThrow(/linhas/);
    const inteiro = mapaComercial([['Empresa Fictícia', '2026-01-05', 'SPOT', 1, 'Insp.', '100A', 1]]);
    for (let i = 30; i < inteiro.length; i += 97) expect(ler(inteiro.subarray(0, i))).toThrow(ErroPlanilha);
  });
  it('zip bomb: respeita o limite mesmo com tamanho declarado falso', () => {
    const bomba = '0'.repeat(LIMITES.abertoBytes + 1000);
    const partes = { 'xl/workbook.xml': '<workbook><sheets/></workbook>', 'xl/_rels/workbook.xml.rels': bomba };
    expect(ler(zip(partes))).toThrow(/grande demais/);
    expect(ler(zip(partes, 10))).toThrow(/grande demais/);
  });
});

describe('importação completa', () => {
  let b: Banco, autorId: string;
  beforeAll(async () => { b = await abrirBanco({ memoria: true }); await criarAdmin(b.db, { email: 'a@exemplo.com', senha: 'senha-de-teste' }); autorId = (await b.db.select().from(t.usuarios))[0]!.id; }, 60_000);
  afterAll(() => b.fechar());
  const hoje = hojeSP();
  const mes = hoje.slice(0, 4);
  const passado = (n: number) => somarDias(hoje, -n);
  const com: Valor[][] = [
    ['Metal Fictícia', passado(60), 'SPOT', '2', 'Calib.PSV', '500A', 8, { erro: '#REF!' }],
    ['METAL FICTÍCIA', passado(60), 'SPOT', 1, 'Insp.', ' 500B ', 2],
    ['Papel Inventado', passado(50), 'CONTRATO', 30, 'Acerto de NF', '600JAN', 0],
    ['Papel Inventada', passado(50), 'CANCELADO', 1, 'Manut.', 700, 1, null, null, 'CANCELADO'],
    ['Papel Inventado', passado(50), 'SPOT', 1, 'Insp.', '800A', 1], ['Papel Inventado', passado(50), 'SPOT', 1, 'Insp.', '800A', 3],
    ['Papel Inventado', passado(50), 'SPOT', 1, 'Serviço que não existe', '900A', 1],
    [null, null, null, null, null, null, { erro: '#REF!' }],
  ];
  const pl = (exec: Valor = 8): Valor[][] => [ // ordem trocada de propósito: o vínculo é o código
    ['Metal Fictícia', passado(60), 'Insp.', '500B', 2, null, 'x', null, 'fulano', passado(20), passado(20), null, null, 'Ver depois', null, null],
    ['Metal Fictícia', passado(60), 'Calib.PSV', '500A', 8, null, 'x', 'Entregue', 'FULANO SILVA/Beltrano', passado(40), passado(40), passado(39), exec, '21/22', passado(30), 'ok'],
    ['Papel Inventado', passado(50), 'Acerto de NF', '600JAN', 0],
  ];
  const su: Valor[][] = [[null, 'Papel Inventado', '600JAN', 0], [null, 'Metal Fictícia', '500A', 8, 'Sicrana', passado(28), passado(27), passado(26), passado(25), 'nada'], [null, null, null, 0, 'Sicrana', passado(28)]];
  const fi: Valor[][] = [[null, 'Papel Inventado', '600JAN', null, passado(10), 77, '2015-01-12'], [null, 'Metal Fictícia', '500A', passado(26), passado(20), '71/72', passado(20)]];
  const arquivos = (exec: Valor = 8) => [['comercial', mapaComercial(com)], ['planejamento', mapaPlanejamento(pl(exec))], ['suporte', mapaSuporte(su)], ['controladoria', mapaControladoria(fi)]].map(([mapa, conteudo]) => ({ mapa: mapa as MapaImportacao, nome: `${mapa}.xlsx`, conteudo: conteudo as Buffer }));
  const rodar = async (a = arquivos()) => { const s = await simular(b.db, { ano: Number(mes), arquivos: a, autorId }); expect(s.importacao.estado).toBe('simulando'); await s.fim; return obter(b.db, s.importacao.id); };
  const contar = async () => ({ clientes: await b.db.$count(t.clientes), escopos: await b.db.$count(t.escopos), atendimentos: await b.db.$count(t.atendimentos), documentos: await b.db.$count(t.documentos), notas: await b.db.$count(t.notas), prof: await b.db.$count(t.profissionais), usuarios: await b.db.$count(t.usuarios) });
  const escopo = async (codigo: string) => (await b.db.select().from(t.escopos).innerJoin(t.escoposCalculados, eq(t.escoposCalculados.escopoId, t.escopos.id)).where(eq(t.escopos.codigo, codigo)))[0]!;
  let id: string;

  it('simula sem gravar e lista os problemas por linha', async () => {
    const d = await rodar();
    id = d.id;
    expect(d.erro).toBeNull();
    expect(d.estado).toBe('simulada');
    expect(d.resumo).toMatchObject({ criados: 4, atualizados: 0, ignorados: 1, revisar: 2 });
    expect((await contar()).escopos).toBe(0);
    expect(d.unificacoes.map((g) => g.grafias)).toEqual([['Papel Inventada', 'Papel Inventado'], ['FULANO SILVA', 'fulano']]);
    const l = await linhas(b.db, id, { comProblema: true, pagina: 1, porPagina: 100 });
    const texto = l.itens.map((x) => `${x.mapa} ${x.linha} ${x.codigo} ${x.situacao}: ${x.problemas.map((p) => p.mensagem).join('; ')}`).join('\n');
    expect(texto).toMatch(/comercial 8 800A revisar: Código repetido/);
    expect(texto).toMatch(/900A revisar: Serviço fora do catálogo/);
    expect(texto).toMatch(/suporte 6 null ignorado: Linha preenchida sem código/);
    expect(texto).toMatch(/controladoria 4 600JAN criado: Envio ao Suporte: data fora/);
    expect((await linhas(b.db, id, { q: 'metal ficticia', pagina: 1, porPagina: 25 })).total).toBe(4);
  });
  it('exige decidir os nomes antes de confirmar', async () => {
    await expect(confirmar(b.db, id, autorId)).rejects.toMatchObject({ codigo: 'regra_violada' });
    const g = (await obter(b.db, id)).unificacoes;
    await expect(unificar(b.db, id, [{ id: g[0]!.id, aceito: true, nome: 'X', destinoId: null, grafias: ['Outro'] }])).rejects.toMatchObject({ codigo: 'regra_violada' });
    const d = await unificar(b.db, id, g.map((x) => ({ id: x.id, aceito: true, nome: x.tipo === 'cliente' ? 'Papel Inventado' : 'Fulano Silva', destinoId: null, grafias: x.grafias })));
    expect(d.unificacoes.every((x) => x.aceito)).toBe(true);
  });
  it('grava ligando pelo código, com status recalculado', async () => {
    const c = await confirmar(b.db, id, autorId);
    expect(c.importacao.estado).toBe('gravando');
    await c.fim;
    const d = await obter(b.db, id);
    expect(d.erro).toBeNull();
    expect(d.estado).toBe('confirmada');
    expect(await contar()).toEqual({ clientes: 2, escopos: 4, atendimentos: 2, documentos: 1, notas: 3, prof: 2, usuarios: 2 });
    const a = await escopo('500A');
    expect(a.escopos).toMatchObject({ previstoCertificado: 8, previstoRelatorio: null, material: 'entregue', grupo: 'instrumentacao', valorCentavos: null });
    expect(a.escopos_calculados).toMatchObject({ status: 'finalizado', statusSuporte: 'finalizado', envioCliente: passado(25), termino: passado(39), situacaoFaturamento: 'valor_nao_informado' });
    expect((await escopo('500B')).escopos_calculados.status).toBe('em_atendimento');
    expect((await escopo('600JAN')).escopos).toMatchObject({ mesReferencia: `${mes}-01`, exigeCampo: false, devolucaoSuporte: null });
    expect((await escopo('700')).escopos_calculados.status).toBe('cancelado');
    const equipe = await b.db.select({ nome: t.profissionais.nome, papel: t.atendimentoEquipe.papel }).from(t.atendimentoEquipe).innerJoin(t.profissionais, eq(t.profissionais.id, t.atendimentoEquipe.profissionalId)).orderBy(t.profissionais.nome, t.atendimentoEquipe.papel);
    expect(equipe.map((x) => `${x.nome}:${x.papel}`)).toEqual(['Beltrano:auxiliar', 'Fulano Silva:responsavel', 'Fulano Silva:responsavel']);
    expect((await b.db.select().from(t.usuarios).where(eq(t.usuarios.ativo, false)))[0]).toMatchObject({ nome: 'Sicrana', senhaHash: 'sem-senha' });
    expect((await b.db.select().from(t.configuracoes))[0]!.proximoNumeroProposta).toBe(701);
    // confirmar de novo não faz nada
    await (await confirmar(b.db, id, autorId)).fim;
    expect((await contar()).escopos).toBe(4);
  });
  it('repetir o arquivo não duplica nem pergunta de novo', async () => {
    const antes = await contar();
    const d = await rodar();
    expect(d.resumo).toMatchObject({ criados: 0, atualizados: 0, ignorados: 5, revisar: 2 });
    expect(d.unificacoes).toEqual([]);
    await (await confirmar(b.db, d.id, autorId)).fim;
    expect((await obter(b.db, d.id)).estado).toBe('confirmada');
    expect(await contar()).toEqual(antes);
  });
  it('planilha nova atualiza, inclusive com um mapa só', async () => {
    const antes = await contar();
    const d = await rodar([arquivos(6)[1]!]);
    expect(d.resumo).toMatchObject({ criados: 0, atualizados: 1, revisar: 0 });
    await (await confirmar(b.db, d.id, autorId)).fim;
    expect((await obter(b.db, d.id)).estado).toBe('confirmada');
    expect(await contar()).toEqual(antes);
    const a = await escopo('500A');
    expect(a.escopos_calculados).toMatchObject({ status: 'reagendar', executado: 6, liberado: 6 });
    expect(await b.db.$count(t.notaEscopos)).toBe(3);
  });
  it('não sobrescreve o que foi alterado no sistema', async () => {
    await b.db.update(t.escopos).set({ observacao: 'Editado', versao: sql`${t.escopos.versao} + 1` }).where(eq(t.escopos.codigo, '500A'));
    const d = await rodar();
    expect(d.resumo).toMatchObject({ atualizados: 0, revisar: 3 });
    await (await confirmar(b.db, d.id, autorId)).fim;
    expect((await escopo('500A')).escopos.observacao).toBe('Editado');
  });
  it('descartar encerra; arquivo errado vira falha com mensagem', async () => {
    const d = await rodar();
    expect((await descartar(b.db, d.id)).estado).toBe('descartada');
    await expect(confirmar(b.db, d.id, autorId)).rejects.toMatchObject({ codigo: 'transicao_invalida' });
    const f = await rodar([{ mapa: 'suporte', nome: 'x.xlsx', conteudo: mapaComercial(com) }]);
    expect(f).toMatchObject({ estado: 'falhou', erro: expect.stringContaining('Suporte ao Cliente') });
  });
});
