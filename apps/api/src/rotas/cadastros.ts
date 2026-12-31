import { type Aviso, type Cliente, type ClienteLista, type Equipamento, formatarCpfCnpj, hojeSP, limparDocumento, normalizarTexto, type PedidoConfirmacao, type Profissional, type Servico, somarDias, type Veiculo } from '@rrvm/shared';
import { historicoEquipamento } from '../nucleo/equipamentos.ts';
import { and, asc, desc, eq, ne, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { ErroApi, naoEncontrado } from '../http/erros.ts';
import type { Contexto, Manipuladores } from '../http/registrar.ts';
import { agrupar, auditar, contem, type Corte, duplicado, emIds, escaparLike, exigirConfirmacoes, exigirVersao, iso, mudancas, ordem, paginar, type Quem, regra, responderCsv, semPermissao, simNao, tem, totalLinhas, transacao, TUDO } from '../nucleo/comum.ts';

/* ---------- Clientes ---------- */
type FiltroClientes = Contexto<'clientes.csv'>['query'];
/** Nome, fantasia ou CPF/CNPJ com ou sem máscara. */
export const buscaCliente = (q: string): SQL => {
  const doc = limparDocumento(q);
  return or(contem(t.clientes.busca, q), /\d{3}/.test(doc) ? sql`${t.clientes.cpfCnpj} like ${`${escaparLike(doc)}%`}` : undefined)!;
};
const listarClientes = (db: Db, f: FiltroClientes, corte: Corte) => paginar(corte, (limite, desloc) =>
  db.select({ c: t.clientes, total: totalLinhas }).from(t.clientes).where(and(f.ativo === undefined ? undefined : eq(t.clientes.ativo, f.ativo), f.q ? buscaCliente(f.q) : undefined))
    .orderBy(ordem(f.ordenar === 'criadoEm' ? t.clientes.criadoEm : t.clientes.razaoBusca, f.direcao), t.clientes.id).limit(limite).offset(desloc),
async (linhas): Promise<ClienteLista[]> => {
  const ids = linhas.map((l) => l.c.id);
  const enderecos = agrupar(await db.select().from(t.clienteEnderecos).where(and(emIds(t.clienteEnderecos.clienteId, ids), t.clienteEnderecos.ativo)).orderBy(desc(t.clienteEnderecos.principal), asc(t.clienteEnderecos.criadoEm)), (x) => x.clienteId);
  const contatos = agrupar(await db.select().from(t.clienteContatos).where(and(emIds(t.clienteContatos.clienteId, ids), t.clienteContatos.ativo)).orderBy(desc(t.clienteContatos.principal), asc(t.clienteContatos.criadoEm)), (x) => x.clienteId);
  return linhas.map(({ c }) => {
    const e = enderecos.get(c.id)?.[0];
    const p = contatos.get(c.id)?.[0];
    return { id: c.id, razaoSocial: c.razaoSocial, nomeFantasia: c.nomeFantasia, cpfCnpj: c.cpfCnpj, cidade: e?.cidade ?? null, uf: e?.uf ?? null, contatoPrincipal: p?.nome ?? null, telefone: p?.telefone ?? null, ativo: c.ativo };
  });
});
export const saidaEndereco = ({ clienteId: _c, ativo: _a, criadoEm: _e, ...e }: typeof t.clienteEnderecos.$inferSelect) => e;
export const saidaContato = ({ clienteId: _c, ativo: _a, criadoEm: _e, ...e }: typeof t.clienteContatos.$inferSelect) => e;
async function lerCliente(tx: Db, id: string): Promise<Cliente> {
  const [l] = await tx.select({ c: t.clientes, emUso: sql<boolean>`exists (select 1 from propostas x where x.cliente_id = ${id}) or exists (select 1 from ordens_servico x where x.cliente_id = ${id}) or exists (select 1 from notas x where x.cliente_id = ${id})` })
    .from(t.clientes).where(eq(t.clientes.id, id));
  if (!l) throw naoEncontrado();
  const enderecos = await tx.select().from(t.clienteEnderecos).where(and(eq(t.clienteEnderecos.clienteId, id), t.clienteEnderecos.ativo)).orderBy(desc(t.clienteEnderecos.principal), asc(t.clienteEnderecos.criadoEm), t.clienteEnderecos.id);
  const contatos = await tx.select().from(t.clienteContatos).where(and(eq(t.clienteContatos.clienteId, id), t.clienteContatos.ativo)).orderBy(desc(t.clienteContatos.principal), asc(t.clienteContatos.criadoEm), t.clienteContatos.id);
  const { c } = l;
  return { id: c.id, razaoSocial: c.razaoSocial, nomeFantasia: c.nomeFantasia, cpfCnpj: c.cpfCnpj, observacao: c.observacao, enderecos: enderecos.map(saidaEndereco), contatos: contatos.map(saidaContato), ativo: c.ativo, excluivel: !l.emUso, criadoEm: iso(c.criadoEm), versao: c.versao };
}
type CorpoCliente = Contexto<'clientes.criar'>['corpo'];
/** A lista enviada substitui a atual: com id atualiza, sem id cria, ausente é inativado. Um só principal. */
async function gravarListas(tx: Db, clienteId: string, corpo: CorpoCliente): Promise<void> {
  const gravar = async <T extends { id: string | null; principal: boolean }>(caminho: 'enderecos' | 'contatos', itens: T[]) => {
    const tabela = (caminho === 'enderecos' ? t.clienteEnderecos : t.clienteContatos) as typeof t.clienteContatos;
    const existentes = new Set((await tx.select({ id: tabela.id }).from(tabela).where(eq(tabela.clienteId, clienteId))).map((x) => x.id));
    const principal = Math.max(0, itens.findIndex((i) => i.principal));
    await tx.update(tabela).set({ ativo: false, principal: false }).where(eq(tabela.clienteId, clienteId));
    for (const [i, { id, ...dados }] of itens.entries()) {
      const valores = { ...dados, principal: i === principal, ativo: true } as unknown as typeof t.clienteContatos.$inferInsert;
      if (id && !existentes.has(id)) throw regra('Este item não é do cliente.', `${caminho}.${i}.id`);
      if (id) await tx.update(tabela).set(valores).where(eq(tabela.id, id));
      else await tx.insert(tabela).values({ ...valores, clienteId });
    }
  };
  await gravar('enderecos', corpo.enderecos);
  await gravar('contatos', corpo.contatos);
}
async function conferirCliente(tx: Db, corpo: CorpoCliente, atual?: { id: string; razaoBusca: string }) {
  const outro = atual ? ne(t.clientes.id, atual.id) : undefined;
  if (corpo.cpfCnpj) {
    const [igual] = await tx.select({ nome: t.clientes.razaoSocial }).from(t.clientes).where(and(eq(t.clientes.cpfCnpj, corpo.cpfCnpj), outro));
    if (igual) throw duplicado(`CPF/CNPJ já cadastrado em ${igual.nome}.`, 'cpfCnpj');
  }
  const nome = normalizarTexto(corpo.razaoSocial);
  const pedidos: PedidoConfirmacao[] = [];
  if (nome !== atual?.razaoBusca) {
    const iguais = await tx.select({ id: t.clientes.id, nome: t.clientes.razaoSocial, doc: t.clientes.cpfCnpj }).from(t.clientes).where(and(eq(t.clientes.razaoBusca, nome), outro)).limit(10);
    if (iguais.length) pedidos.push({ codigo: 'cliente_nome_parecido', mensagem: 'Já existe cliente com este nome.', exigeMotivo: false, itens: iguais.map((i) => ({ id: i.id, texto: i.doc ? `${i.nome} (${formatarCpfCnpj(i.doc)})` : i.nome })) });
  }
  return exigirConfirmacoes(corpo, pedidos);
}
const colunasCliente = (c: CorpoCliente) => ({ razaoSocial: c.razaoSocial, nomeFantasia: c.nomeFantasia, cpfCnpj: c.cpfCnpj, observacao: c.observacao });

/* ---------- Equipamentos ---------- */
const AVISO_NR13_DIAS = 60;
export function saidaEquipamento(e: typeof t.equipamentos.$inferSelect): Equipamento {
  const hoje = hojeSP();
  const avisos: Aviso[] = [];
  for (const [d, nome] of [[e.nr13ProximaExterna, 'externa'], [e.nr13ProximaInterna, 'interna']] as const) {
    if (d && d < hoje) avisos.push({ codigo: 'inspecao_nr13_vencida', mensagem: `Inspeção ${nome} vencida, conforme a data informada pelo PLH.` });
    else if (d && d <= somarDias(hoje, AVISO_NR13_DIAS)) avisos.push({ codigo: 'inspecao_nr13_proxima', mensagem: `Inspeção ${nome} nos próximos ${AVISO_NR13_DIAS} dias.` });
  }
  return {
    id: e.id, clienteId: e.clienteId, nome: e.nome, serie: e.serie, marca: e.marca, modelo: e.modelo, patrimonio: e.patrimonio, acessorios: e.acessorios, ativo: e.ativo, avisos, versao: e.versao,
    nr13: e.nr13Tipo ? { tipo: e.nr13Tipo, categoria: e.nr13Categoria, pmta: e.nr13Pmta, ano: e.nr13Ano, fluidoClasse: e.nr13FluidoClasse, proximaInspecaoExterna: e.nr13ProximaExterna, proximaInspecaoInterna: e.nr13ProximaInterna } : null,
  };
}
const colunasEquipamento = ({ nr13: n, ...e }: Omit<Contexto<'equipamentos.criar'>['corpo'], 'origemRegistroId'>) => ({
  nome: e.nome, serie: e.serie, marca: e.marca, modelo: e.modelo, patrimonio: e.patrimonio, acessorios: e.acessorios, nr13Tipo: n?.tipo ?? null, nr13Categoria: n?.categoria ?? null, nr13Pmta: n?.pmta ?? null, nr13Ano: n?.ano ?? null,
  nr13FluidoClasse: n?.fluidoClasse ?? null, nr13ProximaExterna: n?.proximaInspecaoExterna ?? null, nr13ProximaInterna: n?.proximaInspecaoInterna ?? null,
});

/* ---------- Catálogo, equipe e veículos ---------- */
const saidaServico = (q: Quem, s: typeof t.servicos.$inferSelect): Servico => ({
  id: s.id, nome: s.nome, grupo: s.grupo, natureza: s.natureza, exigeCampo: s.exigeCampo, exigeArt: s.exigeArt, ...(tem(q, 'precos:ler') && { precoPadraoCentavos: s.precoPadraoCentavos }), modelo: s.modelo, ativo: s.ativo, versao: s.versao,
});
async function nomeServicoLivre(tx: Db, nome: string, id?: string) {
  if ((await tx.select({ id: t.servicos.id }).from(t.servicos).where(and(eq(t.servicos.nomeBusca, normalizarTexto(nome)), id ? ne(t.servicos.id, id) : undefined))).length) throw duplicado('Já existe um serviço com este nome.', 'nome');
}
const temAcesso = sql<boolean>`exists (select 1 from usuarios u where u.profissional_id = "profissionais"."id" and u.ativo)`;
const saidaProfissional = (p: typeof t.profissionais.$inferSelect, acesso: boolean): Profissional => ({ id: p.id, nome: p.nome, funcao: p.funcao, registro: p.registro, temAcesso: acesso, ativo: p.ativo, versao: p.versao });
const lerProfissional = async (tx: Db, id: string) => {
  const [l] = await tx.select({ p: t.profissionais, temAcesso }).from(t.profissionais).where(eq(t.profissionais.id, id));
  if (!l) throw naoEncontrado();
  return saidaProfissional(l.p, l.temAcesso);
};
async function nomeProfissionalLivre(tx: Db, nome: string, id?: string) {
  if ((await tx.select({ id: t.profissionais.id }).from(t.profissionais).where(and(eq(t.profissionais.nomeBusca, normalizarTexto(nome)), id ? ne(t.profissionais.id, id) : undefined))).length) throw duplicado('Já existe um profissional com este nome.', 'nome');
}
const saidaVeiculo = (v: typeof t.veiculos.$inferSelect): Veiculo => ({ id: v.id, descricao: v.descricao, placa: v.placa, ativo: v.ativo, versao: v.versao });
const placaLimpa = (p: string | null) => p?.replace(/[\s-]/g, '').toUpperCase() || null;
async function placaLivre(tx: Db, placa: string | null, id?: string) {
  if (placa && (await tx.select({ id: t.veiculos.id }).from(t.veiculos).where(and(eq(t.veiculos.placa, placa), id ? ne(t.veiculos.id, id) : undefined))).length) throw duplicado('Já existe um veículo com esta placa.', 'placa');
}
const filtroAtivo = (coluna: SQL | typeof t.servicos.ativo | typeof t.equipamentos.ativo | typeof t.profissionais.ativo | typeof t.veiculos.ativo, ativo?: boolean) => (ativo === undefined ? undefined : sql`${coluna} = ${ativo}`);

export const cadastros = {
  'clientes.listar': ({ db, query }) => listarClientes(db, query, query),
  'clientes.csv': async (c) => responderCsv(c, 'cliente', 'clientes', (await listarClientes(c.db, c.query, TUDO)).itens, [
    ['Razão social', (i) => i.razaoSocial], ['Nome fantasia', (i) => i.nomeFantasia], ['CPF/CNPJ', (i) => formatarCpfCnpj(i.cpfCnpj)], ['Cidade', (i) => i.cidade], ['UF', (i) => i.uf], ['Contato', (i) => i.contatoPrincipal], ['Telefone', (i) => i.telefone], ['Ativo', (i) => simNao(i.ativo)],
  ]),
  'clientes.obter': ({ db, params }) => lerCliente(db, params.id),
  'clientes.criar': (c) => transacao(c.db, async (tx) => {
    const conf = await conferirCliente(tx, c.corpo);
    const [n] = await tx.insert(t.clientes).values(colunasCliente(c.corpo)).returning({ id: t.clientes.id });
    await gravarListas(tx, n!.id, c.corpo);
    const novo = await lerCliente(tx, n!.id);
    await auditar(tx, c, { acao: 'criar', entidade: 'cliente', entidadeId: novo.id, resumo: `Criou o cliente ${novo.razaoSocial}`, motivo: conf.motivo, depois: { ...novo, confirmacoes: conf.confirmacoes } });
    return novo;
  }),
  'clientes.atualizar': (c) => transacao(c.db, async (tx) => {
    const [l] = await tx.select().from(t.clientes).where(eq(t.clientes.id, c.params.id)).for('update');
    const antes = await lerCliente(tx, c.params.id);
    await exigirVersao(l!.versao, c.corpo.versao, async () => antes);
    const conf = await conferirCliente(tx, c.corpo, l);
    await tx.update(t.clientes).set({ ...colunasCliente(c.corpo), ativo: c.corpo.ativo, versao: l!.versao + 1 }).where(eq(t.clientes.id, l!.id));
    await gravarListas(tx, l!.id, c.corpo);
    const depois = await lerCliente(tx, l!.id);
    const m = mudancas({ ...antes }, { ...depois });
    if (m) await auditar(tx, c, { acao: 'alterar', entidade: 'cliente', entidadeId: l!.id, resumo: `Alterou o cliente ${depois.razaoSocial}`, motivo: conf.motivo, ...m });
    return depois;
  }),
  'clientes.excluir': (c) => transacao(c.db, async (tx) => {
    await tx.select({ id: t.clientes.id }).from(t.clientes).where(eq(t.clientes.id, c.params.id)).for('update');
    const cliente = await lerCliente(tx, c.params.id);
    if (!cliente.excluivel) throw new ErroApi('em_uso', 'Este cliente tem proposta, OS ou nota. Inative-o em vez de excluir.');
    await tx.delete(t.clientes).where(eq(t.clientes.id, cliente.id));
    await auditar(tx, c, { acao: 'excluir', entidade: 'cliente', entidadeId: cliente.id, resumo: `Excluiu o cliente ${cliente.razaoSocial}`, antes: { ...cliente } });
    return { ok: true };
  }),
  'equipamentos.listar': async ({ db, params, query }) => {
    if (!(await db.select({ id: t.clientes.id }).from(t.clientes).where(eq(t.clientes.id, params.id))).length) throw naoEncontrado();
    return (await db.select().from(t.equipamentos).where(and(eq(t.equipamentos.clienteId, params.id), filtroAtivo(t.equipamentos.ativo, query.ativo), query.q ? contem(t.equipamentos.busca, query.q) : undefined)).orderBy(t.equipamentos.busca, t.equipamentos.id)).map(saidaEquipamento);
  },
  'equipamentos.criar': (c) => transacao(c.db, async (tx) => {
    if (!(await tx.select({ id: t.clientes.id }).from(t.clientes).where(eq(t.clientes.id, c.params.id))).length) throw naoEncontrado();
    const [e] = await tx.insert(t.equipamentos).values({ clienteId: c.params.id, ...colunasEquipamento(c.corpo), origemRegistroId: c.corpo.origemRegistroId }).returning();
    const novo = saidaEquipamento(e!);
    await auditar(tx, c, { acao: 'criar', entidade: 'equipamento', entidadeId: novo.id, resumo: `Criou o equipamento ${novo.nome}`, depois: { ...novo, avisos: undefined } });
    return novo;
  }),
  'equipamentos.historico': (c) => historicoEquipamento(c.db, c, c.params.id),
  'equipamentos.atualizar': (c) => transacao(c.db, async (tx) => {
    const [e] = await tx.select().from(t.equipamentos).where(eq(t.equipamentos.id, c.params.id)).for('update');
    if (!e) throw naoEncontrado();
    await exigirVersao(e.versao, c.corpo.versao, async () => saidaEquipamento(e));
    const [n] = await tx.update(t.equipamentos).set({ ...colunasEquipamento(c.corpo), ativo: c.corpo.ativo, versao: e.versao + 1 }).where(eq(t.equipamentos.id, e.id)).returning();
    const m = mudancas(e, n!);
    if (m) await auditar(tx, c, { acao: 'alterar', entidade: 'equipamento', entidadeId: e.id, resumo: `Alterou o equipamento ${n!.nome}`, ...m });
    return saidaEquipamento(n!);
  }),

  'servicos.listar': async (c) => (await c.db.select().from(t.servicos).where(and(filtroAtivo(t.servicos.ativo, c.query.ativo), c.query.grupo ? eq(t.servicos.grupo, c.query.grupo) : undefined, c.query.q ? contem(t.servicos.nomeBusca, c.query.q) : undefined)).orderBy(t.servicos.nomeBusca)).map((s) => saidaServico(c, s)),
  'servicos.obter': async (c) => {
    const [s] = await c.db.select().from(t.servicos).where(eq(t.servicos.id, c.params.id));
    if (!s) throw naoEncontrado();
    return saidaServico(c, s);
  },
  'servicos.criar': (c) => transacao(c.db, async (tx) => {
    if (c.corpo.precoPadraoCentavos !== undefined && !tem(c, 'precos:alterar')) throw semPermissao('Seu perfil não define preço.');
    await nomeServicoLivre(tx, c.corpo.nome);
    const [s] = await tx.insert(t.servicos).values(c.corpo).returning();
    await auditar(tx, c, { acao: 'criar', entidade: 'servico', entidadeId: s!.id, resumo: `Criou o serviço ${s!.nome}`, depois: c.corpo });
    return saidaServico(c, s!);
  }),
  'servicos.atualizar': (c) => transacao(c.db, async (tx) => {
    const { versao, ...d } = c.corpo;
    if (d.precoPadraoCentavos !== undefined && !tem(c, 'precos:alterar')) throw semPermissao('Seu perfil não define preço.');
    const [s] = await tx.select().from(t.servicos).where(eq(t.servicos.id, c.params.id)).for('update');
    if (!s) throw naoEncontrado();
    await exigirVersao(s.versao, versao, async () => saidaServico(c, s));
    await nomeServicoLivre(tx, d.nome, s.id);
    const [n] = await tx.update(t.servicos).set({ ...d, versao: versao + 1 }).where(eq(t.servicos.id, s.id)).returning();
    const m = mudancas(s, n!);
    if (m) await auditar(tx, c, { acao: 'alterar', entidade: 'servico', entidadeId: s.id, resumo: `Alterou o serviço ${n!.nome}`, ...m });
    return saidaServico(c, n!);
  }),

  'profissionais.listar': async ({ db, query }) => (await db.select({ p: t.profissionais, temAcesso }).from(t.profissionais).where(and(filtroAtivo(t.profissionais.ativo, query.ativo), query.q ? contem(t.profissionais.nomeBusca, query.q) : undefined)).orderBy(t.profissionais.nomeBusca)).map((l) => saidaProfissional(l.p, l.temAcesso)),
  'profissionais.criar': (c) => transacao(c.db, async (tx) => {
    await nomeProfissionalLivre(tx, c.corpo.nome);
    const [p] = await tx.insert(t.profissionais).values(c.corpo).returning();
    await auditar(tx, c, { acao: 'criar', entidade: 'profissional', entidadeId: p!.id, resumo: `Criou o profissional ${p!.nome}`, depois: c.corpo });
    return saidaProfissional(p!, false);
  }),
  'profissionais.atualizar': (c) => transacao(c.db, async (tx) => {
    const { versao, ...d } = c.corpo;
    const [p] = await tx.select().from(t.profissionais).where(eq(t.profissionais.id, c.params.id)).for('update');
    if (!p) throw naoEncontrado();
    await exigirVersao(p.versao, versao, () => lerProfissional(tx, p.id));
    await nomeProfissionalLivre(tx, d.nome, p.id);
    await tx.update(t.profissionais).set({ ...d, versao: versao + 1 }).where(eq(t.profissionais.id, p.id));
    const m = mudancas(p, d);
    if (m) await auditar(tx, c, { acao: 'alterar', entidade: 'profissional', entidadeId: p.id, resumo: `Alterou o profissional ${d.nome}`, ...m });
    return lerProfissional(tx, p.id);
  }),
  'veiculos.listar': async ({ db, query }) => (await db.select().from(t.veiculos).where(and(filtroAtivo(t.veiculos.ativo, query.ativo), query.q ? contem(sql`sem_acento(${t.veiculos.descricao} || ' ' || coalesce(${t.veiculos.placa}, ''))`, query.q) : undefined)).orderBy(sql`sem_acento(${t.veiculos.descricao})`, t.veiculos.id)).map(saidaVeiculo),
  'veiculos.criar': (c) => transacao(c.db, async (tx) => {
    const placa = placaLimpa(c.corpo.placa);
    await placaLivre(tx, placa);
    const [v] = await tx.insert(t.veiculos).values({ descricao: c.corpo.descricao, placa }).returning();
    await auditar(tx, c, { acao: 'criar', entidade: 'veiculo', entidadeId: v!.id, resumo: `Criou o veículo ${v!.descricao}`, depois: { descricao: v!.descricao, placa } });
    return saidaVeiculo(v!);
  }),
  'veiculos.atualizar': (c) => transacao(c.db, async (tx) => {
    const { versao, ...d } = c.corpo;
    const [v] = await tx.select().from(t.veiculos).where(eq(t.veiculos.id, c.params.id)).for('update');
    if (!v) throw naoEncontrado();
    await exigirVersao(v.versao, versao, async () => saidaVeiculo(v));
    const placa = placaLimpa(d.placa);
    await placaLivre(tx, placa, v.id);
    const [n] = await tx.update(t.veiculos).set({ ...d, placa, versao: versao + 1 }).where(eq(t.veiculos.id, v.id)).returning();
    const m = mudancas(v, n!);
    if (m) await auditar(tx, c, { acao: 'alterar', entidade: 'veiculo', entidadeId: v.id, resumo: `Alterou o veículo ${n!.descricao}`, ...m });
    return saidaVeiculo(n!);
  }),
} satisfies Manipuladores;
