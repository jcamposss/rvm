import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';
import { api, entrar, fecharTudo, osPronta, visita } from './apoio.ts';

test.afterEach(fecharTudo);
/** Nada passa da borda (nem escondido por corte), nenhum erro grave de acessibilidade. */
async function conferir(p: Page, onde: string) {
  await expect(p.getByRole('status', { name: 'Carregando' })).toHaveCount(0);
  await p.waitForLoadState('networkidle');
  const m = await p.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const rola = (e: Element | null): boolean => !!e && e !== document.body && (/(auto|scroll)/.test(getComputedStyle(e).overflowX) || rola(e.parentElement));
    return { sobra: document.documentElement.scrollWidth - w, fora: [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.right > w + 1 && !rola(e); }).slice(0, 3).map((e) => e.outerHTML.slice(0, 120)) };
  });
  expect(m, onde).toEqual({ sobra: 0, fora: [] });
  const { violations } = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]!.html.slice(0, 120)}`), onde).toEqual([]);
}
const TELAS = ['/', '/propostas', '/propostas/nova', '/clientes', '/os', '/planejamento', '/planejamento?visao=lista', '/agenda', '/agenda?visao=mes', '/suporte', '/documentos', '/faturamento', '/notas', '/despesas', '/custos', '/indicadores', '/indicadores/prazo_inspecao', '/usuarios', '/importacoes', '/auditoria'];
for (const [nome, o] of [['celular de 360 px, escuro', { celular: true, largura: 360, tema: 'dark' }], ['computador de 1280 px, claro', { largura: 1280, tema: 'light' }]] as const) test(`telas do escritório: ${nome}`, async ({ browser }) => {
  test.setTimeout(240_000);
  const p = await entrar(browser, 'admin', o);
  for (const t of TELAS) await test.step(t, async () => { await p.goto(t); await conferir(p, t); });
  expect(p.erros).toEqual([]);
});
test('todas as partes do atendimento em 360 px, escuro, com botões de pelo menos 44 px', async ({ browser }) => {
  test.setTimeout(180_000);
  const a = await entrar(browser, 'admin');
  const { os } = await osPronta(a, { servico: 'Calib.PSV' });
  const v = await visita(a, os);
  const agora = new Date().toISOString();
  expect((await api(a, 'POST', `/campo/atendimentos/${v.id}/iniciar`, { versao: v.versao, clientRequestId: crypto.randomUUID(), em: agora, emAparelho: agora })).status).toBe(200);
  const p = await entrar(browser, 'tecnico', { celular: true, largura: 360, tema: 'dark' });
  await conferir(p, 'lista');
  for (const s of ['', 'local', 'checklist', 'equipamento', 'servico', 'testes', 'fotos', 'avarias', 'horas', 'documentos', 'assinaturas']) await test.step(s || 'índice', async () => {
    await p.goto(`/campo/${v.id}${s && `?s=${s}`}`);
    await expect(p.getByText('Tudo enviado')).toBeVisible();
    await conferir(p, s);
    const pequenos = await p.locator('main button:visible, main a:visible, main input:not([type=checkbox]):visible, main select:visible').evaluateAll((l) => l.filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => (e as HTMLElement).innerText || e.outerHTML.slice(0, 100)));
    expect(pequenos, s).toEqual([]);
  });
  expect(p.erros).toEqual([]);
});
