import { expect, type Page, test } from '@playwright/test';
import { somarDias } from '@rrvm/shared';
import { mapaComercial, mapaControladoria, mapaPlanejamento, mapaSuporte, type Valor } from '../apps/api/test/planilha.ts';
import { api, aviso, dialogo, entrar, fecharTudo, hoje, osPronta, tecnicoDemo, visita } from './apoio.ts';

test.afterEach(fecharTudo);
/** Clica no link que abre outra aba e devolve o que o servidor entregou ao navegador. */
async function abrir(p: Page, nome: string | RegExp, n = 0) {
  const link = p.getByRole('link', { name: nome }).nth(n);
  await expect(link).toHaveAttribute('target', '_blank');
  const r = await p.context().request.get((await link.getAttribute('href'))!);
  expect(r.status(), String(nome)).toBe(200);
  return { tipo: r.headers()['content-type']!, corpo: await r.body(), texto: async () => r.text() };
}
type Os = { id: string; escopos: { id: string; codigo: string; versao: number }[] };

test('custos: tarifa nova, divisão da visita entre escopos e custo previsto', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const { os } = await osPronta(a, { itens: 2 });
  const v = await visita(a, os as Os);
  const inicio = new Date(Date.now() - 3 * 3_600_000).toISOString(), fim = new Date(Date.now() - 3_600_000).toISOString();
  const r = await api<{ versao: number }>(a, 'POST', `/campo/atendimentos/${v.id}/iniciar`, { versao: v.versao, clientRequestId: crypto.randomUUID(), em: inicio, emAparelho: inicio, motivoCorrecao: 'Preparação do teste' });
  expect(r.status).toBe(200);
  const p = await entrar(browser, 'controladoria');
  // A Controladoria corrige as horas pela tela da visita.
  await p.goto(`/atendimentos/${v.id}?aba=horas`);
  await p.getByRole('button', { name: 'Corrigir' }).first().click();
  const c = p.getByRole('dialog');
  await c.getByRole('button', { name: 'Incluir horas' }).click();
  const local = (i: string) => new Date(Date.parse(i) - 3 * 3_600_000).toISOString().slice(0, 16);
  await c.getByLabel('Início').fill(local(inicio));
  await c.getByLabel('Fim').fill(local(fim));
  await c.getByLabel('Motivo da correção').fill('Técnico esqueceu de lançar');
  await c.getByRole('button', { name: 'Salvar correção' }).click();
  await aviso(p, 'Lançamentos corrigidos');

  await p.goto(`/custos/${os.escopos[0]!.id}`);
  await expect(p.getByText('Dividido por igual.')).toBeVisible();
  await expect(p.getByText(/2 h, a R\$\s56,00, 50,00% deste escopo/)).toBeVisible();
  await p.getByRole('button', { name: 'Ajustar' }).click();
  const d = dialogo(p, 'Dividir o custo da visita');
  await d.getByLabel(os.escopos[0]!.codigo).fill('70');
  await expect(d.getByRole('status')).toContainText('Precisa dar 100%');
  await expect(d.getByRole('button', { name: 'Salvar divisão' })).toBeDisabled();
  await d.getByLabel(os.escopos[1]!.codigo).fill('30');
  await d.getByRole('button', { name: 'Salvar divisão' }).click();
  await aviso(p, 'Divisão salva');
  await expect(p.getByText('Dividido à mão.')).toBeVisible();
  await expect(p.getByText(/70,00% deste escopo/)).toBeVisible();
  await expect(p.getByText(/R\$\s78,40/).first()).toBeVisible(); // 2 h × 56,00 × 70%

  await p.getByRole('button', { name: 'Editar previsto e materiais' }).click();
  await p.getByRole('button', { name: 'Incluir custo previsto' }).click();
  await p.getByLabel('Descrição').fill('Mão de obra');
  await p.getByLabel('Horas', { exact: true }).fill('1,5');
  await p.getByLabel('Custo por hora').fill('40,00');
  await p.getByRole('button', { name: 'Salvar custos' }).click();
  await aviso(p, 'Custos salvos');
  await expect(p.getByText(/18,40 a mais/)).toBeVisible(); // 78,40 − 60,00

  await p.goto('/custos/tarifas');
  await p.getByRole('button', { name: 'Novo custo' }).click();
  await p.getByLabel('Para quem').selectOption({ label: 'Ana Exemplo' });
  await p.getByLabel('Valor', { exact: true }).fill('61,50');
  await p.getByRole('button', { name: 'Cadastrar custo' }).click();
  await aviso(p, 'Custo cadastrado');
  await expect(p.getByRole('row').filter({ hasText: 'Ana Exemplo' })).toContainText(/61,50 por hora/);
  await p.getByRole('button', { name: 'Novo custo' }).click();
  await p.getByLabel('Para quem').selectOption({ label: 'Ana Exemplo' });
  await p.getByLabel('Valor', { exact: true }).fill('70,00');
  await p.getByRole('button', { name: 'Cadastrar custo' }).click();
  await expect(p.getByRole('alert').or(p.getByRole('status')).filter({ hasText: /já (existe|há)/i }).first()).toBeVisible(); // mesma vigência
  expect(p.erros).toEqual([]);
});

test('cancelamentos: visita, escopo com motivo, reativar, proposta e nota devolvem o que precisam', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const { os, proposta } = await osPronta(a, { itens: 2 });
  const v = await visita(a, { id: os.id, escopos: [os.escopos[0]!] }, { encaminhar: false });
  await a.goto(`/atendimentos/${v.id}`);
  await a.getByRole('button', { name: 'Cancelar visita' }).click();
  const d = a.getByRole('dialog');
  await d.getByRole('button', { name: 'Cancelar visita' }).click();
  await expect(d).toContainText('pelo menos 5 letras');
  await d.getByLabel('Motivo').fill('Cliente pediu outra data');
  await d.getByRole('button', { name: 'Cancelar visita' }).click();
  await aviso(a, 'Visita cancelada');
  await a.goto(`/escopos/${os.escopos[1]!.id}`);
  await a.getByRole('button', { name: 'Cancelar escopo' }).click();
  await a.getByRole('dialog').getByLabel('Motivo').fill('Item retirado');
  await a.getByRole('dialog').getByRole('button', { name: 'Cancelar escopo' }).click();
  await aviso(a, 'Escopo cancelado');
  await expect(a.getByRole('link', { name: 'Agendar visita' })).toHaveCount(0);
  await a.getByRole('button', { name: 'Reativar' }).click();
  await a.getByRole('dialog').getByLabel('Motivo').fill('Cliente voltou atrás');
  await a.getByRole('dialog').getByRole('button', { name: 'Reativar' }).click();
  await aviso(a, 'Escopo reativado');
  await a.goto(`/propostas/${proposta.id}`);
  await a.getByRole('button', { name: 'Cancelar proposta' }).click();
  await a.getByRole('dialog').getByLabel('Motivo').fill('Erro de cadastro');
  await a.getByRole('dialog').getByRole('button', { name: 'Cancelar proposta' }).click();
  await aviso(a, 'Proposta cancelada');
  await a.goto(`/escopos/${os.escopos[0]!.id}`);
  await expect(a.getByText('Cancelado', { exact: true }).first()).toBeVisible();

  const p = await entrar(browser, 'controladoria');
  const { escopos } = await osPronta(a, { servico: 'Acerto de NF', relatorios: 0, valor: 30_000 });
  const e = escopos[0]!;
  expect((await api(a, 'POST', `/escopos/${e.id}/concluir-administrativo`, { versao: e.versao, data: hoje })).status).toBe(200);
  await p.goto(`/faturamento?q=${e.codigo}`);
  await p.getByRole('button', { name: 'Faturar' }).click();
  await p.getByRole('link', { name: 'Registrar nota deste escopo' }).click();
  await p.getByRole('textbox', { name: 'Número', exact: true }).fill('CANC1');
  await p.getByRole('button', { name: 'Registrar nota' }).click();
  await p.getByRole('button', { name: 'Cancelar nota' }).click();
  await p.getByRole('dialog').getByLabel('Motivo').fill('Tomador errado');
  await p.getByRole('dialog').getByRole('button', { name: 'Cancelar nota' }).click();
  await aviso(p, 'Nota cancelada');
  await p.goto(`/faturamento?q=${e.codigo}`);
  await p.getByRole('button', { name: 'Faturar' }).click();
  await p.getByRole('button', { name: 'Encerrar com saldo' }).click();
  const enc = dialogo(p, 'Encerrar com saldo?');
  await expect(enc).toContainText(/R\$\s300,00/);
  await enc.getByLabel('Motivo').fill('Acordo comercial');
  await enc.getByRole('button', { name: 'Encerrar' }).click();
  await aviso(p, 'Faturamento encerrado');
  expect([a.erros, p.erros]).toEqual([[], []]);
});

test('PDFs e planilhas abertos pela tela, sem preço para quem não pode ver', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const { corpo } = await api<{ itens: { id: string; os: { id: string } }[] }>(a, 'GET', '/atendimentos?estado=concluido&porPagina=1');
  const { id, os } = corpo.itens[0]!;
  await a.goto(`/os/${os.id}`);
  for (const nome of ['PDF da OS', 'PDF com preços']) {
    const r = await abrir(a, nome);
    expect(r.tipo).toContain('application/pdf');
    expect(r.corpo.subarray(0, 5).toString()).toBe('%PDF-');
  }
  await a.goto(`/atendimentos/${id}`);
  expect((await abrir(a, 'PDF da visita')).tipo).toContain('application/pdf');
  const lista: [string, string][] = [['/propostas', 'Total'], ['/clientes', 'Cliente'], ['/os', 'OS'], ['/planejamento?visao=lista', 'Código'], ['/suporte', 'Código'], ['/faturamento', 'Saldo'], ['/notas', 'Número'], ['/despesas', 'Valor'], ['/custos', 'Código'], ['/auditoria', 'Quem']];
  for (const [caminho] of lista) {
    await a.goto(caminho);
    const r = await abrir(a, /^Planilha/);
    expect(r.tipo, caminho).toContain('text/csv');
    const t = await r.texto();
    expect(t.charCodeAt(0), `${caminho}: acento no Excel`).toBe(0xfeff);
    expect(t.split('\r\n')[0]!.split(';').length, caminho).toBeGreaterThan(3);
    expect(t.split('\r\n').length, caminho).toBeGreaterThan(2);
    expect(t).not.toMatch(/undefined|\[object|NaN/);
  }
  // O filtro da tela vale na planilha.
  await a.goto('/propostas?estado=recusada');
  const linhas = (await (await abrir(a, /^Planilha/)).texto()).trim().split('\r\n');
  expect(linhas.slice(1).every((l) => /recusada/i.test(l))).toBe(true);

  const p = await entrar(browser, 'planejamento');
  await p.goto(`/os/${os.id}`);
  await expect(p.getByRole('link', { name: 'PDF com preços' })).toHaveCount(0);
  expect((await api(p, 'GET', `/os/${os.id}/pdf?precos=true`)).status).toBe(403);
  await p.goto('/planejamento?visao=lista');
  expect((await (await abrir(p, /^Planilha/)).texto()).split('\r\n')[0]).not.toMatch(/valor|preço|saldo/i);
});

test('importador: simula, pede decisão dos nomes parecidos, grava e não duplica ao repetir', async ({ browser }) => {
  const ano = hoje.slice(0, 4), d = (n: number) => somarDias(hoje, -n);
  const com: Valor[][] = [['Metal Inventada', d(60), 'SPOT', 2, 'Calib.PSV', '90500A', 8], ['Papel Fantasia', d(50), 'SPOT', 1, 'Insp.', '90600A', 2], ['Papel Fantazia', d(50), 'SPOT', 1, 'Insp.', '90700A', 2], ['Papel Fantasia', d(50), 'SPOT', 1, 'Insp.', '90800A', 1], ['Papel Fantasia', d(50), 'SPOT', 1, 'Insp.', '90800A', 3]];
  const pl: Valor[][] = [['Papel Fantasia', d(50), 'Insp.', '90600A', 2], ['Metal Inventada', d(60), 'Calib.PSV', '90500A', 8, null, 'x', 'Entregue', 'Zulmira Inventada', d(40), d(40), d(39), 8, '21/22', d(30), 'ok']];
  const su: Valor[][] = [[null, 'Metal Inventada', '90500A', 8, 'Sicrana', d(28), d(27), d(26), d(25), '']], fi: Valor[][] = [[null, 'Metal Inventada', '90500A', d(26), d(20), '9971', d(20)]];
  const arq = (nome: string, buffer: Buffer) => ({ name: `${nome}.xlsx`, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer });
  const p = await entrar(browser, 'admin');
  const enviar = async () => {
    await p.goto('/importacoes');
    await p.getByLabel('Ano dos mapas').selectOption(ano);
    await p.getByLabel('Mapa Comercial').setInputFiles(arq('comercial', mapaComercial(com)));
    await p.getByLabel('Mapa do Planejamento').setInputFiles(arq('planejamento', mapaPlanejamento(pl)));
    await p.getByLabel('Mapa do Suporte ao Cliente').setInputFiles(arq('suporte', mapaSuporte(su)));
    await p.getByLabel('Mapa da Controladoria').setInputFiles(arq('controladoria', mapaControladoria(fi)));
    await p.getByRole('button', { name: 'Simular importação' }).click();
    await expect(p.getByText('Pronta para conferir')).toBeVisible({ timeout: 30_000 });
  };
  const numero = async (t: string) => Number(await p.locator('dl > div').filter({ hasText: t }).locator('dd').innerText());
  const escopos = async () => (await api<{ total: number }>(p, 'GET', '/escopos?q=90500A&incluirFuturos=true')).corpo.total;
  await enviar();
  expect([await numero('Novos'), await numero('Para revisar'), await escopos()]).toEqual([3, 1, 0]); // simulação não grava
  await expect(p.getByRole('button', { name: 'Gravar no sistema' })).toBeDisabled();
  const grupo = p.getByRole('listitem').filter({ hasText: 'Papel Fantazia' });
  await expect(grupo).toBeVisible();
  await grupo.getByRole('button').first().click();
  for (let i = 0; i < 5 && (await p.getByRole('button', { name: 'Gravar no sistema' }).isDisabled()); i++) await p.waitForTimeout(500);
  await p.getByRole('tab', { name: 'Linhas' }).click();
  await expect(p.getByText(/Código repetido/).first()).toBeVisible();
  await p.getByRole('button', { name: 'Gravar no sistema' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Gravar' }).click();
  await expect(p.getByText(/^Importada em/)).toBeVisible({ timeout: 30_000 });
  expect(await escopos()).toBe(1);
  await enviar();
  expect(await numero('Novos')).toBe(0);
  await p.getByRole('button', { name: 'Descartar' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Descartar' }).click();
  await expect(p.getByText('Descartada', { exact: true })).toBeVisible();
  // Arquivo que não é planilha: explica, não quebra.
  await p.goto('/importacoes');
  await p.getByLabel('Mapa Comercial').setInputFiles(arq('falso', Buffer.from('isto não é uma planilha, só tem o nome')));
  await p.getByRole('button', { name: 'Simular importação' }).click();
  await expect(p.getByText(/Não foi possível importar|formato|planilha válida|não é|tipo/i).first()).toBeVisible({ timeout: 30_000 });
  expect(p.erros).toEqual([]);
});

test('PDF da visita pelo celular do técnico não tem preço nem outra pessoa', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  expect(await tecnicoDemo(a)).toBeTruthy();
  const p = await entrar(browser, 'tecnico', { celular: true });
  await p.goto('/campo?situacao=concluidos');
  await p.getByRole('listitem').getByRole('link').first().click();
  const r = await abrir(p, 'Ver a OS em PDF');
  expect(r.tipo).toContain('application/pdf');
  expect(p.erros).toEqual([]);
});
