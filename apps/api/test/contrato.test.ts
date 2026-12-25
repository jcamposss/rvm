import { afterAll, beforeAll, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Perfil, Sessao } from '@rrvm/shared';
import { criarApp } from '../src/app.ts';
import { abrirBanco, type Banco } from '../src/db/cliente.ts';

let banco: Banco;
let app: FastifyInstance;
const id = '7b0c6a53-1f0e-4a52-9d0c-1a2b3c4d5e6f';
beforeAll(async () => {
  banco = await abrirBanco({ memoria: true });
  const perfil = (p: string) => ({ id, nome: 'Teste', email: 't@exemplo.test', perfis: p.split(',') as Perfil[], profissionalId: null, trocarSenha: false }) satisfies Sessao;
  app = await criarApp(banco.db, { autenticar: async (r) => (r.headers['x-perfil'] ? perfil(String(r.headers['x-perfil'])) : null) });
}, 30_000);
afterAll(async () => { await app.close(); await banco.fechar(); });
const pedir = (method: 'GET' | 'POST', url: string, perfil?: string, payload?: object) =>
  app.inject({ method, url, headers: perfil ? { 'x-perfil': perfil } : {}, ...(payload && { payload }) });

test('saúde responde com o banco no ar', async () => {
  const r = await pedir('GET', '/api/saude');
  expect(r.statusCode).toBe(200);
  expect(r.json()).toMatchObject({ ok: true, banco: 'pglite' });
});
test('nega por padrão: sem sessão 401, sem permissão 403', async () => {
  expect((await pedir('GET', '/api/escopos')).statusCode).toBe(401);
  expect((await pedir('GET', '/api/propostas', 'suporte')).json().erro.codigo).toBe('sem_permissao');
  expect((await pedir('GET', '/api/escopos', 'tecnico')).statusCode).toBe(403);
});
test('valida no formato do contrato', async () => {
  const r = await pedir('POST', '/api/usuarios', 'admin', { nome: '', status: 'x' });
  expect(r.statusCode).toBe(400);
  expect(r.json().erro.campos.map((c: { caminho: string }) => c.caminho)).toContain('nome');
  expect((await pedir('GET', '/api/clientes/123', 'admin')).statusCode).toBe(400);
});
test('endereço desconhecido dá 404 em JSON', async () => {
  expect((await pedir('GET', '/api/nada')).json().erro.codigo).toBe('nao_encontrado');
});
