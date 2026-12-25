import { type Browser, type BrowserContext, expect, type Locator, type Page } from '@playwright/test';
import { type Data, hojeSP, type Perfil, somarDias } from '@rrvm/shared';

export const SENHA = 'Demo-rrvm-2026';
export const hoje = hojeSP();
export const em = (n: number): Data => somarDias(hoje, n);

/** 1×1 px já basta: o aparelho redesenha a imagem antes de enviar. */
export const FOTO = { name: 'foto.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') };
export const PDF = { name: 'relatorio-ficticio.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n') };

export async function preencherLogin(p: Page, email: string, senha = SENHA) {
  await p.getByLabel('E-mail').fill(email);
  await p.getByLabel('Senha', { exact: true }).fill(senha);
  await p.getByRole('button', { name: 'Entrar', exact: true }).click();
}
const abertos: BrowserContext[] = [];
type Falhas = { erros: string[] };
/** Entra pela tela, em um navegador separado por pessoa. Erro de script na página derruba o teste. */
export async function entrar(browser: Browser, perfil: Perfil, o: { celular?: boolean; largura?: number; tema?: 'dark' | 'light' } = {}): Promise<Page & Falhas> {
  const c = await browser.newContext({ ...(o.celular ? { viewport: { width: o.largura ?? 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : o.largura ? { viewport: { width: o.largura, height: 800 } } : {}), ...(o.tema ? { colorScheme: o.tema } : {}), acceptDownloads: true });
  abertos.push(c);
  const p = Object.assign(await c.newPage(), { erros: [] as string[] });
  p.on('pageerror', (e) => p.erros.push(e.message));
  await p.goto('/');
  await preencherLogin(p, `${perfil}@demo.rrvm`);
  await expect(p.getByRole('heading', { level: 1 })).not.toHaveText('Entrar no sistema');
  return p;
}
export async function fecharTudo() { for (const c of abertos.splice(0)) await c.close(); }

export const aviso = (p: Page, texto: string | RegExp) => expect(p.getByRole('status').filter({ hasText: texto }).first()).toBeVisible();
export const dialogo = (p: Page, nome: string | RegExp) => p.getByRole('dialog', { name: nome });
export async function escolher(p: Page | Locator, rotulo: string, busca: string) {
  const c = p.getByRole('combobox', { name: rotulo });
  await c.fill(busca);
  await p.getByRole('option').filter({ hasText: busca }).first().click();
}
/** Desenha no quadro como um dedo. */
export async function assinar(p: Page) {
  const q = p.getByRole('dialog').locator('canvas');
  await q.scrollIntoViewIfNeeded();
  const b = (await q.boundingBox())!;
  await p.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.6);
  await p.mouse.down();
  for (let i = 1; i <= 14; i++) await p.mouse.move(b.x + b.width * (0.2 + i * 0.04), b.y + b.height * (0.5 + 0.25 * Math.sin(i)));
  await p.mouse.up();
}
export const parteCampo = async (p: Page, nome: string | RegExp) => {
  const voltar = p.getByRole('button', { name: 'Todas as partes' });
  if (await voltar.isVisible()) await voltar.click();
  await p.getByRole('navigation', { name: 'Partes do atendimento' }).getByRole('button', { name: nome }).click();
};
/** Chamada direta à API com a sessão da página: só para preparar cenário ou conferir o que a tela não mostra. */
export async function api<T = Record<string, never>>(p: Page, metodo: string, caminho: string, corpo?: unknown): Promise<{ status: number; corpo: T }> {
  const r = await p.context().request.fetch(`/api${caminho}`, { method: metodo, ...(corpo === undefined ? {} : { data: corpo }), failOnStatusCode: false });
  return { status: r.status(), corpo: (await r.json().catch(() => null)) as T };
}
export const idDaUrl = (p: Page) => new URL(p.url()).pathname.split('/')[2]!;

/** Cria, aprova e devolve OS e escopos por API: cenário para testes que começam depois da aprovação. */
export async function osPronta(admin: Page, o: { servico?: string; itens?: number; valor?: number; relatorios?: number; contrato?: { mesInicial: string; meses: number }; cliente?: string } = {}) {
  type Lista = { itens: { id: string; razaoSocial: string }[] };
  const clientes = (await api<Lista>(admin, 'GET', `/clientes?q=${encodeURIComponent(o.cliente ?? 'Papel')}`)).corpo.itens;
  const servicos = (await api<{ id: string; nome: string }[]>(admin, 'GET', '/servicos')).corpo;
  const s = servicos.find((x) => x.nome === (o.servico ?? 'Insp.'))!;
  const item = { servicoId: s.id, unitarioCentavos: o.valor ?? 100_000, previsto: { relatorio: o.relatorios ?? 1, certificado: 0, laudo: 0, art: 0 } };
  type P = { id: string; versao: number; numero: number; os: { id: string; numero: string } };
  const p = (await api<P>(admin, 'POST', '/propostas', { clienteId: clientes[0]!.id, tipo: o.contrato ? 'CONTRATO' : 'SPOT', validade: em(30), contrato: o.contrato ?? null, itens: Array.from({ length: o.itens ?? 1 }, () => item) })).corpo;
  const e = (await api<P>(admin, 'POST', `/propostas/${p.id}/enviar`, { versao: p.versao })).corpo;
  const a = (await api<P>(admin, 'POST', `/propostas/${p.id}/aprovar`, { versao: e.versao })).corpo;
  const os = (await api<{ id: string; numero: string; escopos: { id: string; codigo: string; versao: number }[] }>(admin, 'GET', `/os/${a.os.id}`)).corpo;
  return { proposta: a, os, escopos: os.escopos, clienteId: clientes[0]!.id };
}
export async function tecnicoDemo(admin: Page) { return (await api<{ id: string; nome: string }[]>(admin, 'GET', '/profissionais')).corpo.find((x) => x.nome === 'Técnico Demonstração')!.id; }
export async function visita(admin: Page, os: { id: string; escopos: { id: string }[] }, extra: Record<string, unknown> = {}) {
  const r = await api<{ id: string; versao: number }>(admin, 'POST', '/atendimentos', { osId: os.id, escopoIds: os.escopos.map((e) => e.id), responsavelId: await tecnicoDemo(admin), dataInicio: hoje, dataFim: hoje, encaminhar: true, confirmacoes: ['conflito_agenda'], motivoConfirmacao: 'Preparação do teste', ...extra });
  if (r.status !== 200) throw new Error(`visita: ${r.status} ${JSON.stringify(r.corpo)}`);
  return r.corpo;
}
