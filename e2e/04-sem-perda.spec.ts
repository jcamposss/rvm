import { expect, type Page, test } from '@playwright/test';
import { api, aviso, dialogo, em, entrar, escolher, fecharTudo, osPronta, parteCampo, preencherLogin, visita } from './apoio.ts';

test.afterEach(fecharTudo);
type Campo = { id: string; versao: number; estado: string; registro: { descricao: string | null; observacoes: string | null } };
const noServidor = async (p: Page, id: string) => (await api<Campo>(p, 'GET', `/campo/atendimentos/${id}`)).corpo;
const descricao = (p: Page) => p.getByLabel('O que foi feito');
async function emAndamento(admin: Page, p: Page) {
  const { os } = await osPronta(admin);
  const v = await visita(admin, os);
  await p.goto(`/campo/${v.id}`);
  await p.getByRole('button', { name: 'Iniciar' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Iniciar' }).click();
  await expect(p.getByText('Tudo enviado')).toBeVisible();
  await parteCampo(p, /Serviço executado/);
  return v.id;
}
/** O Planejamento mexe no mesmo registro, por outro caminho. */
async function outroEscreve(admin: Page, id: string, texto: string) {
  const a = await noServidor(admin, id);
  const r = await api(admin, 'PUT', `/campo/atendimentos/${id}/registro`, { versao: a.versao, clientRequestId: crypto.randomUUID(), registro: { ...a.registro, descricao: texto } });
  expect(r.status).toBe(200);
}

test('escritório: a sessão termina no meio de um formulário e nada se perde', async ({ browser }) => {
  const p = await entrar(browser, 'comercial');
  await p.goto('/propostas/nova');
  await escolher(p, 'Cliente', 'Metalúrgica');
  await p.getByLabel('Serviço 1').selectOption({ label: 'Insp.' });
  await p.getByLabel('Valor unitário').fill('321,00');
  await p.getByLabel('Condições comerciais').fill('Texto longo que deu trabalho');
  await p.context().clearCookies();
  await p.getByRole('button', { name: 'Salvar rascunho' }).click();
  const d = dialogo(p, 'Sua sessão terminou');
  await expect(d).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(d).toBeVisible();
  await expect(d.getByLabel('E-mail')).toHaveValue('comercial@demo.rrvm');
  await preencherLogin(p, 'comercial@demo.rrvm', 'senha errada');
  await expect(d.getByRole('alert')).toBeVisible();
  await preencherLogin(p, 'comercial@demo.rrvm');
  await expect(d).toHaveCount(0);
  await expect(p.getByLabel('Condições comerciais')).toHaveValue('Texto longo que deu trabalho');
  await expect(p.getByLabel('Valor unitário')).toHaveValue('321,00');
  await p.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(p.getByRole('heading', { level: 1, name: /^Proposta \d+/ })).toBeVisible();
  await expect(p.getByText('Texto longo que deu trabalho')).toBeVisible();
  expect(p.erros).toEqual([]);
});

test('se outra pessoa entra no aviso de sessão, a tela da anterior fecha', async ({ browser }) => {
  const p = await entrar(browser, 'comercial');
  await p.goto('/propostas/nova');
  await p.getByLabel('Condições comerciais').fill('Segredo do comercial');
  await p.context().clearCookies();
  await p.getByLabel('Buscar no sistema').fill('Papel');
  await expect(dialogo(p, 'Sua sessão terminou')).toBeVisible();
  await dialogo(p, 'Sua sessão terminou').getByLabel('E-mail').fill('suporte@demo.rrvm');
  await preencherLogin(p, 'suporte@demo.rrvm');
  await expect(p.getByText('Seu perfil não abre esta tela')).toBeVisible();
  await expect(p.getByText('Segredo do comercial')).toHaveCount(0);
  await expect(p.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Propostas' })).toHaveCount(0);
});

test('técnico: sessão expira com rascunho não enviado; outra pessoa usa o aparelho; o rascunho chega quando o dono volta', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const p = await entrar(browser, 'tecnico', { celular: true });
  const id = await emAndamento(a, p);
  await p.context().setOffline(true);
  await descricao(p).fill('Escrito sem internet e com a sessão vencida');
  await expect(p.getByText('Salvo no aparelho')).toBeVisible();
  await p.context().clearCookies();
  await p.context().setOffline(false);
  await expect(dialogo(p, 'Sua sessão terminou')).toBeVisible({ timeout: 20_000 });
  await dialogo(p, 'Sua sessão terminou').getByLabel('E-mail').fill('planejamento@demo.rrvm');
  await preencherLogin(p, 'planejamento@demo.rrvm');
  await expect(dialogo(p, 'Sua sessão terminou')).toHaveCount(0);
  await p.waitForTimeout(1500);
  expect((await noServidor(a, id)).registro.descricao).toBeNull(); // nada vai em nome de outra pessoa
  await p.context().clearCookies();
  await p.goto('/');
  await preencherLogin(p, 'tecnico@demo.rrvm');
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Meus atendimentos');
  await expect.poll(async () => (await noServidor(a, id)).registro.descricao).toBe('Escrito sem internet e com a sessão vencida');
  expect(p.erros).toEqual([]);
});

test('técnico: sessão expira no meio da digitação, entra de novo e continua na mesma tela', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const p = await entrar(browser, 'tecnico', { celular: true });
  const id = await emAndamento(a, p);
  await p.context().clearCookies();
  await descricao(p).fill('Digitado depois que a sessão venceu');
  await expect(dialogo(p, 'Sua sessão terminou')).toBeVisible({ timeout: 20_000 });
  await preencherLogin(p, 'tecnico@demo.rrvm');
  await expect(descricao(p)).toHaveValue('Digitado depois que a sessão venceu');
  await expect(p.getByText('Tudo enviado')).toBeVisible();
  expect((await noServidor(a, id)).registro.descricao).toBe('Digitado depois que a sessão venceu');
});

test('técnico: digita e sai da conta na mesma hora', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const p = await entrar(browser, 'tecnico', { celular: true });
  const id = await emAndamento(a, p);
  await descricao(p).fill('Última frase antes de sair');
  await p.getByRole('button', { name: 'Sua conta' }).click();
  await p.getByRole('button', { name: 'Sair da conta' }).click();
  await expect(p.getByRole('heading', { name: 'Entrar no sistema' })).toBeVisible();
  expect((await noServidor(a, id)).registro.descricao).toBe('Última frase antes de sair');
});

for (const escolha of ['Usar a minha', 'Usar a do sistema'] as const) test(`conflito de versão no celular: ${escolha.toLowerCase()}`, async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const p = await entrar(browser, 'tecnico', { celular: true });
  const id = await emAndamento(a, p);
  await p.context().setOffline(true);
  await descricao(p).fill('Versão do técnico');
  await expect(p.getByText('Salvo no aparelho')).toBeVisible();
  await outroEscreve(a, id, 'Versão do escritório');
  await p.waitForTimeout(4000);
  await p.context().setOffline(false);
  await expect(p.getByText('Este atendimento mudou no sistema')).toBeVisible({ timeout: 20_000 });
  expect((await noServidor(a, id)).registro.descricao).toBe('Versão do escritório'); // nada em silêncio
  await p.getByRole('button', { name: 'Comparar e escolher' }).click();
  const d = dialogo(p, 'Qual versão vale?');
  await expect(d).toContainText('Versão do escritório');
  await expect(d).toContainText('Versão do técnico');
  await d.getByRole('button', { name: escolha }).click();
  await expect(p.getByText('Tudo enviado')).toBeVisible();
  const fim = escolha === 'Usar a minha' ? 'Versão do técnico' : 'Versão do escritório';
  await expect(descricao(p)).toHaveValue(fim);
  expect((await noServidor(a, id)).registro.descricao).toBe(fim);
  expect(p.erros).toEqual([]);
});

test('envio recusado: a visita foi cancelada enquanto o técnico trabalhava sem internet', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const { os } = await osPronta(a);
  const v = await visita(a, os);
  const p = await entrar(browser, 'tecnico', { celular: true });
  await p.goto(`/campo/${v.id}`);
  await expect(p.getByRole('button', { name: 'Iniciar' })).toBeVisible();
  await p.context().setOffline(true);
  await p.getByRole('button', { name: 'Iniciar' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Iniciar' }).click();
  await parteCampo(p, /Serviço executado/);
  await descricao(p).fill('Trabalho feito mesmo assim');
  await expect(p.getByText('Salvo no aparelho')).toBeVisible();
  expect((await api(a, 'POST', `/atendimentos/${v.id}/cancelar`, { versao: v.versao, motivo: 'Cliente desmarcou' })).status).toBe(200);
  await p.waitForTimeout(4000);
  await p.context().setOffline(false);
  await expect(p.getByText('Precisa de você')).toBeVisible({ timeout: 20_000 });
  await expect(descricao(p)).toHaveValue('Trabalho feito mesmo assim');
  await p.reload();
  await expect(p.getByText('Precisa de você')).toBeVisible();
  await parteCampo(p, /Serviço executado/);
  await expect(descricao(p)).toHaveValue('Trabalho feito mesmo assim');
  // Sai do impasse por decisão da pessoa, sem ficar presa.
  for (let i = 0; i < 4 && (await p.getByRole('button', { name: /^(Resolver|Comparar e escolher)$/ }).isVisible()); i++) {
    await p.getByRole('button', { name: /^(Resolver|Comparar e escolher)$/ }).click();
    await p.getByRole('dialog').getByRole('button', { name: /^(Descartar este envio|Usar a do sistema)$/ }).click();
    await p.waitForTimeout(800);
  }
  await expect(p.getByText('Precisa de você')).toHaveCount(0);
  expect(p.erros).toEqual([]);
});

test('escritório: duas pessoas no mesmo escopo; a segunda vê a diferença antes de gravar', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const { escopos } = await osPronta(a);
  const p = await entrar(browser, 'planejamento');
  await p.goto(`/escopos/${escopos[0]!.id}/editar`);
  await p.getByLabel('Município de execução').fill('Campinas');
  const atual = (await api<{ versao: number }>(a, 'GET', `/escopos/${escopos[0]!.id}`)).corpo;
  expect((await api(a, 'PATCH', `/escopos/${escopos[0]!.id}`, { versao: atual.versao, motivo: 'Outra pessoa', municipioExecucao: 'Taubaté' })).status).toBe(200);
  await p.getByLabel('Motivo').fill('Cliente informou o local');
  await p.getByRole('button', { name: 'Salvar escopo' }).click();
  const d = p.getByRole('dialog');
  await expect(d).toContainText('Taubaté');
  await expect(d).toContainText('Campinas');
  await d.getByRole('button', { name: /minha/i }).click();
  await aviso(p, 'Escopo salvo');
  await p.goto(`/escopos/${escopos[0]!.id}?aba=historico`);
  await expect(p.getByText('Cliente informou o local')).toBeVisible();
  expect(em(0)).toBeTruthy();
});
