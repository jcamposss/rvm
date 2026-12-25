import { hojeSP } from '@rrvm/shared';
import { sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';

type Guardado = { foto: string; itens: Map<string, Promise<unknown>> };
const porBanco = new WeakMap<Db, Guardado>();
const MAX_ITENS = 200;
/**
 * Reaproveita uma conta pesada enquanto o banco não muda, e junta pedidos iguais simultâneos em um só.
 * A chave é a fotografia do PostgreSQL: qualquer transação confirmada, deste processo ou de outro (importador), muda a fotografia. Assim não há
 * lista de "o que invalida o quê" para esquecer. O dia entra na chave porque status e atraso dependem dele.
 * Use só com o banco, nunca dentro de transação; a chave não pode depender do usuário, e quem recebe não altera o resultado.
 */
export async function enquantoNaoMuda<T>(db: Db, chave: string, calcular: () => Promise<T>): Promise<T> {
  const r = (await db.execute(sql`select pg_current_snapshot()::text as foto`)) as unknown as { rows: { foto: string }[] };
  const foto = `${r.rows[0]!.foto}|${hojeSP()}`;
  let g = porBanco.get(db);
  if (g?.foto !== foto || g.itens.size >= MAX_ITENS) porBanco.set(db, (g = { foto, itens: new Map() }));
  const { itens } = g;
  const achado = itens.get(chave) as Promise<T> | undefined;
  if (achado) return achado;
  const conta = calcular();
  itens.set(chave, conta);
  conta.catch(() => itens.delete(chave));
  return conta;
}
