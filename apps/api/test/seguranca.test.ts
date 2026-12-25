/** Regressão dos achados de docs/08-seguranca.md. Cada teste falhava antes da correção, salvo os marcados "já valia". */
import { hojeSP, type NomeRota, registroVazio } from '@rrvm/shared';
import { eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as t from '../src/db/schema.ts';
import { HASH_FALSO, SENHA_INUTILIZAVEL } from '../src/db/senha.ts';
import { simular } from '../src/importador/index.ts';
import { lerPlanilha } from '../src/importador/xlsx.ts';
import { enquantoNaoMuda } from '../src/nucleo/cache.ts';
import { semDados } from '../src/nucleo/comum.ts';
import { type Ambiente, aprovada, arquivoPdf, assinaturaPng, envio, executar, imagem, momento, previsto, subir } from './apoio.ts';
import { mapaComercial, zip } from './planilha.ts';

let a: Ambiente;
let os: Awaited<ReturnType<typeof aprovada>>['os'];
let clienteId: string;
const hoje = hojeSP();
beforeAll(async () => {
  a = await subir();
  const s = (await a.ok('comercial', 'servicos.listar', { query: { q: 'Manut' } }))[0]!;
  const r = await aprovada(a, [1, 2, 3].map(() => ({ servicoId: s.id, unitarioCentavos: 100_000, previsto: previsto(1) })));
  os = r.os; clienteId = r.cliente.id;
}, 120_000);
afterAll(() => a.fechar());
const contem = async (quem: string, nome: NomeRota, marca: string, e: object = {}) => {
  const r = await a.chamar(quem, nome, e);
  expect(r.status, `${quem} ${nome}`).toBe(200);
  return r.bruto.toString().includes(marca);
};
const versaoDe = async (id: string) => (await a.ok('admin', 'escopos.obter', { params: { id } })).versao;

describe('valores não vazam por texto', () => {
  it('motivo de valor, nota e faturamento some para quem não lê valores', async () => {
    const id = os.escopos[0]!.id;
    const params = { id };
    await a.ok('comercial', 'escopos.alterarValor', { params, corpo: { versao: await versaoDe(id), valorCentavos: 90_000, motivo: 'MARCAVALOR baixou para 900' } });
    await executar(a, os.id, [{ escopoId: id, relatorio: 1 }]);
    await a.ok('planejamento', 'escopos.liberarTecnicamente', { params, corpo: { versao: await versaoDe(id), tipo: 'total', data: hoje } });
    await a.ok('suporte', 'escopos.enviarControladoria', { params, corpo: { versao: await versaoDe(id), data: hoje, confirmacoes: ['envio_com_pendencia'], motivoConfirmacao: 'sem documentos' } });
    const n = await a.ok('controladoria', 'notas.criar', { corpo: { emitenteCnpj: '11222333000181', tipo: 'servico', numero: '901', dataEmissao: hoje, clienteId, valorBrutoCentavos: 80_000, alocacoes: [{ escopoId: id, valorCentavos: 80_000 }] } });
    await a.ok('controladoria', 'escopos.encerrarFaturamento', { params, corpo: { versao: await versaoDe(id), motivo: 'MARCAVALOR faltam 100 reais' } });
    await a.ok('controladoria', 'escopos.reabrirFaturamento', { params, corpo: { versao: await versaoDe(id), motivo: 'MARCAVALOR reabre 100 reais' } });
    await a.ok('controladoria', 'notas.cancelar', { params: { id: n.id }, corpo: { versao: n.versao, data: hoje, motivo: 'MARCAVALOR nota de 800' } });
    for (const p of ['planejamento', 'suporte', 'qualidade']) {
      expect(await contem(p, 'os.linhaTempo', 'MARCAVALOR', { params: { id: os.id } }), p).toBe(false);
      expect(await contem(p, 'escopos.historico', 'MARCAVALOR', { params }), p).toBe(false);
    }
    for (const r of ['auditoria.listar', 'auditoria.csv'] as const) expect(await contem('qualidade', r, 'MARCAVALOR', r === 'auditoria.listar' ? { query: { porPagina: 100 } } : {}), r).toBe(false);
    for (const p of ['controladoria', 'diretoria', 'admin']) expect(await contem(p, 'os.linhaTempo', 'MARCAVALOR', { params: { id: os.id } }), p).toBe(true);
  });
  it('pendência de documento sensível: só quem vê o documento ou corrige lê o motivo', async () => {
    const id = os.escopos[1]!.id;
    const c = await executar(a, os.id, [{ escopoId: id, relatorio: 1 }], { auxiliar: 'auxiliar' });
    let d = await a.ok('tecnico', 'documentos.registrar', { params: { id }, corpo: { tipo: 'relatorio', quantidade: 1, titulo: 'PPP', sensivel: true, atendimentoId: c.id } });
    d = await a.ok('tecnico', 'documentos.enviarArquivo', { params: { id: d.id }, corpo: { versao: d.versao }, arquivos: arquivoPdf });
    await a.ok('planejamento', 'escopos.liberarTecnicamente', { params: { id }, corpo: { versao: await versaoDe(id), tipo: 'total', data: hoje } });
    d = await a.ok('suporte', 'documentos.iniciarRevisao', { params: { id: d.id }, corpo: { versao: (await a.ok('suporte', 'documentos.obter', { params: { id: d.id } })).versao } });
    await a.ok('suporte', 'documentos.apontarPendencia', { params: { id: d.id }, corpo: { versao: d.versao, destino: 'tecnico', motivo: 'MARCASAUDE do trabalhador' } });
    const rotas: [NomeRota, object][] = [['os.linhaTempo', { params: { id: os.id } }], ['os.obter', { params: { id: os.id } }], ['documentos.obter', { params: { id: d.id } }], ['documentos.listar', {}], ['campo.obter', { params: { id: c.id } }]];
    for (const p of ['comercial', 'qualidade', 'diretoria']) for (const [r, e] of rotas) expect(await contem(p, r, 'MARCASAUDE', e), `${p} ${r}`).toBe(false);
    for (const p of ['qualidade', 'diretoria']) expect(await contem(p, 'auditoria.listar', 'MARCASAUDE', { query: { porPagina: 100 } }), p).toBe(false);
    for (const r of [rotas[2]!, rotas[4]!]) expect(await contem('auxiliar', r[0], 'MARCASAUDE', r[1])).toBe(false);
    expect(await contem('tecnico', 'campo.obter', 'MARCASAUDE', { params: { id: c.id } })).toBe(true);
    expect(await contem('suporte', 'documentos.obter', 'MARCASAUDE', { params: { id: d.id } })).toBe(true);
  });
});

describe('técnico', () => {
  it('auxiliar só fotografa e aponta as próprias horas; o mesmo envio com outro usuário não reaproveita a resposta (já valia)', async () => {
    const at = await a.ok('planejamento', 'atendimentos.criar', { corpo: { osId: os.id, escopoIds: [os.escopos[2]!.id], responsavelId: a.ids.tecnico!.profissional, auxiliarIds: [a.ids.auxiliar!.profissional], dataInicio: hoje, dataFim: hoje, encaminhar: true, confirmacoes: ['conflito_agenda'], motivoConfirmacao: 'teste de papel' } });
    const params = { id: at.id };
    const v = { versao: at.versao };
    const corpos: Partial<Record<NomeRota, object>> = {
      'campo.iniciar': { ...v, ...momento() }, 'campo.pausar': { ...v, motivo: 'pausa de teste', ...momento() }, 'campo.retomar': { ...v, ...momento() }, 'campo.concluir': { ...v, ...momento() }, 'campo.naoRealizado': { ...v, motivo: 'motivo de teste' }, 'campo.salvarRegistro': { ...v, registro: registroVazio() },
      'campo.registrarOcorrencia': { tipo: 'atraso', texto: 'x', em: momento().em }, 'campo.dispensarAssinatura': { ...v, tipo: 'ausente', observacao: 'ninguém lá' }, 'campo.salvarApontamento': { versao: 0, profissionalId: a.ids.tecnico!.profissional },
      'campo.assinar': { ...v, papel: 'tecnico', nome: 'x', imagemPng: await assinaturaPng(), emAparelho: momento().em, offline: false, textoAceiteVersao: 1 },
    };
    for (const [n, c] of Object.entries(corpos)) expect((await a.chamar('auxiliar', n as NomeRota, { params, corpo: { ...envio(), ...c } })).status, n).toBe(403);
    const corpo = { ...envio(), ...v, ...momento(5) };
    expect((await a.chamar('tecnico', 'campo.iniciar', { params, corpo })).status).toBe(200);
    expect((await a.chamar('tecnico2', 'campo.iniciar', { params, corpo })).status).toBe(404);
    expect((await a.chamar('admin', 'campo.iniciar', { params, corpo })).status).toBe(409);
  });
});

describe('entrada', () => {
  it('conta inexistente ou sem senha gasta o mesmo que senha errada', async () => {
    expect(HASH_FALSO.split('$').slice(0, 4)).toEqual((await a.db.select().from(t.usuarios).limit(1))[0]!.senhaHash.split('$').slice(0, 4));
    await a.db.insert(t.usuarios).values({ nome: 'Importada', email: 'importada@exemplo.test', senhaHash: SENHA_INUTILIZAVEL });
    const medir = async (email: string) => { const v: number[] = []; for (let i = 0; i < 3; i++) { const t0 = performance.now(); expect((await a.app.inject({ method: 'POST', url: '/api/auth/entrar', payload: { email, senha: 'senha errada' } })).statusCode).toBe(401); v.push(performance.now() - t0); } return Math.min(...v); };
    const real = await medir('qualidade@exemplo.test');
    for (const e of ['ninguem@exemplo.test', 'importada@exemplo.test']) expect(await medir(e), e).toBeGreaterThan(real / 3);
  });
  it('a sessão acaba em 30 dias mesmo com uso; valor plantado no cookie não vira sessão', async () => {
    const r = await a.app.inject({ method: 'POST', url: '/api/auth/entrar', payload: { email: 'diretoria@exemplo.test', senha: 'senha-de-teste-1' }, cookies: { rrvm_sessao: 'plantado' } });
    const c = r.cookies.find((x) => x.name === 'rrvm_sessao')!;
    expect(c).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
    expect(c.value).not.toBe('plantado');
    a.cookies.set('diretoria', c.value);
    await a.db.update(t.sessoes).set({ criadoEm: new Date(Date.now() - 31 * 86_400_000) }).where(eq(t.sessoes.usuarioId, a.ids.diretoria!.usuario));
    expect((await a.chamar('diretoria', 'auth.eu')).status).toBe(401);
    await a.entrar('diretoria');
  });
  it('caractere nulo, ano 0 e injeção em ordenar são 400, nunca 500', async () => {
    for (const [n, query] of [['busca', { q: 'ab\0c' }], ['escopos.listar', { q: '\0' }], ['escopos.listar', { de: '0000-01-01' }], ['auditoria.listar', { entidadeId: '\0' }], ['indicadores.painel', { mes: '0000-01' }], ['escopos.listar', { ordenar: 'codigo; drop table escopos' }], ['escopos.listar', { direcao: 'asc--' }]] as [NomeRota, object][])
      expect((await a.chamar('admin', n, { query: query as Record<string, unknown> })).status, `${n} ${JSON.stringify(query)}`).toBe(400);
    expect((await a.chamar('comercial', 'clientes.criar', { corpo: { razaoSocial: 'Nulo \0 Ltda' } })).status).toBe(400);
    expect((await a.ok('admin', 'escopos.listar', { query: { q: "' or 1=1 --" } })).total).toBe(0);
    expect((await a.ok('admin', 'clientes.listar', { query: { q: '%' } })).total).toBe(0);
  });
});

describe('arquivos', () => {
  const mandar = (nome: string, tipo: string, conteudo: Buffer) => a.chamar('planejamento', 'atendimentos.anexar', { params: { id: atendimento }, corpo: { finalidade: 'outro' }, arquivos: [{ campo: 'arquivo', nome, tipo, conteudo }] });
  let atendimento = '';
  beforeAll(async () => { atendimento = (await a.db.select({ id: t.atendimentos.id }).from(t.atendimentos).limit(1))[0]!.id; });
  it('SVG, HTML disfarçado e imagem bomba são recusados; o que entra sai sem script e com cabeçalhos seguros (já valia)', async () => {
    const html = Buffer.from('<html><script>alert(1)</script>');
    for (const [n, tipo, b] of [['a.svg', 'image/svg+xml', html], ['a.png', 'image/png', html], ['a.pdf', 'application/pdf', html]] as const) expect((await mandar(n, tipo, b)).status, n).toBe(415);
    const bomba = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: '#fff' }, limitInputPixels: false }).png().toBuffer();
    expect((await mandar('bomba.png', 'image/png', bomba)).status).toBe(415);
    const f = await mandar('x".html', 'image/jpeg', Buffer.concat([await imagem(), html]));
    const r = await a.app.inject({ url: f.corpo.url, cookies: { rrvm_sessao: a.cookies.get('planejamento')! } });
    expect(r.rawPayload.includes('script') || r.rawPayload.includes('SEGREDO-EXIF')).toBe(false);
    expect(r.headers).toMatchObject({ 'content-type': 'image/jpeg', 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' });
    expect(r.headers['content-security-policy']).toContain("default-src 'none'");
    expect(r.headers['content-disposition']).toMatch(/^inline; filename\*=UTF-8''[\w.%-]+$/);
  });
  it('planilha pequena com milhões de marcas para no limite', () => {
    const x = zip({ 'xl/workbook.xml': '<workbook><sheets><sheet name="A" r:id="r1"/></sheets></workbook>', 'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="r1" Target="s.xml"/></Relationships>', 'xl/s.xml': `<sheetData><row>${'<c/>'.repeat(6_500_000)}` });
    expect(x.length).toBeLessThan(100_000);
    expect(() => lerPlanilha(x, () => true)).toThrow(/grande demais/);
  });
});

describe('registros do servidor', () => {
  it('erro de banco vai para o log sem os parâmetros', async () => {
    const e = await a.db.insert(t.usuarios).values({ nome: 'Pessoa Sigilosa', email: 'admin@exemplo.test', senhaHash: 'HASHSECRETO' }).catch((x: unknown) => x);
    expect(String((e as Error).message)).toContain('HASHSECRETO');
    expect(JSON.stringify(semDados(e))).not.toMatch(/HASHSECRETO|Sigilosa|exemplo\.test/);
    const v = await a.db.execute(sql`select ${'Pessoa Sigilosa'}::uuid`).catch((x: unknown) => x);
    expect(JSON.stringify(semDados(v))).not.toContain('Sigilosa');
  });
  it('falha do importador não escreve nomes no console', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await a.db.execute(sql`alter table importacao_linhas add constraint falha_de_teste check (linha < 0) not valid`);
    const { fim } = await simular(a.db, { ano: 2026, autorId: a.ids.admin!.usuario, arquivos: [{ mapa: 'comercial', nome: 'c.xlsx', conteudo: mapaComercial([['CLIENTE SIGILOSO', '2026-01-05', 'SPOT', 1, 'Manut.', '99001A', 1]]) }] });
    await fim;
    await a.db.execute(sql`alter table importacao_linhas drop constraint falha_de_teste`);
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls.flat().join(' ')).toMatch(/falha_de_teste/);
    expect(log.mock.calls.flat().join(' ')).not.toMatch(/SIGILOSO/);
    log.mockRestore();
  });
});

describe('cache enquanto o banco não muda', () => {
  it('junta pedidos iguais, refaz depois de qualquer gravação e não guarda erro', async () => {
    let n = 0;
    const contar = () => enquantoNaoMuda(a.db, 'teste', async () => ++n);
    expect(await Promise.all([contar(), contar(), contar()])).toEqual([1, 1, 1]);
    await a.db.insert(t.auditoria).values({ acao: 'alterar', entidade: 'escopo', resumo: 'Outra pessoa gravou' });
    expect(await contar()).toBe(2);
    await expect(enquantoNaoMuda(a.db, 'erro', () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    expect(await enquantoNaoMuda(a.db, 'erro', async () => 'ok')).toBe('ok');
  });
  it('indicador lançado aparece no painel e no histórico na hora', async () => {
    const mes = hoje.slice(0, 7);
    const ver = async () => [(await a.ok('qualidade', 'indicadores.painel')).indicadores.find((i) => i.codigo === 'nao_conformidades')!.valor, (await a.ok('qualidade', 'indicadores.historico', { params: { codigo: 'nao_conformidades' } })).pontos.at(-1)!.valor];
    expect(await ver()).toEqual([null, null]);
    await a.ok('qualidade', 'indicadores.lancar', { params: { codigo: 'nao_conformidades', periodo: mes }, corpo: { valor: 3, versao: null } });
    expect(await ver()).toEqual([3, 3]);
  });
});
