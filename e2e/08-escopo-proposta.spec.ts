import { expect, test } from '@playwright/test';
import { api, aviso, em, entrar, escolher, fecharTudo, idDaUrl } from './apoio.ts';

test.afterEach(fecharTudo);
const foto = (nome: string) => (process.env.E2E_FOTOS ? { path: `${process.env.E2E_FOTOS}/${nome}.png`, fullPage: true } : null);

test('comercial cadastra o serviço com escopo, cota, ajusta com motivo, e o planejamento recebe pronto', async ({ browser }) => {
  const p = await entrar(browser, 'comercial');
  // Serviço específico a partir de um existente.
  await p.goto('/servicos');
  await p.getByRole('link', { name: 'Calib.PSV' }).first().click();
  await p.getByRole('link', { name: 'Duplicar' }).click();
  await expect(p.getByText('Escopo copiado de Calib.PSV')).toBeVisible();
  await p.getByRole('textbox', { name: /^Nome/ }).fill('Calibração de PSV em bancada');
  await expect(p.getByRole('group', { name: 'Multiplicar pela quantidade cotada' }).getByLabel('Certificados')).toBeChecked();
  if (foto('servico')) await p.screenshot(foto('servico')!);
  await p.getByRole('button', { name: 'Cadastrar serviço' }).click();
  await aviso(p, 'Serviço cadastrado');

  await p.goto('/propostas/nova');
  await escolher(p, 'Cliente', 'Metalúrgica');
  await p.getByLabel('Serviço 1').selectOption({ label: 'Calibração de PSV em bancada' });
  await p.getByLabel('Quantidade', { exact: true }).fill('10');
  await p.getByLabel('Valor unitário').fill('100,00');
  await p.getByLabel('Válida até').fill(em(15));
  await p.getByText('Descrição, local e quantidades previstas').click();
  await expect(p.getByLabel('Certificados')).toHaveValue('10');
  await p.getByText('Escopo para o Planejamento e o técnico').click();
  await expect(p.getByText('10 un de Etiqueta de identificação')).toBeVisible();
  if (foto('proposta-pronta')) await p.screenshot(foto('proposta-pronta')!);

  // Ajuste: tirar EPI pede motivo.
  await p.getByRole('button', { name: 'Ajustar só nesta proposta' }).click();
  await expect(p.getByLabel('Por que saiu?')).toHaveCount(0);
  await p.getByRole('button', { name: 'Tirar Protetor auricular' }).click();
  await expect(p.getByText('Saiu EPI: Protetor auricular')).toBeVisible();
  if (foto('proposta-ajuste')) await p.screenshot(foto('proposta-ajuste')!);
  await p.getByLabel('Por que saiu?').fill('Bancada em sala sem ruído');
  await p.getByRole('button', { name: 'Salvar rascunho' }).click();
  await expect(p.getByRole('heading', { level: 1, name: /^Proposta \d+/ })).toBeVisible();
  await p.getByText('Ver o escopo que será criado').click();
  await expect(p.getByText('Bancada em sala sem ruído')).toBeVisible();
  if (foto('proposta-ver')) await p.screenshot(foto('proposta-ver')!);

  // Reabrir a edição mantém o ajuste.
  await p.getByRole('link', { name: 'Editar' }).click();
  await expect(p.getByLabel('Por que saiu?')).toHaveValue('Bancada em sala sem ruído');
  const id = idDaUrl(p);
  type P = { versao: number; os: { id: string } };
  const lida = (await api<P>(p, 'GET', `/propostas/${id}`)).corpo;
  const enviada = (await api<P>(p, 'POST', `/propostas/${id}/enviar`, { versao: lida.versao })).corpo;
  const os = (await api<P>(p, 'POST', `/propostas/${id}/aprovar`, { versao: enviada.versao })).corpo.os;

  const pl = await entrar(browser, 'planejamento');
  const escopo = (await api<{ escopos: { id: string }[] }>(pl, 'GET', `/os/${os.id}`)).corpo.escopos[0]!;
  await pl.goto(`/escopos/${escopo.id}`);
  await expect(pl.getByText('10 un de Etiqueta de identificação')).toBeVisible();
  await expect(pl.getByText('Protetor auricular')).toHaveCount(0);
  if (foto('planejamento')) await pl.screenshot(foto('planejamento')!);
  // Editar o escopo pronto continua funcionando.
  await pl.goto(`/escopos/${escopo.id}/editar`);
  await expect(pl.getByText('Multiplicar pela quantidade cotada')).toHaveCount(0);
  await pl.getByLabel('Dias planejados').fill('3');
  await pl.getByLabel('Motivo').fill('Agenda do cliente');
  await pl.getByRole('button', { name: 'Salvar escopo' }).click();
  await aviso(pl, 'Escopo salvo');
  expect([...p.erros, ...pl.erros]).toEqual([]);
});

test('no celular a proposta com escopo aberto não passa da largura da tela', async ({ browser }) => {
  const p = await entrar(browser, 'comercial', { celular: true });
  await p.goto('/propostas/nova');
  await p.getByLabel('Serviço 1').selectOption({ label: 'Calib.PI' });
  await p.getByText('Escopo para o Planejamento e o técnico').click();
  await p.getByRole('button', { name: 'Ajustar só nesta proposta' }).click();
  await p.getByRole('button', { name: 'Tirar Protetor auricular' }).click();
  expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  if (foto('celular')) await p.screenshot(foto('celular')!);
});
