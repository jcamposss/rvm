import { criarApp } from './app.ts';
import { config } from './config.ts';
import { abrirBanco } from './db/cliente.ts';
import { limparAntigos } from './db/iniciais.ts';
import { semDados } from './nucleo/comum.ts';

/** Falha ao subir: sem o SQL e os parâmetros que o erro do Drizzle carrega (ex.: hash da senha do primeiro administrador). */
const banco = await abrirBanco().catch((e: unknown): never => { console.error('Não foi possível abrir o banco:', JSON.stringify(semDados(e))); process.exit(1); });
const app = await criarApp(banco.db, { log: true });
// Sem isto, uma queda do PostgreSQL com conexão ociosa derrubaria o processo. O pool reconecta sozinho.
(banco.db as unknown as { $client: { on?: (evento: string, f: (e: Error) => void) => void } }).$client.on?.('error', (e) => app.log.error({ erro: e.message }, 'conexão com o banco caiu'));
const limpeza = setInterval(() => void limparAntigos(banco.db).catch((e: unknown) => app.log.error(semDados(e), 'limpeza diária falhou')), 24 * 3_600_000);
app.addHook('onClose', () => { clearInterval(limpeza); return banco.fechar(); });
for (const sinal of ['SIGINT', 'SIGTERM'] as const) process.once(sinal, () => void app.close().then(() => process.exit(0)));
await app.listen({ port: config.porta, host: '0.0.0.0' });
