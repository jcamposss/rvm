import { expect, test } from '@playwright/test';
import { api, assinar, aviso, dialogo, em, entrar, escolher, fecharTudo, hoje, idDaUrl, parteCampo } from './apoio.ts';

test.afterEach(fecharTudo);
const foto = (nome: string) => (process.env.E2E_FOTOS ? { path: `${process.env.E2E_FOTOS}/${nome}.png`, fullPage: true } : null);

test('equipamento escolhido na proposta chega ao técnico, e a visita entra no histórico dele', async ({ browser }) => {
  test.setTimeout(120_000);
  const p = await entrar(browser, 'comercial');
  await p.goto('/propostas/nova');
  await escolher(p, 'Cliente', 'Metalúrgica');
  await p.getByLabel('Serviço 1').selectOption({ label: 'Insp.' });
  await p.getByLabel('Valor unitário').fill('100,00');
  await p.getByLabel('Válida até').fill(em(15));
  await p.getByText('Equipamentos do cliente').click();
  // Cadastra um novo sem sair da proposta: ele já fica escolhido.
  for (const [nome, serie] of [['Vaso de ar E2E', 'E2E-01'], ['Válvula E2E', 'E2E-02']] as const) {
    await p.getByRole('button', { name: 'Cadastrar equipamento' }).click();
    const d = dialogo(p, 'Novo equipamento');
    await d.getByRole('textbox', { name: /^Equipamento/ }).fill(nome);
    await d.getByLabel('Número de série').fill(serie);
    await d.getByRole('button', { name: 'Salvar equipamento' }).click();
    await expect(d).toHaveCount(0);
    await expect(p.getByRole('checkbox', { name: nome })).toBeChecked();
  }
  await p.getByRole('button', { name: 'Usar 2' }).click();
  await expect(p.getByLabel('Quantidade', { exact: true })).toHaveValue('2');
  if (foto('eq-proposta')) await p.screenshot(foto('eq-proposta')!);
  await p.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(p.getByText('Equipamentos: Vaso de ar E2E, série E2E-01; Válvula E2E, série E2E-02')).toBeVisible();
  const id = idDaUrl(p);
  type P = { versao: number; os: { id: string } };
  const lida = (await api<P>(p, 'GET', `/propostas/${id}`)).corpo;
  const enviada = (await api<P>(p, 'POST', `/propostas/${id}/enviar`, { versao: lida.versao })).corpo;
  const os = (await api<P>(p, 'POST', `/propostas/${id}/aprovar`, { versao: enviada.versao })).corpo.os;

  const pl = await entrar(browser, 'planejamento');
  const escopo = (await api<{ escopos: { id: string }[] }>(pl, 'GET', `/os/${os.id}`)).corpo.escopos[0]!;
  await pl.goto(`/escopos/${escopo.id}`);
  await expect(pl.getByRole('link', { name: 'Válvula E2E' })).toBeVisible();
  if (foto('eq-escopo')) await pl.screenshot(foto('eq-escopo')!);
  await pl.goto(`/escopos/${escopo.id}/editar`);
  await expect(pl.getByRole('checkbox', { name: 'Vaso de ar E2E' })).toBeChecked();
  const tecnico = (await api<{ id: string; nome: string }[]>(pl, 'GET', '/profissionais')).corpo.find((x) => x.nome === 'Técnico Demonstração')!;
  const at = (await api<{ id: string }>(pl, 'POST', '/atendimentos', { osId: os.id, escopoIds: [escopo.id], responsavelId: tecnico.id, dataInicio: hoje, dataFim: hoje, encaminhar: true, confirmacoes: ['conflito_agenda'], motivoConfirmacao: 'Teste de equipamento' })).corpo;

  const t = await entrar(browser, 'tecnico', { celular: true });
  await t.goto(`/campo/${at.id}`);
  await parteCampo(t, /Local e o que levar/);
  await expect(t.getByText('Equipamentos a atender')).toBeVisible();
  await parteCampo(t, /Checklist/);
  await t.getByRole('button', { name: 'Todas as partes' }).click();
  await t.getByRole('button', { name: 'Iniciar', exact: true }).click();
  await dialogo(t, 'Iniciar atendimento').getByRole('button', { name: 'Iniciar' }).click();
  await parteCampo(t, /Equipamentos e relato/);
  const vaso = t.getByRole('group', { name: /^Vaso de ar E2E/ }), valvula = t.getByRole('group', { name: /^Válvula E2E/ });
  await vaso.getByRole('button', { name: 'Atendido', exact: true }).click();
  await valvula.getByRole('button', { name: 'Não atendido' }).click();
  await t.getByLabel('Por que não foi atendido?').fill('Em operação');
  await t.getByRole('button', { name: /vou digitar|Digitar equipamento/ }).click();
  await t.getByRole('textbox', { name: /^Equipamento/ }).fill('Bomba E2E');
  expect(await t.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  if (foto('eq-tecnico')) await t.screenshot(foto('eq-tecnico')!);
  await parteCampo(t, /Checklist/);
  await expect(t.getByRole('checkbox').first()).toBeVisible();
  for (const c of await t.getByRole('checkbox').all()) await c.check();
  await parteCampo(t, /Serviço executado/);
  await t.getByLabel('O que foi feito').fill('Inspeção externa do vaso');
  await t.getByRole('button', { name: 'Pôr 0 nos vazios' }).click();
  await parteCampo(t, /Assinaturas/);
  await t.getByRole('button', { name: 'Assinar', exact: true }).first().click();
  await assinar(t);
  await t.getByRole('button', { name: 'Confirmar assinatura' }).click();
  await expect(t.getByText('Assinado', { exact: true })).toHaveCount(1);
  await t.getByRole('button', { name: 'Assinar', exact: true }).click();
  await assinar(t);
  const cliente = dialogo(t, 'Assinatura do cliente');
  await cliente.getByRole('checkbox').check();
  await cliente.getByLabel('Nome de quem assina').fill('Cliente Fictício');
  await cliente.getByRole('button', { name: 'Confirmar assinatura' }).click();
  await expect(t.getByText('Assinado', { exact: true })).toHaveCount(2);
  await t.getByRole('button', { name: 'Concluir', exact: true }).click();
  await dialogo(t, 'Concluir atendimento').getByRole('button', { name: 'Concluir' }).click();
  await expect(t.getByText('Tudo enviado')).toBeVisible({ timeout: 30_000 });
  // O botão fica no fim da tela; quem conclui precisa ver que terminou.
  await expect(t.getByText('Atendimento concluído')).toBeInViewport();
  if (foto('eq-concluido')) { await t.waitForTimeout(800); await t.screenshot(foto('eq-concluido')!); }

  // O escritório vê o que foi respondido e cadastra o que foi digitado.
  await expect.poll(async () => (await api<{ equipamentos: unknown[] }>(p, 'GET', `/atendimentos/${at.id}`)).corpo.equipamentos.length).toBe(3);
  await p.goto(`/atendimentos/${at.id}?aba=registro`);
  await expect(p.getByText('ainda não está no cadastro do cliente')).toBeVisible();
  if (foto('eq-escritorio')) await p.screenshot(foto('eq-escritorio')!);
  await p.getByRole('button', { name: 'Cadastrar no cliente' }).click();
  await dialogo(p, 'Novo equipamento').getByRole('button', { name: 'Salvar equipamento' }).click();
  await aviso(p, 'Equipamento cadastrado');
  await expect(p.getByText('ainda não está no cadastro do cliente')).toHaveCount(0);
  await p.getByRole('link', { name: 'Vaso de ar E2E' }).click();
  await expect(p.getByRole('heading', { level: 1, name: 'Vaso de ar E2E' })).toBeVisible();
  await expect(p.getByText('Inspeção externa do vaso')).toBeVisible();
  if (foto('eq-ficha')) await p.screenshot(foto('eq-ficha')!);
  expect([...p.erros, ...pl.erros, ...t.erros]).toEqual([]);
});
