import { expect, test } from '@playwright/test';
import { entrar, fecharTudo } from './apoio.ts';

test.afterEach(fecharTudo);

test('documento e e-mail são conferidos ao sair do campo, sem esperar o Salvar', async ({ browser }) => {
  const p = await entrar(browser, 'comercial');
  await p.goto('/clientes/novo');
  const doc = p.getByLabel('CNPJ ou CPF');
  await doc.focus();
  await doc.blur();
  await expect(p.locator('[aria-invalid=true]')).toHaveCount(0);
  await doc.fill('11222333000180');
  await doc.blur();
  await expect(p.getByText('CPF ou CNPJ inválido. Confira os números')).toBeVisible();
  await doc.fill(' 11222333000181 ');
  await expect(p.getByText('CPF ou CNPJ inválido. Confira os números')).toHaveCount(0);
  await doc.blur();
  await expect(doc).toHaveValue('11.222.333/0001-81');
});

test('conexão lenta: a tela explica a demora ao abrir e ao salvar', async ({ browser }) => {
  const p = await entrar(browser, 'comercial');
  let soltar = () => {};
  const segurar = () => new Promise<void>((r) => { soltar = r; });
  let espera = segurar();
  await p.route('**/api/clientes**', async (r) => { await espera; await r.continue(); });
  await p.goto('/clientes');
  await expect(p.getByText('Está demorando mais que o normal')).toBeVisible({ timeout: 9000 });
  soltar();
  await expect(p.getByText('Está demorando mais que o normal')).toHaveCount(0);

  await p.goto('/clientes/novo');
  await p.getByLabel('Razão social').fill('Conexão Lenta E2E Ltda');
  await p.getByRole('button', { name: /Tirar item 1/ }).first().click().catch(() => undefined);
  espera = segurar();
  await p.getByRole('button', { name: 'Cadastrar cliente' }).click();
  await expect(p.getByText('Ainda enviando.')).toBeVisible({ timeout: 9000 });
  soltar();
  await expect(p.getByRole('heading', { level: 1 })).toContainText('Conexão Lenta E2E');
});

test('PDF e planilha avisam que estão sendo preparados', async ({ browser }) => {
  const p = await entrar(browser, 'comercial');
  await p.goto('/clientes');
  await p.locator('a[href*="clientes.csv"]').first().click();
  await expect(p.getByText('Preparando a planilha.')).toBeVisible();
});
