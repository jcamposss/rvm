// Sobe o build real (apps/api/dist + apps/web/dist) com os dados de demonstração, em uma pasta temporária apagada no fim.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const raiz = resolve(import.meta.dirname, '..');
const pasta = mkdtempSync(join(tmpdir(), 'rrvm-e2e-'));
// Nunca herda DATABASE_URL: o teste não pode encostar em banco de verdade.
const { DATABASE_URL: _banco, APP_URL: _url, NODE_ENV: _ambiente, ...resto } = process.env;
const env = { ...resto, DATA_DIR: pasta, PORT: process.argv[2] ?? '4455' };
const apagar = () => rmSync(pasta, { recursive: true, force: true });
const seed = spawnSync(process.execPath, ['--import', 'tsx', 'src/db/seed.ts'], { cwd: join(raiz, 'apps/api'), env, stdio: 'inherit' });
if (seed.status !== 0) { apagar(); process.exit(1); }
const api = spawn(process.execPath, ['dist/server.js'], { cwd: join(raiz, 'apps/api'), env, stdio: ['ignore', 'ignore', 'inherit'] });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => api.kill('SIGTERM'));
api.on('exit', (c) => { apagar(); process.exit(c ?? 0); });
