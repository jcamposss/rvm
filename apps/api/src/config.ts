import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** Pasta apps/api, tanto em src/ (dev) quanto em dist/ (produção). */
export const PASTA_API = (() => {
  let p = import.meta.dirname;
  while (!existsSync(join(p, 'package.json'))) p = dirname(p);
  return p;
})();
export const RAIZ = resolve(PASTA_API, '../..');

const producao = process.env.NODE_ENV === 'production';
export const config = {
  producao,
  porta: Number(process.env.PORT ?? 3333),
  databaseUrl: process.env.DATABASE_URL || null,
  pastaDados: resolve(RAIZ, process.env.DATA_DIR || '.data'),
  appUrl: process.env.APP_URL || null,
};
if (producao && !config.databaseUrl) throw new Error('Defina DATABASE_URL em produção');
if (producao && !config.appUrl) throw new Error('Defina APP_URL em produção');
// O cookie de sessão é Secure em produção: por http ninguém conseguiria entrar. Localhost serve para testar a versão final.
if (producao && !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(config.appUrl!)) throw new Error('APP_URL precisa começar com https://');
