import { existsSync } from 'node:fs';
import { join } from 'node:path';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import estaticos from '@fastify/static';
import { PREFIXO_API, type RespostaErro } from '@rrvm/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { config, RAIZ } from './config.ts';
import type { Db } from './db/cliente.ts';
import { ErroApi } from './http/erros.ts';
import { type Autenticar, registrarContrato } from './http/registrar.ts';
import { autenticarPorCookie } from './http/sessao.ts';
import { erroPg, semDados } from './nucleo/comum.ts';
import { manipuladores } from './rotas/index.ts';

/** Com APP_URL, só ela. Sem APP_URL (desenvolvimento), o próprio endereço ou localhost. */
function origemPermitida(origem: string, host: string | undefined): boolean {
  let o: URL;
  try { o = new URL(origem); } catch { return false; }
  if (config.appUrl) return o.origin === new URL(config.appUrl).origin;
  return o.host === host || ['localhost', '127.0.0.1', '[::1]'].includes(o.hostname);
}
/** Texto com caractere nulo ou unicode partido, data ou número fora da faixa: é a entrada que está errada, não o servidor. */
const VALOR_INVALIDO = new Set(['22003', '22007', '22008', '22021', '22P02', '22P05']);
/** Erro do banco que o usuário pode entender. O resto é 500. */
function erroDoBanco(e: unknown): ErroApi | null {
  const pg = erroPg(e);
  if (pg?.codigo === '23505') return new ErroApi('duplicado', 'Já existe um registro igual.');
  if (pg && VALOR_INVALIDO.has(pg.codigo)) return new ErroApi('validacao', 'Há um valor que o sistema não aceita. Confira datas, números e caracteres especiais.');
  if (pg?.codigo === '40001' || pg?.codigo === '40P01') return new ErroApi('regra_violada', 'Outra operação aconteceu ao mesmo tempo. Tente de novo.');
  return null;
}

export async function criarApp(db: Db, opcoes: { log?: boolean; autenticar?: Autenticar } = {}): Promise<FastifyInstance> {
  // Sem query string no log: a busca pode conter nome de pessoa (RNF-09).
  const app = Fastify({
    // Só o proxy da frente é confiável; o que o cliente escrever em X-Forwarded-For não vale.
    trustProxy: config.producao ? (_endereco, salto) => salto === 0 : false, bodyLimit: 2 * 1024 * 1024,
    logger: opcoes.log ? { serializers: { req: (r) => ({ metodo: r.method, caminho: r.url?.split('?')[0] }) } } : false,
  });
  await app.register(helmet, {
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], imgSrc: ["'self'", 'data:', 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"], frameAncestors: ["'none'"],
      upgradeInsecureRequests: config.producao ? [] : null } },
  });
  await app.register(cookie);
  await app.register(multipart);

  app.addHook('onSend', async (req, resp) => {
    resp.header('permissions-policy', 'camera=(self), geolocation=(), microphone=()');
    if (req.url.startsWith(PREFIXO_API) && !resp.hasHeader('cache-control')) resp.header('cache-control', 'no-store');
  });
  // Defesa contra CSRF, além do cookie SameSite=Strict.
  app.addHook('onRequest', async (req) => {
    const origem = req.headers.origin;
    if (req.method === 'GET' || req.method === 'HEAD' || !origem) return;
    if (!origemPermitida(origem, req.headers.host)) throw new ErroApi('sem_permissao', 'Origem não permitida.');
  });

  app.setErrorHandler((erro: Error & { statusCode?: number; code?: string }, req, resp) => {
    let e = erro instanceof ErroApi ? erro : erroDoBanco(erro);
    if (e?.codigo === 'validacao' && !(erro instanceof ErroApi)) req.log.warn({ codigo: erroPg(erro)?.codigo }, 'valor recusado pelo banco');
    if (!e && erro.statusCode === 413) e = new ErroApi('arquivo_grande', 'Arquivo grande demais.');
    if (!e && erro.statusCode && erro.statusCode < 500) e = new ErroApi('validacao', 'Requisição inválida.');
    if (!e) {
      req.log.error(semDados(erro), 'erro interno');
      e = new ErroApi('interno', 'Algo deu errado. Tente de novo.');
    }
    const corpo: RespostaErro = { erro: { codigo: e.codigo, mensagem: e.message, ...e.extras, requisicaoId: req.id } };
    return resp.status(e.status).send(corpo);
  });

  registrarContrato(app, db, opcoes.autenticar ?? autenticarPorCookie(db), manipuladores);

  const web = join(RAIZ, 'apps/web/dist');
  const temWeb = existsSync(join(web, 'index.html'));
  if (temWeb) await app.register(estaticos, { root: web });
  app.setNotFoundHandler((req, resp) => {
    if (temWeb && req.method === 'GET' && !req.url.startsWith(PREFIXO_API)) return resp.sendFile('index.html');
    throw new ErroApi('nao_encontrado', 'Endereço não encontrado.');
  });
  return app;
}
