/** Sobe a API completa (cookie, permissões, arquivos) em PGlite, ou em PostgreSQL com TEST_DATABASE_URL (o banco é apagado). */
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COOKIE_SESSAO, montarUrl, type NomeRota, type Perfil, PERFIS, type RegistroCampo, registroVazio, type Rota, rotas, type SaidaDe } from '@rrvm/shared';
import { eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { config } from '../src/config.ts';
import { criarApp } from '../src/app.ts';
import { abrirBanco, type Banco } from '../src/db/cliente.ts';
import * as t from '../src/db/schema.ts';
import { gerarHashSenha } from '../src/db/senha.ts';

export const SENHA = 'senha-de-teste-1';
type Envio = { params?: Record<string, string>; query?: Record<string, unknown>; corpo?: unknown; arquivos?: { campo: string; nome: string; tipo: string; conteudo: Buffer }[]; cabecalhos?: Record<string, string> };
export type Resposta<N extends NomeRota> = { status: number; corpo: SaidaDe<N> & { erro?: { codigo: string; mensagem: string; campos?: { caminho: string }[]; confirmacoes?: { codigo: string }[]; atual?: never } }; bruto: Buffer; cabecalhos: Record<string, unknown> };
export type Ambiente = Awaited<ReturnType<typeof subir>>;

export async function subir() {
  const pasta = mkdtempSync(join(tmpdir(), 'rrvm-teste-'));
  config.pastaDados = pasta;
  config.databaseUrl = process.env.TEST_DATABASE_URL ?? null;
  let banco: Banco = await abrirBanco({ memoria: !config.databaseUrl });
  if (config.databaseUrl) {
    for (const s of ['drop schema if exists drizzle cascade', 'drop schema public cascade', 'create schema public']) await banco.db.execute(sql.raw(s));
    await banco.fechar();
    banco = await abrirBanco();
  }
  const { db } = banco;
  const app: FastifyInstance = await criarApp(db);
  const cookies = new Map<string, string>();
  const ids = {} as Record<string, { usuario: string; profissional: string | null }>;
  const senhaHash = await gerarHashSenha(SENHA);
  const usuario = async (apelido: string, perfis: Perfil[]) => {
    let profissional: string | null = null;
    if (perfis.includes('tecnico')) profissional = (await db.insert(t.profissionais).values({ nome: `Prof ${apelido}` }).returning())[0]!.id;
    const [u] = await db.insert(t.usuarios).values({ nome: `Pessoa ${apelido}`, email: `${apelido}@exemplo.test`, senhaHash, trocarSenha: false, profissionalId: profissional }).returning();
    await db.insert(t.usuarioPerfis).values(perfis.map((perfil) => ({ usuarioId: u!.id, perfil })));
    ids[apelido] = { usuario: u!.id, profissional };
    await entrar(apelido);
  };
  const entrar = async (apelido: string, senha = SENHA) => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/entrar', payload: { email: `${apelido}@exemplo.test`, senha } });
    const c = r.cookies.find((x) => x.name === COOKIE_SESSAO);
    if (c) cookies.set(apelido, c.value);
    return r;
  };
  async function chamar<N extends NomeRota>(quem: string | null, nome: N, e: Envio = {}): Promise<Resposta<N>> {
    const rota = rotas[nome] as Rota;
    let payload: Buffer | object | undefined = e.corpo as object;
    const headers: Record<string, string> = { ...e.cabecalhos };
    if (rota.arquivos) {
      const limite = `x${randomUUID()}`;
      const partes: Buffer[] = [];
      if (e.corpo !== undefined) partes.push(Buffer.from(`--${limite}\r\ncontent-disposition: form-data; name="dados"\r\n\r\n${JSON.stringify(e.corpo)}\r\n`));
      for (const a of e.arquivos ?? []) partes.push(Buffer.from(`--${limite}\r\ncontent-disposition: form-data; name="${a.campo}"; filename="${a.nome}"\r\ncontent-type: ${a.tipo}\r\n\r\n`), a.conteudo, Buffer.from('\r\n'));
      payload = Buffer.concat([...partes, Buffer.from(`--${limite}--\r\n`)]);
      headers['content-type'] = `multipart/form-data; boundary=${limite}`;
    }
    const r = await app.inject({ method: rota.metodo, url: montarUrl(nome, e.params, e.query), headers, ...(quem && { cookies: { [COOKIE_SESSAO]: cookies.get(quem)! } }), ...(payload && { payload }) });
    const json = String(r.headers['content-type']).includes('json');
    return { status: r.statusCode, corpo: json ? r.json() : ({} as never), bruto: r.rawPayload, cabecalhos: r.headers };
  }
  /** Chama e exige 200. */
  async function ok<N extends NomeRota>(quem: string, nome: N, e: Envio = {}): Promise<SaidaDe<N>> {
    const r = await chamar(quem, nome, e);
    if (r.status !== 200) throw new Error(`${nome} (${quem}) → ${r.status} ${JSON.stringify(r.corpo)}`);
    return r.corpo;
  }
  for (const p of PERFIS) await usuario(p, [p]);
  await usuario('tecnico2', ['tecnico']);
  await usuario('auxiliar', ['tecnico']);
  return { app, db, banco, ids, cookies, usuario, entrar, chamar, ok, pasta, fechar: async () => { await app.close(); await banco.fechar(); rmSync(pasta, { recursive: true, force: true }); } };
}

export const uuid = () => randomUUID();
export const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
export const arquivoPdf = [{ campo: 'arquivo', nome: 'relatório.pdf', tipo: 'application/pdf', conteudo: PDF }];
export const imagem = (cor = '#386799', formato: 'jpeg' | 'png' | 'webp' = 'jpeg') => sharp({ create: { width: 64, height: 48, channels: 3, background: cor } }).withExif({ IFD0: { Copyright: 'SEGREDO-EXIF' }, IFD3: { GPSLatitude: '23/1 11/1 0/1' } }).toFormat(formato).toBuffer();
export const assinaturaPng = async () => `data:image/png;base64,${(await sharp({ create: { width: 200, height: 60, channels: 4, background: '#00000000' } }).png().toBuffer()).toString('base64')}`;
export const servicoPorNome = async (a: Ambiente, nome: string) => (await a.db.select().from(t.servicos).where(eq(t.servicos.nome, nome)))[0]!;
export const previsto = (relatorio: number, certificado = 0, laudo = 0) => ({ relatorio, certificado, laudo, art: 0 });

export async function criarCliente(a: Ambiente, razaoSocial = `Fictícia ${uuid().slice(0, 8)} Ltda`) {
  return a.ok('comercial', 'clientes.criar', { corpo: { razaoSocial, enderecos: [{ rotulo: 'Fábrica', logradouro: 'Rua Exemplo', numero: '10', cidade: 'Cidade Teste', uf: 'SP', principal: true }], contatos: [{ nome: 'Contato Fictício', telefone: '(00) 0000-0000', principal: true }] } });
}
export type ItemTeste = { servicoId: string; unitarioCentavos: number; previsto?: ReturnType<typeof previsto>; desconto?: object; descricao?: string };
/** Cliente → proposta enviada e aprovada. */
export async function aprovada(a: Ambiente, itens: ItemTeste[], extra: Record<string, unknown> = {}) {
  const cliente = await criarCliente(a);
  const p = await a.ok('comercial', 'propostas.criar', { corpo: { clienteId: cliente.id, contatoId: cliente.contatos[0]!.id, enderecoId: cliente.enderecos[0]!.id, tipo: 'SPOT', validade: '2099-12-31', itens, ...extra } });
  const e = await a.ok('comercial', 'propostas.enviar', { params: { id: p.id }, corpo: { versao: p.versao } });
  const f = await a.ok('comercial', 'propostas.aprovar', { params: { id: p.id }, corpo: { versao: e.versao } });
  return { cliente, proposta: f, os: await a.ok('admin', 'os.obter', { params: { id: f.os!.id } }) };
}
const minutosAtras = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
export const momento = (minutos = 0) => ({ em: minutosAtras(minutos), emAparelho: minutosAtras(minutos) });
export const envio = () => ({ clientRequestId: uuid() });
export type Executado = { escopoId: string; relatorio: number; certificado?: number; laudo?: number };
/** Agenda, inicia, registra, assina e conclui. */
export async function executar(a: Ambiente, osId: string, executados: Executado[], o: { registro?: Partial<RegistroCampo>; dispensa?: boolean; auxiliar?: string; quem?: string; antesDeAssinar?: (id: string) => Promise<void>; confirmacoes?: object } = {}) {
  const quem = o.quem ?? 'tecnico';
  const { hojeSP } = await import('@rrvm/shared');
  const at = await a.ok('planejamento', 'atendimentos.criar', { corpo: { osId, escopoIds: executados.map((e) => e.escopoId), responsavelId: a.ids[quem]!.profissional, auxiliarIds: o.auxiliar ? [a.ids[o.auxiliar]!.profissional] : [], dataInicio: hojeSP(), dataFim: hojeSP(), encaminhar: true, confirmacoes: ['conflito_agenda', 'material_pendente'], motivoConfirmacao: 'Teste de várias visitas' } });
  const params = { id: at.id };
  let c = await a.ok(quem, 'campo.iniciar', { params, corpo: { ...envio(), versao: at.versao, ...momento(30) } });
  c = await a.ok(quem, 'campo.salvarRegistro', { params, corpo: { ...envio(), versao: c.versao, registro: { ...registroVazio(), descricao: 'Serviço de teste', tiposServico: ['inspecao'], checklist: c.checklist.map((i) => ({ id: i.id, concluido: true })), executados: executados.map((e) => ({ certificado: 0, laudo: 0, art: 0, ...e })), ...o.registro } } });
  await o.antesDeAssinar?.(at.id);
  await a.ok(quem, 'campo.assinar', { params, corpo: { ...envio(), versao: c.versao, papel: 'tecnico', nome: 'Técnico Teste', imagemPng: await assinaturaPng(), emAparelho: new Date().toISOString(), offline: false, textoAceiteVersao: 1 } });
  if (o.dispensa) await a.ok(quem, 'campo.dispensarAssinatura', { params, corpo: { ...envio(), versao: c.versao, tipo: 'ausente', observacao: 'Ninguém no local' } });
  else await a.ok(quem, 'campo.assinar', { params, corpo: { ...envio(), versao: c.versao, papel: 'cliente', nome: 'Cliente Teste', cargo: 'Encarregado', imagemPng: await assinaturaPng(), emAparelho: new Date().toISOString(), offline: true, textoAceiteVersao: 1 } });
  return a.ok(quem, 'campo.concluir', { params, corpo: { ...envio(), versao: c.versao, ...momento(1) } });
}
/** Todas as chaves do JSON, em qualquer profundidade. */
export function chaves(v: unknown, s = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => chaves(x, s));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { s.add(k); chaves(x, s); }
  return s;
}
