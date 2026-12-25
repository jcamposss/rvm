import { expect, type Page, test } from '@playwright/test';
import { api, assinar, aviso, dialogo, em, entrar, escolher, fecharTudo, FOTO, hoje, idDaUrl, parteCampo, PDF } from './apoio.ts';

test.describe.configure({ mode: 'serial' });
test.afterAll(fecharTudo);
let escopoUrl = '', osUrl = '', codigo = '', atendimentoId = '', relatoriosAntes = 0;
const painel = async (p: Page) => { await p.goto('/indicadores'); const l = p.getByRole('listitem').filter({ hasText: 'Relatórios emitidos' }); await expect(l).toBeVisible(); return Number((await l.locator('p.condensado').innerText().catch(() => '0')).replace(/\D/g, '')); };

test('Comercial: proposta de 149,00 com 5% mostra subtotal, desconto e total; Diretoria aprova', async ({ browser }) => {
  const q = await entrar(browser, 'qualidade');
  relatoriosAntes = await painel(q);
  const p = await entrar(browser, 'comercial');
  await p.getByRole('link', { name: 'Propostas' }).first().click();
  await p.getByRole('link', { name: 'Nova proposta' }).click();
  await escolher(p, 'Cliente', 'Metalúrgica');
  await p.getByLabel('Serviço 1').selectOption({ label: 'Insp.' });
  await p.getByLabel('Valor unitário').fill('149,00');
  await p.getByLabel('Desconto', { exact: true }).fill('5');
  await p.getByLabel('Válida até').fill(em(15));
  await p.getByText('Descrição, local e quantidades previstas').click();
  await p.getByLabel('Relatórios').fill('2');
  await expect(p.locator('dl').filter({ hasText: 'Subtotal' })).toContainText(/Subtotal\s*R\$\s149,00\s*Desconto\s*− R\$\s7,45\s*Total\s*R\$\s141,55/);
  await p.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(p.getByRole('heading', { level: 1, name: /^Proposta \d+/ })).toBeVisible();
  await expect(p.locator('dl').filter({ hasText: 'Subtotal' })).toContainText(/149,00[\s\S]*7,45[\s\S]*141,55/);
  await p.getByRole('button', { name: 'Marcar como enviada' }).click();
  await dialogo(p, 'Registrar o envio ao cliente').getByRole('button', { name: 'Registrar envio' }).click();
  await aviso(p, 'Envio registrado');
  await expect(p.getByRole('link', { name: 'Editar' })).toHaveCount(0);

  const d = await entrar(browser, 'diretoria');
  await d.goto(p.url());
  await d.getByRole('button', { name: 'Aprovar' }).click();
  const confirma = dialogo(d, 'Aprovar a proposta?');
  await expect(confirma).toContainText(/1 ordem de serviço e 1 escopo, no valor de R\$\s141,55/);
  // Duplo clique: a tela não pode criar duas OS.
  await confirma.getByRole('button', { name: 'Aprovar' }).dblclick();
  await d.getByRole('link', { name: /Abrir OS-/ }).click();
  await expect(d.getByRole('heading', { level: 1 })).toContainText(/OS-\d{6}/);
  osUrl = new URL(d.url()).pathname;
  await d.getByRole('link', { name: /^\d+A/ }).first().click();
  await expect(d.getByRole('heading', { level: 1 })).toContainText(/^\d+A: Insp\./);
  codigo = (await d.getByRole('heading', { level: 1 }).innerText()).split(':')[0]!;
  escopoUrl = new URL(d.url()).pathname;
  await expect(d.getByText('Agendar', { exact: true }).first()).toBeVisible();
  await expect(d.getByRole('link', { name: 'Agendar visita' })).toHaveCount(0); // diretoria só lê a agenda
  expect([p.erros, d.erros, q.erros]).toEqual([[], [], []]);
});

test('Planejamento: agenda com aviso de conflito e motivo', async ({ browser }) => {
  const p = await entrar(browser, 'planejamento');
  await p.goto(escopoUrl);
  await expect(p.getByText(/R\$/)).toHaveCount(0); // planejamento não vê valor
  await p.getByRole('link', { name: 'Agendar visita' }).click();
  await p.getByLabel('Primeiro dia').fill(hoje);
  await expect(p.getByLabel('Último dia')).toHaveValue(hoje);
  await p.getByLabel('Responsável').selectOption({ label: 'Técnico Demonstração (Inspetor)' });
  await expect(p.getByRole('alert')).toContainText(/conflitos? de agenda/);
  await p.getByRole('button', { name: 'Agendar visita' }).click();
  const c = p.getByRole('dialog');
  await expect(c).toContainText('já está em outro atendimento');
  await c.getByRole('button').last().click();
  await expect(c).toContainText('pelo menos 5 letras'); // sem motivo não passa
  await c.getByRole('textbox').fill('Cliente pediu para hoje');
  await c.getByRole('button').last().click();
  await aviso(p, 'Visita agendada e encaminhada');
  await expect(p.getByText('Conflito de agenda')).toBeVisible();
  atendimentoId = idDaUrl(p);
  expect(p.erros).toEqual([]);
});

test('Técnico no celular: internet cai, fecha o navegador, assina, conclui sem rede e tudo chega depois', async ({ browser }) => {
  test.setTimeout(180_000);
  let p = await entrar(browser, 'tecnico', { celular: true });
  const c = p.context();
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Meus atendimentos');
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.goto(`/campo/${atendimentoId}`);
  await expect(p.getByText(codigo).first()).toBeVisible();
  await expect(p.locator('body')).not.toContainText('141,55');
  await p.getByRole('button', { name: 'Iniciar' }).click();
  await dialogo(p, 'Iniciar atendimento').getByRole('button', { name: 'Iniciar' }).click();
  await expect(p.getByText('Tudo enviado')).toBeVisible();

  await c.setOffline(true);
  await parteCampo(p, /Checklist/);
  await expect(p.getByRole('checkbox').first()).toBeVisible();
  for (const caixa of await p.getByRole('checkbox').all()) await caixa.check();
  await parteCampo(p, /Serviço executado/);
  await p.getByRole('checkbox', { name: 'Inspeção' }).check();
  await p.getByLabel('O que foi feito').fill('Inspeção externa feita sem internet (teste).');
  await p.getByLabel('Relatórios').fill('2');
  await p.getByRole('button', { name: 'Pôr 0 nos vazios' }).click();
  await parteCampo(p, /Testes/);
  await p.locator('summary', { hasText: 'Inspeções' }).click();
  await p.getByRole('button', { name: 'Mais Externa' }).click();
  await parteCampo(p, /^Fotos/);
  const escolhida = p.waitForEvent('filechooser');
  await p.getByRole('button', { name: 'Tirar ou escolher fotos' }).click();
  await (await escolhida).setFiles(FOTO);
  await expect(p.getByRole('listitem').getByText('No aparelho')).toBeVisible();
  await expect(p.getByText('Salvo no aparelho')).toBeVisible();

  // Fecha e abre o navegador ainda sem internet: texto e foto continuam lá (RF-306.a).
  await p.close();
  p = Object.assign(await c.newPage(), { erros: [] as string[] });
  p.on('pageerror', (e) => p.erros.push(e.message));
  await p.goto(`/campo/${atendimentoId}`);
  await expect(p.getByText('Salvo no aparelho')).toBeVisible();
  await parteCampo(p, /Serviço executado/);
  await expect(p.getByLabel('O que foi feito')).toHaveValue('Inspeção externa feita sem internet (teste).');
  await parteCampo(p, /^Fotos/);
  await expect(p.getByRole('img', { name: /^Foto de/ })).toBeVisible();
  expect(await p.getByRole('img', { name: /^Foto de/ }).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

  await parteCampo(p, /Assinaturas/);
  await p.getByRole('button', { name: 'Assinar', exact: true }).first().click();
  await assinar(p);
  await p.getByRole('button', { name: 'Confirmar assinatura' }).click();
  await expect(p.getByText('Assinado', { exact: true })).toHaveCount(1);
  await p.getByRole('button', { name: 'Assinar', exact: true }).click();
  const cliente = dialogo(p, 'Assinatura do cliente');
  await assinar(p);
  await expect(cliente.getByRole('button', { name: 'Confirmar assinatura' })).toBeDisabled(); // falta o aceite
  await cliente.getByRole('checkbox').check();
  await cliente.getByLabel('Nome de quem assina').fill('Cliente Fictício');
  await cliente.getByRole('button', { name: 'Confirmar assinatura' }).click();
  await expect(p.getByText('Assinado', { exact: true })).toHaveCount(2);
  await p.getByRole('button', { name: 'Concluir', exact: true }).click();
  await dialogo(p, 'Concluir atendimento').getByRole('button', { name: 'Concluir' }).click();
  await expect(p.getByText('Mantenha o aparelho ligado até tudo ser enviado.')).toBeVisible();

  await c.setOffline(false);
  await expect(p.getByText('Tudo enviado')).toBeVisible({ timeout: 60_000 });
  await expect(p.getByRole('link', { name: 'Ver a OS em PDF' })).toBeVisible();
  const { corpo: r } = await api<{ estado: string; fotos: unknown[]; assinaturas: { valida: boolean; offline: boolean }[]; registro: { descricao: string }; retratos: unknown[] }>(p, 'GET', `/campo/atendimentos/${atendimentoId}`);
  expect(r).toMatchObject({ estado: 'concluido', registro: { descricao: 'Inspeção externa feita sem internet (teste).' } });
  expect([r.fotos.length, r.retratos.length]).toEqual([1, 1]);
  expect(r.assinaturas.map((a) => [a.valida, a.offline])).toEqual([[true, true], [true, true]]);
  expect(p.erros).toEqual([]);
});

test('Planejamento registra o documento, anexa o PDF e faz a liberação técnica', async ({ browser }) => {
  const p = await entrar(browser, 'planejamento');
  await p.goto(`${escopoUrl}?aba=documentos`);
  await p.getByRole('button', { name: 'Registrar documento' }).click();
  const f = dialogo(p, 'Registrar documento');
  await f.getByLabel('Tipo').selectOption({ label: 'Relatório' });
  await f.getByLabel('Quantos há no arquivo').fill('3');
  await f.getByLabel('Número', { exact: true }).fill('REL-E2E-1');
  await f.getByRole('button', { name: 'Registrar' }).click();
  await aviso(p, /executad/i); // 3 > 2 executados: recusado
  await f.getByLabel('Quantos há no arquivo').fill('2');
  await f.getByRole('button', { name: 'Registrar' }).click();
  await p.getByRole('link', { name: /REL-E2E-1/ }).click();
  await p.getByRole('button', { name: 'Anexar PDF' }).click();
  await p.getByLabel('Arquivo PDF').setInputFiles(PDF);
  await dialogo(p, 'Anexar PDF').getByRole('button', { name: 'Anexar', exact: true }).click();
  await aviso(p, 'Arquivo anexado');
  await p.goto(escopoUrl);
  await p.getByRole('button', { name: 'Entregar ao Suporte' }).click();
  await dialogo(p, 'Entregar ao Suporte ao Cliente').getByRole('button', { name: 'Entregar' }).click();
  await aviso(p, 'Entregue ao Suporte');
  await expect(p.getByText('Finalizado', { exact: true }).first()).toBeVisible();
  expect(p.erros).toEqual([]);
});

test('Indicador de relatórios emitidos sobe com a liberação técnica', async ({ browser }) => {
  const p = await entrar(browser, 'qualidade');
  expect(await painel(p)).toBe(relatoriosAntes + 2);
  await p.getByRole('link', { name: 'Relatórios emitidos' }).click();
  await expect(p.getByRole('heading', { name: 'De onde vem o número' })).toBeVisible();
  await expect(p.getByText('REL-E2E-1').or(p.getByText(codigo)).first()).toBeVisible();
});

test('Suporte: revisa, pede correção, libera, envia ao cliente e à Controladoria', async ({ browser }) => {
  const p = await entrar(browser, 'suporte');
  await p.goto(`/suporte?q=${codigo}`);
  await p.getByRole('link', { name: codigo }).click();
  await p.getByRole('link', { name: /REL-E2E-1/ }).click();
  const url = p.url();
  await p.getByRole('button', { name: 'Começar a revisar' }).click();
  await p.getByRole('button', { name: 'Pedir correção' }).click();
  const f = dialogo(p, 'Pedir correção');
  await f.getByLabel('Quem precisa corrigir?').selectOption({ label: 'Planejamento' });
  await f.getByLabel('O que precisa ser corrigido').fill('Falta a data no cabeçalho');
  await f.getByRole('button', { name: 'Pedir correção' }).click();
  await expect(p.getByText('Correção pedida a: Planejamento')).toBeVisible();

  const q = await entrar(browser, 'planejamento');
  await q.goto(url);
  await q.getByRole('button', { name: 'Enviar correção' }).click();
  await q.getByLabel('Arquivo PDF').setInputFiles(PDF);
  await q.getByLabel('O que mudou').fill('Data incluída');
  await q.getByRole('button', { name: 'Enviar para revisão' }).click();
  await expect(q.getByText('Revisão 2').first()).toBeVisible();

  await p.reload();
  await p.getByRole('button', { name: 'Começar a revisar' }).click();
  await p.getByRole('button', { name: 'Liberar' }).click();
  await dialogo(p, 'Liberar o documento?').getByRole('button', { name: 'Liberar' }).click();
  await expect(p.getByText('Liberada')).toBeVisible();
  await p.goto(`${escopoUrl}?aba=documentos`);
  await p.getByRole('button', { name: 'Registrar envio ao cliente' }).click();
  await dialogo(p, 'Registrar envio ao cliente').getByRole('button', { name: 'Registrar envio' }).click();
  await aviso(p, 'Envio ao cliente registrado');
  await p.getByRole('button', { name: 'Enviar à Controladoria' }).click();
  await dialogo(p, /Enviar .* à Controladoria/).getByRole('button', { name: 'Enviar à Controladoria' }).click();
  await expect(p.getByText(/Enviado à Controladoria em/)).toBeVisible();
  expect([p.erros, q.erros]).toEqual([[], []]);
});

test('Controladoria: nota parcial, bloqueio acima do saldo e nota que quita', async ({ browser }) => {
  const p = await entrar(browser, 'controladoria');
  const faturar = async (numero: string, valor: string) => {
    await p.goto(`/faturamento?q=${codigo}`);
    await p.getByRole('button', { name: 'Faturar' }).click();
    await p.getByRole('link', { name: 'Registrar nota deste escopo' }).click();
    await p.getByRole('textbox', { name: 'Número', exact: true }).fill(numero);
    await p.getByLabel(`Valor de ${codigo}`).fill(valor);
    await expect(p.getByLabel('Valor bruto da nota')).toHaveValue(valor);
    await p.getByRole('button', { name: 'Registrar nota' }).click();
  };
  await faturar('E2E1', '100,00');
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Nota E2E1');
  await p.goto(`/faturamento?q=${codigo}`);
  const linha = p.getByRole('row').filter({ hasText: codigo });
  await expect(linha).toContainText(/141,55[\s\S]*41,55/);
  await expect(linha).toContainText(/parcial/i);
  await faturar('E2E2', '50,00');
  await aviso(p, /saldo/i);
  await p.getByLabel(`Valor de ${codigo}`).fill('41,55');
  await p.getByRole('button', { name: 'Registrar nota' }).click();
  await expect(p.getByRole('heading', { level: 1 })).toHaveText('Nota E2E2');
  await p.goto(`/faturamento?q=${codigo}&situacao=faturado`);
  await expect(p.getByRole('row').filter({ hasText: codigo })).toContainText('E2E1, E2E2');
  await p.goto(osUrl);
  await expect(p.getByText(codigo).first()).toBeVisible();
  expect(p.erros).toEqual([]);
});
