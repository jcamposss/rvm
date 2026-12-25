import { hojeSP, somarDias, somarMeses, mesDe } from '@rrvm/shared';
import { eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config.ts';
import * as t from '../src/db/schema.ts';
import { type Ambiente, aprovada, criarCliente, envio, executar, imagem, momento, previsto, SENHA, servicoPorNome, subir, uuid } from './apoio.ts';

let a: Ambiente;
beforeAll(async () => { a = await subir(); }, 120_000);
afterAll(() => a.fechar());
const hoje = hojeSP();

describe('acesso', () => {
  it('cookie protegido, cabeçalhos de segurança e Origin conferido', async () => {
    const r = await a.entrar('admin');
    expect(r.cookies[0]).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/' });
    expect(r.headers['content-security-policy']).toMatch(/default-src 'self'.*frame-ancestors 'none'/);
    expect(r.headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' });
    const de = (origin: string) => a.chamar('admin', 'notificacoes.lerTodas', { cabecalhos: { origin } });
    expect((await de('https://malicioso.example')).status).toBe(403);
    expect((await de('null')).status).toBe(403);
    expect((await de('http://localhost:5173')).status).toBe(200);
    config.appUrl = 'https://sistema.example';
    try { expect([(await de('http://localhost:5173')).status, (await de('https://sistema.example')).status]).toEqual([403, 200]); } finally { config.appUrl = null; }
  });
  it('mesma mensagem para senha errada, conta inexistente e inativa; bloqueia no 6º erro, mesmo simultâneo', async () => {
    await a.usuario('bloqueado', ['qualidade']);
    await a.usuario('inativo', ['qualidade']);
    await a.db.update(t.usuarios).set({ ativo: false }).where(eq(t.usuarios.email, 'inativo@exemplo.test'));
    const msg = async (u: string, s?: string) => { const r = await a.entrar(u, s); return [r.statusCode, r.json().erro.mensagem]; };
    expect(await msg('bloqueado', 'errada')).toEqual(await msg('naoexiste', 'errada'));
    expect(await msg('inativo')).toEqual(await msg('naoexiste', 'x'));
    expect((await a.chamar('inativo', 'auth.eu')).status).toBe(401); // a sessão aberta caiu junto
    const r = await Promise.all(Array.from({ length: 12 }, () => a.entrar('bloqueado', 'errada')));
    expect(r.filter((x) => x.statusCode === 401)).toHaveLength(4);
    expect(r.filter((x) => x.statusCode === 429)).toHaveLength(8);
    expect((await a.entrar('bloqueado')).statusCode).toBe(429);
    await a.db.update(t.tentativasLogin).set({ em: sql`em - interval '16 minutes'` }).where(eq(t.tentativasLogin.email, 'bloqueado@exemplo.test'));
    expect((await a.entrar('bloqueado')).statusCode).toBe(200);
  }, 30_000);
  it('senha inicial obriga a trocar; trocar encerra as outras sessões; técnico ganha profissional', async () => {
    const u = await a.ok('admin', 'usuarios.criar', { corpo: { nome: 'Novo Técnico', email: 'NOVO@exemplo.test', perfis: ['tecnico'], senhaInicial: 'inicial-1234' } });
    expect(u).toMatchObject({ email: 'novo@exemplo.test', profissional: { nome: 'Novo Técnico' } });
    expect((await a.chamar('admin', 'usuarios.criar', { corpo: { nome: 'Outro', email: 'novo@exemplo.test', perfis: ['admin'], senhaInicial: 'inicial-1234' } })).corpo.erro!.codigo).toBe('duplicado');
    await a.entrar('novo', 'inicial-1234');
    const velho = a.cookies.get('novo')!;
    await a.entrar('novo', 'inicial-1234');
    expect((await a.chamar('novo', 'campo.listar')).status).toBe(403);
    expect((await a.chamar('novo', 'auth.trocarSenha', { corpo: { atual: 'errada', nova: 'nova-senha-99' } })).status).toBe(422);
    await a.ok('novo', 'auth.trocarSenha', { corpo: { atual: 'inicial-1234', nova: 'nova-senha-99' } });
    expect((await a.chamar('novo', 'campo.listar')).status).toBe(200);
    expect((await a.app.inject({ url: '/api/auth/eu', cookies: { rrvm_sessao: velho } })).statusCode).toBe(401);
    await a.ok('novo', 'auth.sair', { corpo: {} });
    expect((await a.chamar('novo', 'auth.eu')).status).toBe(401);
  }, 30_000);
  it('sessão vence em 12 h sem uso; último admin não cai, nem com dois pedidos ao mesmo tempo', async () => {
    await a.usuario('admin2', ['admin']);
    const lista = await a.ok('admin', 'usuarios.listar');
    const tirar = (email: string) => { const u = lista.find((x) => x.email === email)!; return a.chamar('admin', 'usuarios.atualizar', { params: { id: u.id }, corpo: { versao: u.versao, nome: u.nome, email, perfis: ['qualidade'], ativo: true } }); };
    const r = await Promise.all([tirar('admin@exemplo.test'), tirar('admin2@exemplo.test')]);
    expect(r.map((x) => x.status).filter((s) => s === 200)).toHaveLength(1);
    expect(await a.db.select().from(t.usuarioPerfis).where(eq(t.usuarioPerfis.perfil, 'admin'))).toHaveLength(1);
    await a.db.insert(t.usuarioPerfis).values([{ usuarioId: a.ids.admin!.usuario, perfil: 'admin' }]).onConflictDoNothing();
    await a.db.update(t.sessoes).set({ expiraEm: new Date(Date.now() - 1000) }).where(eq(t.sessoes.usuarioId, a.ids.comercial!.usuario));
    expect((await a.chamar('comercial', 'auth.eu')).status).toBe(401);
    await a.entrar('comercial', SENHA);
  });
});

describe('cadastros e versão', () => {
  it('CNPJ repetido, nome parecido, versão antiga e exclusão', async () => {
    const c = await a.ok('comercial', 'clientes.criar', { corpo: { razaoSocial: 'Fábrica São João', cpfCnpj: '11.222.333/0001-81' } });
    expect(c.cpfCnpj).toBe('11222333000181');
    expect((await a.chamar('comercial', 'clientes.criar', { corpo: { razaoSocial: 'Outra', cpfCnpj: '11222333000181' } })).corpo.erro!.codigo).toBe('duplicado');
    const parecido = { razaoSocial: 'FABRICA  sao joao' };
    expect((await a.chamar('comercial', 'clientes.criar', { corpo: parecido })).corpo.erro!.confirmacoes![0]!.codigo).toBe('cliente_nome_parecido');
    const c2 = await a.ok('comercial', 'clientes.criar', { corpo: { ...parecido, confirmacoes: ['cliente_nome_parecido'] } });
    const novo = (versao: number, razaoSocial: string) => a.chamar('comercial', 'clientes.atualizar', { params: { id: c2.id }, corpo: { versao, razaoSocial, ativo: true, contatos: [{ nome: 'Ana' }] } });
    const r = await Promise.all([novo(1, 'Nome Um Ltda'), novo(1, 'Nome Dois Ltda')]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    const perdeu = r.find((x) => x.status === 409)!.corpo.erro!;
    expect(perdeu.codigo).toBe('versao_desatualizada');
    expect(perdeu.atual).toMatchObject({ versao: 2, contatos: [{ nome: 'Ana', principal: true }] });
    expect((await a.ok('comercial', 'clientes.listar', { query: { q: 'nome' } })).itens[0]!.contatoPrincipal).toBe('Ana');
    expect((await a.ok('comercial', 'clientes.listar', { query: { q: '11.222.333' } })).total).toBe(1);
    await a.ok('comercial', 'clientes.excluir', { params: { id: c2.id } });
    expect((await a.chamar('comercial', 'clientes.obter', { params: { id: c2.id } })).status).toBe(404);
  });
  it('CSV neutraliza fórmula e respeita o filtro', async () => {
    await a.ok('comercial', 'clientes.criar', { corpo: { razaoSocial: '=HYPERLINK("http://x")', nomeFantasia: '+1;2' } });
    const r = await a.chamar('comercial', 'clientes.csv', { query: { q: 'hyperlink' } });
    const texto = r.bruto.toString();
    expect(texto.split('\r\n')).toHaveLength(3);
    expect(texto).toContain(`"'=HYPERLINK(""http://x"")";"'+1;2"`);
    expect(r.cabecalhos['content-disposition']).toMatch(/attachment/);
  });
});

describe('numeração e concorrência', () => {
  it('20 propostas ao mesmo tempo: números únicos e em sequência', async () => {
    const c = await criarCliente(a);
    const r = await Promise.all(Array.from({ length: 20 }, () => a.ok('comercial', 'propostas.criar', { corpo: { clienteId: c.id, tipo: 'SPOT' } })));
    const n = r.map((p) => p.numero).sort((x, y) => x - y);
    expect(new Set(n).size).toBe(20);
    expect(n.at(-1)! - n[0]!).toBe(19);
  });
  it('propostas aprovadas juntas não repetem número de OS; escopos avulsos juntos não repetem letra', async () => {
    const s = await servicoPorNome(a, 'Calib.');
    const r = await Promise.all(Array.from({ length: 6 }, () => aprovada(a, [{ servicoId: s.id, unitarioCentavos: 1000 }])));
    expect(new Set(r.map((x) => x.os.numero)).size).toBe(6);
    const os = r[0]!.os;
    const e = await Promise.all(Array.from({ length: 5 }, () => a.ok('planejamento', 'os.criarEscopo', { params: { id: os.id }, corpo: { servicoId: s.id, motivo: 'pedido no local' } })));
    expect(e.map((x) => x.codigo.slice(-1)).sort()).toEqual(['B', 'C', 'D', 'E', 'F']);
    expect((await a.chamar('planejamento', 'os.criarEscopo', { params: { id: os.id }, corpo: { servicoId: s.id, motivo: 'com preço', valorCentavos: 1 } })).status).toBe(403);
  });
  it('desconto maior que o valor é 422 e nada é gravado; status digitado é 400', async () => {
    const s = await servicoPorNome(a, 'Calib.');
    const c = await criarCliente(a);
    const antes = (await a.ok('comercial', 'propostas.listar')).total;
    expect((await a.chamar('comercial', 'propostas.criar', { corpo: { clienteId: c.id, tipo: 'SPOT', desconto: { tipo: 'valor', valor: 101 }, itens: [{ servicoId: s.id, unitarioCentavos: 100 }] } })).status).toBe(422);
    expect((await a.ok('comercial', 'propostas.listar')).total).toBe(antes);
    const { os } = await aprovada(a, [{ servicoId: s.id, unitarioCentavos: 1000 }]);
    expect((await a.chamar('admin', 'escopos.atualizar', { params: { id: os.escopos[0]!.id }, corpo: { versao: 1, motivo: 'teste', status: 'finalizado' } })).status).toBe(400);
  });
});

describe('contrato, revisão e cancelamento', () => {
  it('contrato de 3 meses: um escopo por mês, futuros ocultos, encerrar cancela só o que não teve execução', async () => {
    const s = await servicoPorNome(a, 'Insp.');
    const mes = mesDe(hoje);
    const { os, proposta } = await aprovada(a, [{ servicoId: s.id, unitarioCentavos: 10000, previsto: previsto(1) }], { tipo: 'CONTRATO', contrato: { mesInicial: mes, meses: 4 } });
    expect(proposta).toMatchObject({ totalMensalCentavos: 10000, totalCentavos: 40000 });
    expect(os.escopos.map((e) => e.mesReferencia)).toEqual([0, 1, 2, 3].map((i) => somarMeses(mes, i)));
    expect(os.escopos[0]!.codigo).toMatch(/^\d+A-[A-Z]{3}\d\d$/);
    const fila = await a.ok('planejamento', 'escopos.listar', { query: { clienteId: os.cliente.id } });
    expect(fila.total).toBeLessThan(4);
    expect((await a.ok('planejamento', 'escopos.listar', { query: { clienteId: os.cliente.id, incluirFuturos: true } })).total).toBe(4);
    await executar(a, os.id, [{ escopoId: os.escopos[1]!.id, relatorio: 1 }]);
    expect((await a.chamar('diretoria', 'propostas.cancelar', { params: { id: proposta.id }, corpo: { versao: proposta.versao, motivo: 'desistiu' } })).status).toBe(422);
    await a.ok('diretoria', 'propostas.encerrarContrato', { params: { id: proposta.id }, corpo: { versao: proposta.versao, aPartirDe: somarMeses(mes, 1), motivo: 'fim antecipado' } });
    const d = await a.ok('admin', 'os.obter', { params: { id: os.id } });
    expect(d.escopos.map((e) => e.status === 'cancelado')).toEqual([false, false, true, true]);
  });
  it('nova revisão guarda a anterior e volta a rascunho', async () => {
    const s = await servicoPorNome(a, 'Insp.');
    const c = await criarCliente(a);
    let p = await a.ok('comercial', 'propostas.criar', { corpo: { clienteId: c.id, tipo: 'SPOT', validade: hoje, itens: [{ servicoId: s.id, unitarioCentavos: 5000 }] } });
    p = await a.ok('comercial', 'propostas.enviar', { params: { id: p.id }, corpo: { versao: p.versao } });
    p = await a.ok('comercial', 'propostas.recusar', { params: { id: p.id }, corpo: { versao: p.versao, motivo: 'preço alto' } });
    p = await a.ok('comercial', 'propostas.novaRevisao', { params: { id: p.id }, corpo: { versao: p.versao } });
    expect(p).toMatchObject({ revisao: 2, estado: 'rascunho', motivo: null, enviadaEm: null, revisoes: [{ revisao: 1, estado: 'recusada', totalCentavos: 5000 }] });
    const item = p.itens[0]!;
    p = await a.ok('comercial', 'propostas.atualizar', { params: { id: p.id }, corpo: { versao: p.versao, clienteId: c.id, tipo: 'SPOT', validade: hoje, itens: [{ id: item.id, servicoId: s.id, unitarioCentavos: 4000 }] } });
    expect(p.itens[0]).toMatchObject({ id: item.id, liquidoCentavos: 4000 });
    expect((await a.ok('comercial', 'propostas.obterRevisao', { params: { id: p.id, revisao: '1' } })).conteudo.totalCentavos).toBe(5000);
    expect((await a.ok('comercial', 'propostas.cancelar', { params: { id: p.id }, corpo: { versao: p.versao, motivo: 'desistência' } })).estado).toBe('cancelada');
  });
  it('proposta vencida pede confirmação', async () => {
    const s = await servicoPorNome(a, 'Insp.');
    const c = await criarCliente(a);
    let p = await a.ok('comercial', 'propostas.criar', { corpo: { clienteId: c.id, tipo: 'SPOT', validade: somarDias(hoje, -1), itens: [{ servicoId: s.id, unitarioCentavos: 5000 }] } });
    p = await a.ok('comercial', 'propostas.enviar', { params: { id: p.id }, corpo: { versao: p.versao, data: somarDias(hoje, -5) } });
    expect(p.vencida).toBe(true);
    expect((await a.chamar('comercial', 'propostas.aprovar', { params: { id: p.id }, corpo: { versao: p.versao } })).corpo.erro!.codigo).toBe('confirmacao_necessaria');
    expect((await a.ok('comercial', 'propostas.aprovar', { params: { id: p.id }, corpo: { versao: p.versao, confirmacoes: ['proposta_vencida'] } })).estado).toBe('aprovada');
  });
  it('cancelar escopo tira do atendimento dividido e cancela o que era só dele; admin reativa', async () => {
    const s = await servicoPorNome(a, 'Manut.');
    const { os } = await aprovada(a, [{ servicoId: s.id, unitarioCentavos: 1 }, { servicoId: s.id, unitarioCentavos: 1 }]);
    const [e1, e2] = os.escopos;
    const criar = (ids: string[], d: number) => a.ok('planejamento', 'atendimentos.criar', { corpo: { osId: os.id, escopoIds: ids, responsavelId: a.ids.tecnico2!.profissional, dataInicio: somarDias(hoje, d), dataFim: somarDias(hoje, d) } });
    const junto = await criar([e1!.id, e2!.id], 40);
    const so = await criar([e1!.id], 41);
    const atual = await a.ok('admin', 'escopos.obter', { params: { id: e1!.id } });
    const c = await a.ok('diretoria', 'escopos.cancelar', { params: { id: e1!.id }, corpo: { versao: atual.versao, motivo: 'cliente desistiu' } });
    expect(c).toMatchObject({ status: 'cancelado', cancelamento: { motivo: 'cliente desistiu' } });
    expect((await a.ok('admin', 'atendimentos.obter', { params: { id: junto.id } })).escopos.map((e) => e.id)).toEqual([e2!.id]);
    expect((await a.ok('admin', 'atendimentos.obter', { params: { id: so.id } })).estado).toBe('cancelado');
    expect((await a.chamar('planejamento', 'escopos.reativar', { params: { id: e1!.id }, corpo: { versao: c.versao, motivo: 'voltou atrás' } })).status).toBe(403);
    expect((await a.ok('admin', 'escopos.reativar', { params: { id: e1!.id }, corpo: { versao: c.versao, motivo: 'voltou atrás' } })).status).toBe('agendar');
  });
});

describe('planejamento', () => {
  it('conflito avisa e exige motivo; contagem por status bate com a lista; conclusão administrativa', async () => {
    const s = await servicoPorNome(a, 'Insp.');
    const { os } = await aprovada(a, [{ servicoId: s.id, unitarioCentavos: 1, previsto: previsto(1) }]);
    const corpo = { osId: os.id, escopoIds: [os.escopos[0]!.id], responsavelId: a.ids.auxiliar!.profissional, dataInicio: somarDias(hoje, 60), dataFim: somarDias(hoje, 61) };
    const a1 = await a.ok('planejamento', 'atendimentos.criar', { corpo });
    const r = await a.chamar('planejamento', 'atendimentos.criar', { corpo: { ...corpo, dataInicio: somarDias(hoje, 61) } });
    expect(r.corpo.erro).toMatchObject({ codigo: 'confirmacao_necessaria', confirmacoes: [{ codigo: 'conflito_agenda', exigeMotivo: true, itens: [{ id: a1.id }] }] });
    const a2 = await a.ok('planejamento', 'atendimentos.criar', { corpo: { ...corpo, dataInicio: somarDias(hoje, 61), confirmacoes: ['conflito_agenda'], motivoConfirmacao: 'mesmo local' } });
    expect(a2.conflitos).toHaveLength(1);
    const agenda = await a.ok('planejamento', 'agenda', { query: { de: somarDias(hoje, 61), ate: somarDias(hoje, 61) } });
    expect(agenda.itens.filter((x) => x.avisos.some((v) => v.codigo === 'conflito_agenda')).map((x) => x.id).sort()).toEqual([a1.id, a2.id].sort());
    const cont = await a.ok('planejamento', 'escopos.contagem');
    for (const [status, n] of Object.entries(cont.porStatus)) expect((await a.ok('planejamento', 'escopos.listar', { query: { status } })).total, status).toBe(n);

    const adm = await servicoPorNome(a, 'Acerto de NF');
    expect(adm.exigeCampo).toBe(false);
    const { os: o2 } = await aprovada(a, [{ servicoId: adm.id, unitarioCentavos: 100, previsto: previsto(0) }]);
    const e = await a.ok('suporte', 'escopos.concluirAdministrativo', { params: { id: o2.escopos[0]!.id }, corpo: { versao: 1, data: hoje } });
    expect(e).toMatchObject({ status: 'finalizado', statusSuporte: 'finalizado', envioControladoria: hoje, executadoTotal: 0 });
  });
  it('técnico inativo não é agendado; escopo de outra OS é recusado; material muda o status', async () => {
    const s = await servicoPorNome(a, 'Insp.');
    const [x, y] = [await aprovada(a, [{ servicoId: s.id, unitarioCentavos: 1 }]), await aprovada(a, [{ servicoId: s.id, unitarioCentavos: 1 }])];
    const base = { osId: x.os.id, responsavelId: a.ids.tecnico!.profissional, dataInicio: somarDias(hoje, 90), dataFim: somarDias(hoje, 90) };
    expect((await a.chamar('planejamento', 'atendimentos.criar', { corpo: { ...base, escopoIds: [y.os.escopos[0]!.id] } })).status).toBe(422);
    const p = await a.ok('planejamento', 'profissionais.criar', { corpo: { nome: 'Vai Sair' } });
    await a.ok('planejamento', 'profissionais.atualizar', { params: { id: p.id }, corpo: { versao: 1, nome: p.nome, ativo: false } });
    expect((await a.chamar('planejamento', 'atendimentos.criar', { corpo: { ...base, responsavelId: p.id, escopoIds: [x.os.escopos[0]!.id] } })).status).toBe(422);
    const e = await a.ok('planejamento', 'escopos.planejar', { params: { id: x.os.escopos[0]!.id }, corpo: { versao: 1, material: 'aguardando_material', osPapel: ['50001', '50002'] } });
    expect(e).toMatchObject({ status: 'aguardando_suprimentos', osPapel: ['50001', '50002'] });
    expect((await a.chamar('planejamento', 'atendimentos.criar', { corpo: { ...base, escopoIds: [e.id], encaminhar: true } })).corpo.erro!.confirmacoes![0]!.codigo).toBe('material_pendente');
    expect((await a.ok('planejamento', 'os.listar', { query: { q: '50002' } })).itens.map((o) => o.id)).toEqual([x.os.id]);
  });
});

describe('fotos', () => {
  it('sem EXIF, com SHA-256 do que foi gravado; bytes falsos e imagem de outro tipo são recusados', async () => {
    const s = await servicoPorNome(a, 'Insp.');
    const { os } = await aprovada(a, [{ servicoId: s.id, unitarioCentavos: 1, previsto: previsto(1) }]);
    const at = await a.ok('planejamento', 'atendimentos.criar', { corpo: { osId: os.id, escopoIds: [os.escopos[0]!.id], responsavelId: a.ids.tecnico!.profissional, dataInicio: somarDias(hoje, 120), dataFim: somarDias(hoje, 120), encaminhar: true } });
    const params = { id: at.id };
    await a.ok('tecnico', 'campo.iniciar', { params, corpo: { ...envio(), versao: at.versao, ...momento() } });
    const original = await imagem();
    expect((await sharp(original).metadata()).exif).toBeDefined();
    const enviar = (conteudo: Buffer, tipo = 'image/jpeg') => a.chamar('tecnico', 'campo.enviarFoto', { params, corpo: { ...envio(), id: uuid(), finalidade: 'foto' }, arquivos: [{ campo: 'arquivo', nome: '../../x".jpg', tipo, conteudo }] });
    const f = (await enviar(original)).corpo;
    const baixado = await a.app.inject({ url: f.url, cookies: { rrvm_sessao: a.cookies.get('tecnico')! } });
    expect((await sharp(baixado.rawPayload).metadata()).exif).toBeUndefined();
    expect(baixado.rawPayload.includes('SEGREDO-EXIF')).toBe(false);
    expect(baixado.headers['cache-control']).toBe('private, no-store');
    const { sha256 } = await import('../src/nucleo/arquivos.ts');
    expect(sha256(baixado.rawPayload)).toBe(f.sha256);
    expect((await enviar(Buffer.from('nada disso é imagem'))).status).toBe(415);
    expect((await enviar(await imagem('#fff', 'png'))).status).toBe(415);
    expect((await enviar(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200)]))).status).toBe(415);
    expect((await enviar(await imagem('#fff', 'webp'), 'image/webp')).status).toBe(200);
  });
});

describe('indicadores manuais e faixas', () => {
  it('um valor por período; corrigir exige motivo; faixa nova não muda mês passado', async () => {
    const mes = mesDe(hoje);
    const lancar = (codigo: string, periodo: string, corpo: object) => a.chamar('qualidade', 'indicadores.lancar', { params: { codigo, periodo }, corpo: { versao: null, ...corpo } });
    expect((await lancar('prazo_suporte', mes, { valor: 1 })).status).toBe(422);
    expect((await lancar('acidentes', mes, { valor: 0 })).status).toBe(422);
    expect((await lancar('nao_conformidades', somarMeses(mes, 1), { valor: 0 })).status).toBe(422);
    const passado = somarMeses(mes, -2);
    expect((await lancar('nao_conformidades', passado, { valor: 3 })).corpo).toMatchObject({ valor: 3, faixa: 'C', lancamento: { versao: 1 } });
    expect((await lancar('nao_conformidades', mes, { valor: 3 })).corpo.faixa).toBe('C');
    expect((await lancar('nao_conformidades', mes, { valor: 2 })).status).toBe(409);
    expect((await lancar('nao_conformidades', mes, { valor: 2, versao: 1 })).status).toBe(422);
    expect((await lancar('nao_conformidades', mes, { valor: 2.5, versao: 1, motivo: 'contagem errada' })).corpo.lancamento!.versao).toBe(2);
    await a.ok('qualidade', 'indicadores.novaFaixa', { params: { codigo: 'nao_conformidades' }, corpo: { vigenciaInicio: mes, motivo: 'validado', faixas: { sentido: 'menor', a: { valor: 5, inclui: true }, b: { valor: 6, inclui: true }, c: { valor: 7, inclui: true } } } });
    const h = await a.ok('diretoria', 'indicadores.historico', { params: { codigo: 'nao_conformidades' }, query: { quantidade: 3 } });
    expect(h.pontos.map((p) => [p.valor, p.faixa])).toEqual([[3, 'C'], [null, null], [2.5, 'A']]);
    expect(h.correcoes[0]).toMatchObject({ motivo: 'contagem errada', periodo: mes });
    expect((await a.ok('qualidade', 'indicadores.historico', { params: { codigo: 'acidentes' }, query: { ate: '2026-05', quantidade: 3 } })).pontos.map((p) => p.periodo)).toEqual(['2025-T4', '2026-T1', '2026-T2']);
  });
});

describe('importação pela API', () => {
  it('simula em segundo plano, mostra linhas e confirma sem duplicar', async () => {
    const { mapaComercial } = await import('./planilha.ts');
    const conteudo = mapaComercial([['Importada Fictícia', '2026-01-05', 'SPOT', 1, 'Insp.', '88001A', 1]]);
    const enviar = (c: Buffer) => a.chamar('admin', 'importacoes.simular', { corpo: { ano: 2026 }, arquivos: [{ campo: 'comercial', nome: 'mapa.xlsx', tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', conteudo: c }] });
    expect((await enviar(Buffer.from('não é planilha'))).status).toBe(415);
    const i = (await enviar(conteudo)).corpo;
    expect(i.estado).toBe('simulando');
    const esperar = async (estados: string[]) => { for (let n = 0; n < 100; n++) { const x = await a.ok('admin', 'importacoes.obter', { params: { id: i.id } }); if (estados.includes(x.estado)) return x; await new Promise((ok) => setTimeout(ok, 50)); } throw new Error('demorou'); };
    const s = await esperar(['simulada', 'falhou']);
    expect(s).toMatchObject({ estado: 'simulada', erro: null });
    expect((await a.ok('admin', 'importacoes.linhas', { params: { id: i.id } })).total).toBeGreaterThan(0);
    if (s.unificacoes.length) await a.ok('admin', 'importacoes.unificar', { params: { id: i.id }, corpo: { grupos: s.unificacoes.map((g) => ({ id: g.id, aceito: false, nome: g.nomeSugerido, grafias: g.grafias })) } });
    await Promise.all([1, 2].map(() => a.ok('admin', 'importacoes.confirmar', { params: { id: i.id } })));
    expect((await esperar(['confirmada', 'falhou'])).estado).toBe('confirmada');
    expect((await a.ok('admin', 'escopos.listar', { query: { q: '88001A' } })).total).toBe(1);
  });
});
