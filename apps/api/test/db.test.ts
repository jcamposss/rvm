import { normalizarTexto } from '@rrvm/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Banco, abrirBanco } from '../src/db/cliente.ts';
import * as t from '../src/db/schema.ts';

let b: Banco;
beforeAll(async () => { b = await abrirBanco({ memoria: true }); }, 60_000);
afterAll(() => b.fechar());
/** Mensagem do banco, que o Drizzle põe em `cause`. */
const erroDe = async (p: Promise<unknown>) => {
  try { await p; } catch (e) { return `${(e as Error).message} ${((e as Error).cause as Error | undefined)?.message ?? ''}`; }
  return 'sem erro';
};

describe('migrações', () => {
  it('criam todas as tabelas e aplicar de novo não falha', async () => {
    const r = await b.db.execute(sql`select count(*)::int as n from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`);
    expect((r as unknown as { rows: { n: number }[] }).rows[0]!.n).toBe(54);
  });
  it('sem_acento é igual a normalizarTexto', async () => {
    for (const s of ['  Andréia  ÇÃO \u00a0 Ünïq ', 'JOÃO', 'ñandú ÝÅ', 'a\tb\nc']) {
      const r = await b.db.execute(sql`select sem_acento(${s}) as v`);
      expect((r as unknown as { rows: { v: string }[] }).rows[0]!.v).toBe(normalizarTexto(s));
    }
  });
});

describe('integridade', () => {
  it('auditoria não aceita alterar nem apagar', async () => {
    await b.db.insert(t.auditoria).values({ acao: 'criar', entidade: 'cliente', resumo: 'x' });
    expect(await erroDe(b.db.update(t.auditoria).set({ resumo: 'y' }))).toMatch(/só aceita inclusão/);
    expect(await erroDe(b.db.delete(t.auditoria))).toMatch(/só aceita inclusão/);
    expect(await erroDe(b.db.execute(sql`truncate auditoria`))).toMatch(/só aceita inclusão/);
  });
  it('valores fora da lista e nomes repetidos sem acento são recusados', async () => {
    await b.db.insert(t.profissionais).values({ nome: 'Técnico Fictício' });
    expect(await erroDe(b.db.insert(t.profissionais).values({ nome: 'TECNICO  ficticio' }))).toMatch(/nome_busca/);
    expect(await erroDe(b.db.execute(sql`insert into usuarios (nome, email, senha_hash) values ('a', 'A@x.com', 'x')`))).toMatch(/email_minusculo/);
    const [c] = await b.db.insert(t.clientes).values({ razaoSocial: 'Empresa Fictícia Um' }).returning();
    expect(await erroDe(b.db.insert(t.ordensServico).values({ numero: 1, codigoBase: '1', clienteId: c!.id, tipo: 'OUTRO' as never }))).toMatch(/ordens_servico_tipo/);
    expect((await b.db.select().from(t.clientes).where(eq(t.clientes.razaoBusca, 'empresa ficticia um'))).length).toBe(1);
  });
});
