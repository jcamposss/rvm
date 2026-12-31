import { alcance, CHAVES_PROIBIDAS_CAMPO, nomesParams, type NomeRota, type Perfil, PERFIS, type Permissao, registroVazio, type Rota, rotas } from '@rrvm/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Ambiente, arquivoPdf, chaves, envio, imagem, momento, subir, uuid } from './apoio.ts';

let a: Ambiente;
beforeAll(async () => { a = await subir(); }, 120_000);
afterAll(() => a.fechar());

const nomes = Object.keys(rotas) as NomeRota[];
/** Parâmetros válidos de recursos que não existem: quem passa da permissão recebe 200, 400, 404, 409, 415 ou 422, nunca 403. */
const especiais: Record<string, string> = { revisao: '1', codigo: 'nao_conformidades', periodo: '2026-01', mes: '2026-01' };
const paramsDe = (nome: NomeRota) => Object.fromEntries(nomesParams(rotas[nome].caminho).map((p) => [p, (rotas[nome] as Rota).params?.[p] ? especiais[p]! : uuid()]));
const consulta: Partial<Record<NomeRota, Record<string, unknown>>> = { busca: { q: 'zz' }, agenda: { de: '2026-01-01', ate: '2026-01-31' }, 'indicadores.composicao': { periodo: '2026-01' }, 'indicadores.composicaoCsv': { periodo: '2026-01' }, 'metas.listar': { ano: 2026 } };
function esperado(perfil: Perfil, r: Rota): boolean {
  if (r.permissao === 'autenticado') return true;
  const exigidas = (typeof r.permissao === 'string' ? [r.permissao] : r.permissao) as Permissao[];
  return exigidas.some((p) => { const x = alcance([perfil], p); return x != null && (x !== 'proprios' || r.proprios === true); });
}

describe('matriz de permissões, gerada do contrato', () => {
  const protegidas = nomes.filter((n) => rotas[n].permissao !== 'publica' && n !== 'auth.sair');
  it('o contrato tem 156 rotas e só duas são públicas', () => {
    expect(nomes).toHaveLength(156);
    expect(nomes.filter((n) => rotas[n].permissao === 'publica')).toEqual(['saude', 'auth.entrar']);
  });
  it.each(protegidas)('%s', async (nome) => {
    const envioPadrao = { params: paramsDe(nome), query: consulta[nome], corpo: (rotas[nome] as Rota).metodo === 'GET' ? undefined : {} };
    expect((await a.chamar(null, nome, envioPadrao)).status).toBe(401);
    for (const perfil of PERFIS) {
      const r = await a.chamar(perfil, nome, envioPadrao);
      const contexto = `${perfil} em ${nome}: ${r.status} ${JSON.stringify(r.corpo).slice(0, 200)}`;
      if (esperado(perfil, rotas[nome] as Rota)) expect([200, 400, 404, 409, 422], contexto).toContain(r.status);
      else expect(r.status, contexto).toBe(403);
    }
  });
});

describe('técnico', () => {
  it('recurso que não é dele é igual a recurso que não existe, em todas as rotas "proprios"', async () => {
    // Existe, mas de outro técnico.
    const c = await a.ok('comercial', 'clientes.criar', { corpo: { razaoSocial: 'Cliente Alheio Fictício' } });
    const s = (await a.ok('comercial', 'servicos.listar', { query: { q: 'Manut' } }))[0]!;
    const p = await a.ok('comercial', 'propostas.criar', { corpo: { clienteId: c.id, tipo: 'SPOT', validade: '2099-01-01', itens: [{ servicoId: s.id, unitarioCentavos: 777777 }] } });
    const e = await a.ok('comercial', 'propostas.enviar', { params: { id: p.id }, corpo: { versao: p.versao } });
    const f = await a.ok('comercial', 'propostas.aprovar', { params: { id: p.id }, corpo: { versao: e.versao } });
    const os = await a.ok('admin', 'os.obter', { params: { id: f.os!.id } });
    const at = await a.ok('planejamento', 'atendimentos.criar', { corpo: { osId: os.id, escopoIds: [os.escopos[0]!.id], responsavelId: a.ids.tecnico2!.profissional, dataInicio: '2026-01-10', dataFim: '2026-01-10', encaminhar: true } });
    const foto = [{ campo: 'arquivo', nome: 'a.jpg', tipo: 'image/jpeg', conteudo: await imagem() }];
    const corpos: Partial<Record<NomeRota, unknown>> = {
      'campo.iniciar': { versao: 1, ...momento() }, 'campo.pausar': { versao: 1, motivo: 'pausa de teste', ...momento() }, 'campo.retomar': { versao: 1, ...momento() }, 'campo.concluir': { versao: 1, ...momento() }, 'campo.naoRealizado': { versao: 1, motivo: 'motivo de teste' },
      'campo.salvarRegistro': { versao: 1, registro: registroVazio() }, 'campo.enviarFoto': { id: uuid(), finalidade: 'foto' }, 'campo.registrarOcorrencia': { tipo: 'atraso', texto: 'x', em: momento().em }, 'campo.salvarApontamento': { versao: 0, profissionalId: a.ids.tecnico!.profissional },
      'campo.assinar': { versao: 1, papel: 'tecnico', nome: 'x', imagemPng: 'data:image/png;base64,AAAA', emAparelho: momento().em, offline: false, textoAceiteVersao: 1 }, 'campo.dispensarAssinatura': { versao: 1, tipo: 'ausente', observacao: 'ninguém lá' },
    };
    const doAtendimento = nomes.filter((n) => (rotas[n] as Rota).proprios && n !== 'campo.listar' && (n.startsWith('campo.') || n === 'atendimentos.pdf'));
    for (const nome of doAtendimento) for (const id of [at.id, uuid()]) {
      const r = await a.chamar('tecnico', nome, { params: { id, ...(nome === 'campo.removerFoto' && { anexoId: uuid() }) }, corpo: corpos[nome] && { ...envio(), ...(corpos[nome] as object) }, arquivos: nome === 'campo.enviarFoto' ? foto : undefined });
      expect(r.status, `${nome} ${JSON.stringify(r.corpo)}`).toBe(404);
    }
    const dele = await a.ok('tecnico2', 'campo.obter', { params: { id: at.id } });
    expect([...chaves(dele)].filter((k) => CHAVES_PROIBIDAS_CAMPO.test(k))).toEqual([]);
    expect(JSON.stringify(dele)).not.toContain('777777');
  });
  it('o painel dele só tem o bloco de campo', async () => {
    expect(Object.keys(await a.ok('tecnico', 'painel')).sort()).toEqual(['campo', 'hoje']);
  });
});

describe('valores fora do alcance', () => {
  it('serviço, painel e CSV sem preço', async () => {
    const s = (await a.ok('planejamento', 'servicos.listar'))[0]!;
    expect('precoPadraoCentavos' in s).toBe(false);
    expect('precoPadraoCentavos' in (await a.ok('comercial', 'servicos.obter', { params: { id: s.id } }))).toBe(true);
    const { id: _i, versao, ...resto } = s;
    expect((await a.chamar('planejamento', 'servicos.atualizar', { params: { id: s.id }, corpo: { ...resto, versao, precoPadraoCentavos: 1 } })).status).toBe(403);
    expect((await a.chamar('planejamento', 'servicos.atualizar', { params: { id: s.id }, corpo: { ...resto, versao } })).status).toBe(200);
    for (const p of ['planejamento', 'suporte', 'qualidade'] as const) {
      expect([...chaves(await a.ok(p, 'painel'))].filter((k) => /Centavos/.test(k)), p).toEqual([]);
      expect((await a.chamar(p, 'escopos.csv')).bruto.toString(), p).not.toMatch(/Valor/);
      const os = (await a.ok(p, 'os.listar')).itens[0]!;
      expect(JSON.stringify(await a.ok(p, 'os.obter', { params: { id: os.id } })), p).not.toMatch(/777777|Centavos/);
    }
    expect((await a.chamar('controladoria', 'escopos.csv')).bruto.toString()).toMatch(/Valor/);
  });
  it('documento sensível: só três perfis veem e baixam, e o acesso é auditado', async () => {
    const os = (await a.ok('admin', 'os.listar')).itens[0]!;
    const escopo = (await a.ok('admin', 'os.obter', { params: { id: os.id } })).escopos[0]!;
    const art = { numero: 'ART-1', uf: 'SP', tipo: 'obra_servico', profissional: 'Eng. Fictício', situacao: 'registrada' };
    let d = await a.ok('planejamento', 'documentos.registrar', { params: { id: escopo.id }, corpo: { tipo: 'art', quantidade: 1, titulo: 'PPP SIGILOSO', numero: 'N-9', sensivel: true, art } });
    d = await a.ok('planejamento', 'documentos.enviarArquivo', { params: { id: d.id }, corpo: { versao: d.versao }, arquivos: arquivoPdf });
    const url = d.revisoes[0]!.arquivo.url;
    const baixar = async (p: string) => (await a.app.inject({ url, cookies: { rrvm_sessao: a.cookies.get(p)! } })).statusCode;
    for (const p of ['comercial', 'qualidade', 'diretoria'] as const) {
      const v = await a.ok(p, 'documentos.obter', { params: { id: d.id } });
      expect(v).toMatchObject({ restrito: true, titulo: null, numero: null, art: null, revisoes: [] });
      expect((await a.ok(p, 'documentos.listar', { query: { q: 'sigiloso' } })).total).toBe(0);
      expect(await baixar(p)).toBe(404);
    }
    for (const p of ['tecnico', 'controladoria']) expect(await baixar(p)).toBe(404);
    for (const p of ['admin', 'planejamento', 'suporte']) expect(await baixar(p)).toBe(200);
    const au = await a.ok('diretoria', 'auditoria.listar', { query: { entidade: 'documento', entidadeId: d.id } });
    expect(au.itens.filter((x) => x.acao === 'acessar_sensivel')).toHaveLength(3);
    expect(JSON.stringify(au)).not.toMatch(/SIGILOSO|N-9|ART-1/);
  });
});
