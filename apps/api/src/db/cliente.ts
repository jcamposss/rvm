import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { config, PASTA_API } from '../config.ts';
import { garantirDadosIniciais, garantirPrimeiroAdmin, limparAntigos } from './iniciais.ts';
import * as schema from './schema.ts';

/** O mesmo tipo para PostgreSQL e PGlite; `tx` de transaction() também serve. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Banco = { db: Db; tipo: 'pglite' | 'postgres'; fechar: () => Promise<void> };

const migrationsFolder = join(PASTA_API, 'drizzle');

/** Abre o banco, aplica as migrações e inclui os dados iniciais (configuração, catálogo e faixas). Testes: abrirBanco({ memoria: true }). */
export async function abrirBanco(opcoes: { memoria?: boolean } = {}): Promise<Banco> {
  const banco = await conectar(opcoes);
  await garantirDadosIniciais(banco.db);
  if (!opcoes.memoria) {
    await limparAntigos(banco.db);
    await garantirPrimeiroAdmin(banco.db);
  }
  return banco;
}
async function conectar(opcoes: { memoria?: boolean }): Promise<Banco> {
  if (config.databaseUrl && !opcoes.memoria) {
    const { default: pg } = await import('pg');
    const { drizzle } = await import('drizzle-orm/node-postgres');
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
    const db = drizzle(pool, { schema });
    await migrate(db, { migrationsFolder });
    return { db, tipo: 'postgres', fechar: () => pool.end() };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const { drizzle } = await import('drizzle-orm/pglite');
  const { migrate } = await import('drizzle-orm/pglite/migrator');
  if (!opcoes.memoria) mkdirSync(config.pastaDados, { recursive: true });
  const cliente = opcoes.memoria ? new PGlite() : new PGlite(join(config.pastaDados, 'pglite'));
  const db = drizzle(cliente, { schema });
  await migrate(db, { migrationsFolder });
  return { db, tipo: 'pglite', fechar: () => cliente.close() };
}
export const verificarBanco = (db: Db) => db.execute(sql`select 1`);
