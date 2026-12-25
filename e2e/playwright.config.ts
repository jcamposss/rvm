import { defineConfig, devices } from '@playwright/test';

/** Porta própria e banco próprio (pasta temporária): não toca no .data de desenvolvimento. */
const porta = Number(process.env.E2E_PORT ?? 4455);
export default defineConfig({
  testDir: '.', outputDir: '../test-results', timeout: 90_000, expect: { timeout: 10_000 },
  // Um servidor e um banco para todos: os arquivos rodam em ordem, um de cada vez.
  workers: 1, fullyParallel: false, forbidOnly: !!process.env.CI, retries: 0,
  reporter: process.env.CI ? [['line'], ['html', { open: 'never', outputFolder: '../playwright-report' }]] : 'list',
  use: {
    actionTimeout: 15_000, navigationTimeout: 30_000,
    ...devices['Desktop Chrome'], viewport: { width: 1366, height: 860 }, baseURL: `http://localhost:${porta}`, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', trace: 'retain-on-failure', screenshot: 'only-on-failure',
    // E2E_CHROMIUM=/caminho/do/chrome usa outro navegador. Sem ela, o do Playwright (npx playwright install chromium).
    launchOptions: process.env.E2E_CHROMIUM ? { executablePath: process.env.E2E_CHROMIUM } : {},
  },
  webServer: { command: `node servidor.mjs ${porta}`, url: `http://localhost:${porta}/api/saude`, timeout: 180_000, reuseExistingServer: false, gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 } },
});
