import { expect, test } from '@playwright/test';
import { mesDe, somarMeses } from '@rrvm/shared';
import { api, aviso, dialogo, entrar, fecharTudo, FOTO, hoje, osPronta, parteCampo, preencherLogin, SENHA, visita } from './apoio.ts';

test.afterEach(fecharTudo);

test('campo: pausa e retomada, ocorrência, horas, km e despesa com comprovante, tudo sem internet', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const { os } = await osPronta(a);
  const v = await visita(a, os);
  const p = await entrar(browser, 'tecnico', { celular: true });
  await p.goto(`/campo/${v.id}`);
  await expect(p.getByRole('button', { name: 'Iniciar' })).toBeVisible();
  await p.context().setOffline(true);
  await p.getByRole('button', { name: 'Iniciar' }).click();
  const i = dialogo(p, 'Iniciar atendimento');
  await i.getByRole('button', { name: 'Corrigir horário' }).click();
  const local = (min: number) => new Date(Date.now() - min * 60_000 - 3 * 3_600_000).toISOString().slice(0, 16);
  await i.getByLabel('Início').fill(local(-60));
  await i.getByRole('button', { name: 'Iniciar', exact: true }).click();
  await expect(i.getByRole('alert')).toContainText('futuro');
  await i.getByLabel('Início').fill(local(90));
  await i.getByRole('button', { name: 'Iniciar', exact: true }).click();
  await expect(i.getByRole('alert')).toContainText('Explique');
  await i.getByLabel('Por que corrigir o horário?').fill('Sem sinal na chegada');
  await i.getByRole('button', { name: 'Iniciar', exact: true }).click();
  await p.getByRole('button', { name: 'Pausar' }).click();
  await p.getByRole('dialog').getByLabel('Motivo da pausa').fill('Aguardando peça');
  await p.getByRole('dialog').getByRole('button', { name: 'Pausar' }).click();
  await p.getByRole('button', { name: 'Retomar atendimento' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Retomar' }).click();

  await parteCampo(p, /Avarias e ocorrências/);
  await p.getByRole('button', { name: 'Avisar uma ocorrência' }).click();
  await p.getByRole('dialog').getByLabel('O que aconteceu?').selectOption({ index: 1 });
  await p.getByRole('dialog').getByLabel('Detalhes').fill('Portaria demorou a liberar');
  await p.getByRole('dialog').getByRole('button', { name: 'Enviar aviso' }).click();
  await parteCampo(p, /Horas, km e despesas/);
  await p.getByRole('button', { name: 'Lançar horas' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Lançar', exact: true }).click();
  await p.getByRole('button', { name: 'Lançar km' }).click();
  const km = dialogo(p, 'Lançar km');
  await km.getByLabel('Km inicial').fill('100');
  await km.getByLabel('Km final').fill('90');
  await km.getByRole('button', { name: 'Lançar', exact: true }).click();
  await expect(km.getByRole('alert')).toContainText('menor que o inicial');
  await km.getByLabel('Km final').fill('125,5');
  await km.getByRole('button', { name: 'Lançar', exact: true }).click();
  await p.getByRole('button', { name: 'Lançar despesa' }).click();
  const d = dialogo(p, 'Lançar despesa');
  await d.getByLabel('Tipo').selectOption({ index: 1 });
  await d.getByLabel('Valor').fill('37,90');
  await d.getByLabel('Quem pagou').selectOption({ label: 'Pago pelo colaborador' });
  await d.getByRole('button', { name: 'Lançar', exact: true }).click();
  await expect(d.getByRole('alert')).toContainText('comprovante');
  await d.getByLabel('Foto do comprovante').setInputFiles(FOTO);
  await d.getByRole('button', { name: 'Lançar', exact: true }).click();
  await expect(p.getByText('25,5 km')).toBeVisible();
  await expect(p.getByText(/37,90/)).toBeVisible();
  await p.waitForTimeout(500);
  await p.context().setOffline(false);
  await expect(p.getByText('Tudo enviado')).toBeVisible({ timeout: 60_000 });
  const { corpo } = await api<{ pausas: unknown[]; ocorrencias: unknown[]; fotos: { finalidade: string }[]; apontamentos: { horas: unknown[]; deslocamentos: unknown[]; despesas: { valorDespesaCentavos: number; comprovanteId: string | null }[] }[] }>(a, 'GET', `/campo/atendimentos/${v.id}`);
  expect([corpo.pausas.length, corpo.ocorrencias.length, corpo.apontamentos[0]!.horas.length, corpo.apontamentos[0]!.deslocamentos.length]).toEqual([1, 1, 1, 1]);
  expect(corpo.apontamentos[0]!.despesas).toMatchObject([{ valorDespesaCentavos: 3790, comprovanteId: expect.any(String) }]);

  // A Controladoria recusa a despesa e o técnico vê o motivo.
  const c = await entrar(browser, 'controladoria');
  await c.goto('/despesas?situacao=pendente');
  const linha = c.getByRole('row').filter({ hasText: '37,90' });
  await linha.getByRole('button', { name: /Recusar/ }).click();
  await c.getByRole('dialog').getByLabel('Motivo').fill('Fora da política');
  await c.getByRole('dialog').getByRole('button', { name: 'Recusar' }).click();
  await aviso(c, 'Despesa recusada');
  await p.goto(`/campo/${v.id}?s=horas`);
  await expect(p.getByText(/Fora da política/)).toBeVisible();
  expect([p.erros, c.erros]).toEqual([[], []]);
});

test('campo: não foi possível fazer a visita; ela sai da lista e o Planejamento vê o motivo', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const { os } = await osPronta(a);
  const v = await visita(a, os);
  const p = await entrar(browser, 'tecnico', { celular: true });
  await p.goto(`/campo/${v.id}`);
  await p.getByRole('button', { name: 'Não foi possível' }).click();
  await p.getByRole('dialog').getByLabel('O que aconteceu?').fill('Fábrica fechada');
  await p.getByRole('dialog').getByRole('button', { name: 'Registrar' }).click();
  await expect(p.getByText('Tudo enviado')).toBeVisible();
  await a.goto(`/atendimentos/${v.id}`);
  await expect(a.getByText('Fábrica fechada')).toBeVisible();
  expect((await api<{ status: string }>(a, 'GET', `/escopos/${os.escopos[0]!.id}`)).corpo.status).toBe('agendar');
});

test('Qualidade: lança indicador manual, corrige com motivo e muda faixas sem mexer no passado', async ({ browser }) => {
  const p = await entrar(browser, 'qualidade');
  await p.goto('/indicadores/nao_conformidades');
  await p.getByRole('button', { name: 'Lançar valor' }).click();
  await p.getByRole('dialog').getByLabel('Valor').fill('2');
  await p.getByRole('dialog').getByRole('button', { name: 'Lançar valor' }).click();
  await expect(p.getByText('Faixa B, Aceitável').first()).toBeAttached();
  await p.getByRole('button', { name: 'Corrigir valor' }).click();
  await p.getByRole('dialog').getByLabel('Valor').fill('4');
  await p.getByRole('dialog').getByRole('button', { name: 'Lançar valor' }).click();
  await expect(p.getByRole('dialog')).toBeVisible(); // sem motivo não grava
  await p.getByRole('dialog').getByLabel('Por que está corrigindo?').fill('Duas chegaram depois');
  await p.getByRole('dialog').getByRole('button', { name: 'Lançar valor' }).click();
  await expect(p.getByRole('dialog')).toHaveCount(0);
  await expect(p.getByText(/Duas chegaram depois/)).toBeVisible();
  const passado = async () => (await api<{ pontos: { periodo: string; faixa: string | null }[] }>(p, 'GET', '/indicadores/nao_conformidades/historico?quantidade=6')).corpo.pontos.filter((x) => x.periodo < mesDe(hoje));
  const antes = await passado();
  await p.getByRole('button', { name: 'Alterar faixas' }).click();
  const d = dialogo(p, 'Alterar faixas');
  await d.getByLabel('Aceitável: limite').fill('9');
  await d.getByLabel('Motivo').fill('Meta nova');
  await d.getByRole('button', { name: 'Salvar faixas' }).click();
  await expect(d).toBeVisible(); // B passou de C: faixas com lacuna são recusadas
  await d.getByLabel('Abaixo da meta: limite').fill('12');
  await d.getByRole('button', { name: 'Salvar faixas' }).click();
  await aviso(p, 'Faixas salvas');
  await expect(p.getByText('Faixa B, Aceitável').first()).toBeAttached(); // 4 agora é B
  expect(await passado()).toEqual(antes);
  expect(p.erros).toEqual([]);
});

test('Administração: cria usuário com senha provisória, inativa e a sessão cai na hora', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  await a.goto('/usuarios');
  await a.getByRole('button', { name: 'Novo usuário' }).click();
  const d = dialogo(a, 'Novo usuário');
  await d.getByLabel('Nome').fill('Pessoa de Teste');
  await d.getByLabel('E-mail').fill('pessoa@demo.rrvm');
  await d.getByRole('checkbox', { name: /^Comercial/ }).check();
  await d.getByRole('checkbox', { name: /^Qualidade/ }).check();
  await d.getByLabel('Senha provisória').fill(SENHA);
  await d.getByRole('button', { name: 'Criar usuário' }).click();
  await aviso(a, 'Usuário criado');
  const c = await browser.newContext();
  const p = await c.newPage();
  await p.goto('/');
  await preencherLogin(p, 'pessoa@demo.rrvm');
  await expect(p.getByRole('heading', { name: 'Crie a sua senha' })).toBeVisible();
  await p.getByLabel('Senha provisória').fill(SENHA);
  await p.getByLabel('Senha nova', { exact: true }).fill('outra-frase-longa');
  await p.getByLabel('Repita a senha nova').fill('outra-frase-longa');
  await p.getByRole('button', { name: 'Salvar senha' }).click();
  const menu = p.getByRole('navigation', { name: 'Menu' });
  await expect(menu.getByRole('link', { name: 'Propostas' })).toBeVisible(); // soma dos dois perfis
  await expect(menu.getByRole('link', { name: 'Auditoria' })).toBeVisible();
  await a.reload(); // a troca de senha mudou o registro
  await a.getByLabel('Buscar', { exact: true }).fill('Pessoa de Teste');
  await a.getByRole('row').filter({ hasText: 'pessoa@demo.rrvm' }).getByRole('button', { name: 'Editar' }).click();
  await a.getByRole('dialog').getByRole('checkbox', { name: /Pode entrar no sistema/ }).uncheck();
  await a.getByRole('dialog').getByRole('button', { name: 'Salvar usuário' }).click();
  await aviso(a, 'Usuário salvo');
  await menu.getByRole('link', { name: 'Propostas' }).click();
  await expect(p.getByRole('dialog', { name: 'Sua sessão terminou' })).toBeVisible();
  await preencherLogin(p, 'pessoa@demo.rrvm', 'outra-frase-longa');
  await expect(p.getByRole('dialog').getByRole('alert')).toBeVisible();
  await c.close();
});

test('cadastros: nome parecido avisa, meta de vendas, busca geral e revisão da proposta', async ({ browser }) => {
  const p = await entrar(browser, 'comercial');
  await p.goto('/clientes/novo');
  await p.getByRole('button', { name: 'Cadastrar cliente' }).click();
  await expect(p.locator('[aria-invalid=true]').first()).toBeFocused();
  await p.getByLabel('Razão social').fill('PAPEL E CELULOSE AMOSTRA LTDA (FICTICIA)');
  await p.getByRole('button', { name: /Tirar item 1/ }).first().click().catch(() => undefined);
  await p.getByRole('button', { name: 'Cadastrar cliente' }).click();
  await expect(p.getByRole('dialog')).toContainText(/Papel e Celulose/);
  await p.getByRole('dialog').getByRole('button').last().click();
  await expect(p.getByRole('heading', { level: 1 })).toContainText('PAPEL E CELULOSE');
  await p.getByLabel('Buscar no sistema').fill('1001');
  await p.getByRole('option').filter({ hasText: '1001' }).first().click();
  await expect(p).not.toHaveURL(/clientes/);
  const { corpo } = await api<{ itens: { id: string }[] }>(p, 'GET', '/propostas?estado=enviada&vencida=true');
  await p.goto(`/propostas/${corpo.itens[0]!.id}`);
  await p.getByRole('button', { name: 'Nova revisão' }).click();
  await p.getByRole('dialog').getByRole('button', { name: 'Criar revisão' }).click();
  await expect(p.getByRole('heading', { name: /^Editar proposta/ })).toBeVisible();
  await p.getByRole('link', { name: 'Voltar à proposta' }).click();
  await p.getByRole('link', { name: 'Revisão 1' }).click();
  await expect(p.getByText('Só para consulta.')).toBeVisible();
  const d = await entrar(browser, 'diretoria');
  await d.goto(`/meta-vendas?ano=${somarMeses(mesDe(hoje), 1).slice(0, 4)}`);
  await d.getByRole('button', { name: /^Definir meta/ }).first().click();
  await d.getByLabel('Meta do mês').fill('250.000,00');
  await d.getByRole('button', { name: 'Salvar meta' }).click();
  await aviso(d, 'Meta salva');
  await expect(d.getByText(/R\$\s250\.000,00/)).toBeVisible();
  expect([p.erros, d.erros]).toEqual([[], []]);
});
