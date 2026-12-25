import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Gera /sw.js com a lista de arquivos do build. */
const cascaOffline = (): Plugin => ({
  name: 'rrvm-casca-offline', apply: 'build',
  generateBundle(_, pacote) {
    const arquivos = ['/', '/tema.js', '/logo-rrvm.webp', '/icone-192.png', '/manifest.webmanifest',
      ...Object.keys(pacote).filter((n) => /\.(js|css|woff2)$/.test(n)).map((n) => `/${n}`)];
    const versao = createHash('sha256').update(arquivos.join()).digest('hex').slice(0, 12);
    const fonte = readFileSync(new URL('./src/sw.js', import.meta.url), 'utf8');
    this.emitFile({ type: 'asset', fileName: 'sw.js', source: fonte.replaceAll('__VERSAO__', versao).replace('__ARQUIVOS__', JSON.stringify(arquivos)) });
  },
});

export default defineConfig({
  plugins: [react(), tailwindcss(), cascaOffline()],
  server: { port: 5173, host: true, proxy: { '/api': process.env.API_URL ?? 'http://127.0.0.1:3333' } },
});
