import { expect, test } from '@playwright/test';
import { PERFIS, type Permissao, pode } from '@rrvm/shared';
import { api, entrar, fecharTudo } from './apoio.ts';

test.afterEach(fecharTudo);
/** Endereço de cada item do menu e o que ele exige na matriz (docs/02, seção 4). */
const TELAS: [string, string, Permissao][] = [
  ['Propostas', '/propostas', 'precos:ler'], ['Clientes', '/clientes', 'clientes:ler'], ['Serviços', '/servicos', 'catalogo:ler'], ['Ordens de serviço', '/os', 'escopos:ler'], ['Planejamento', '/planejamento', 'escopos:ler'],
  ['Agenda', '/agenda', 'agenda:ler'], ['Equipe e veículos', '/equipe', 'agenda:ler'], ['Suporte ao Cliente', '/suporte', 'documentos:ler'], ['Documentos', '/documentos', 'documentos:ler'], ['A faturar', '/faturamento', 'escopo_valor:ler'],
  ['Notas', '/notas', 'notas:ler'], ['Despesas', '/despesas', 'apontamentos:ler'], ['Custos', '/custos', 'custos:ler'], ['Indicadores', '/indicadores', 'indicadores:ler'], ['Meta de vendas', '/meta-vendas', 'meta_vendas:ler'],
  ['Usuários', '/usuarios', 'administracao:ler'], ['Importar planilhas', '/importacoes', 'administracao:ler'], ['Configuração', '/configuracao', 'administracao:ler'], ['Auditoria', '/auditoria', 'auditoria:ler'],
];
/** Escrever também precisa ser barrado, não só ler. */
const FORMULARIOS: [string, Permissao, RegExp][] = [
  ['/propostas/nova', 'precos:alterar', /Salvar rascunho/], ['/clientes/novo', 'clientes:alterar', /Salvar/], ['/servicos/novo', 'catalogo:alterar', /Salvar/], ['/atendimentos/novo', 'agenda:alterar', /Agendar visita/], ['/notas/nova', 'notas:alterar', /Registrar nota/],
];

for (const perfil of PERFIS) test(`${perfil}: menu, telas permitidas e endereço direto`, async ({ browser }) => {
  test.setTimeout(240_000);
  const p = await entrar(browser, perfil);
  const menu = p.getByRole('navigation', { name: 'Menu' });
  for (const [nome, caminho, exige] of TELAS) await test.step(caminho, async () => {
    const tem = pode([perfil], exige);
    await expect(menu.getByRole('link', { name: nome, exact: true }), nome).toHaveCount(tem ? 1 : 0);
    await p.goto(caminho);
    const bloqueio = p.getByText('Seu perfil não abre esta tela');
    if (tem) {
      await expect(p.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(p.getByRole('status', { name: 'Carregando' })).toHaveCount(0);
      expect(await p.getByRole('alert').allInnerTexts(), caminho).toEqual([]);
    } else await expect(bloqueio.first(), caminho).toBeVisible();
  });
  for (const [caminho, exige, botao] of FORMULARIOS) await test.step(caminho, async () => {
    await p.goto(caminho);
    if (pode([perfil], exige)) { await expect(p.getByRole('heading', { level: 1 })).toBeVisible(); return; }
    await expect(p.getByText('Seu perfil não abre esta tela').first(), caminho).toBeVisible();
    await expect(p.getByRole('button', { name: botao })).toHaveCount(0);
  });
  expect(p.erros).toEqual([]);
});

test('técnico: endereço de atendimento de outra pessoa não abre, nem a proposta', async ({ browser }) => {
  const a = await entrar(browser, 'admin');
  const { corpo } = await api<{ itens: { id: string; responsavel: { nome: string }; auxiliares: { nome: string }[] }[] }>(a, 'GET', '/atendimentos?porPagina=100&estado=encaminhado,concluido');
  const alheio = corpo.itens.find((x) => ![x.responsavel, ...x.auxiliares].some((y) => y.nome === 'Técnico Demonstração'))!;
  const t = await entrar(browser, 'tecnico');
  await t.goto(`/campo/${alheio.id}`);
  await expect(t.getByText('Não encontramos este registro')).toBeVisible();
  await t.goto(`/atendimentos/${alheio.id}`);
  await expect(t.getByRole('alert')).toBeVisible();
  for (const r of ['/propostas', `/campo/atendimentos/${alheio.id}`, `/atendimentos/${alheio.id}/pdf`, '/faturamento.csv', '/auditoria']) expect([403, 404], r).toContain((await api(t, 'GET', r)).status);
});
