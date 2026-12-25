// Empacota a API e o @rrvm/shared; as demais dependências ficam em node_modules.
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8'));
await build({
  entryPoints: { server: 'src/server.ts', 'criar-admin': 'src/db/criar-admin.ts', importar: 'src/importador/cli.ts' }, outdir: 'dist', bundle: true, platform: 'node', format: 'esm', target: 'node22', sourcemap: true,
  external: Object.keys(dependencies).filter((d) => d !== '@rrvm/shared').flatMap((d) => [d, `${d}/*`]),
});
