import { type Configuracao, normalizarTexto, type Perfil, type Usuario } from '@rrvm/shared';
import { and, asc, eq, inArray, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { conferirSenha, gerarHashSenha, HASH_FALSO, SENHA_INUTILIZAVEL } from '../db/senha.ts';
import { ErroApi, naoEncontrado } from '../http/erros.ts';
import type { Manipuladores } from '../http/registrar.ts';
import { criarSessao, encerrarSessaoAtual, encerrarSessoes, reservarTentativa, sessaoDe } from '../http/sessao.ts';
import { auditar, contem, duplicado, exigirVersao, isoOuNull, mudancas, regra, transacao } from '../nucleo/comum.ts';

const perfisDe = sql<Perfil[]>`array(select p.perfil from usuario_perfis p where p.usuario_id = "usuarios"."id" order by 1)`;
export async function listarUsuarios(tx: Db, filtro?: SQL): Promise<Usuario[]> {
  const linhas = await tx.select({ u: t.usuarios, perfis: perfisDe, profissional: { id: t.profissionais.id, nome: t.profissionais.nome } }).from(t.usuarios)
    .leftJoin(t.profissionais, eq(t.profissionais.id, t.usuarios.profissionalId)).where(filtro).orderBy(asc(sql`sem_acento(${t.usuarios.nome})`), t.usuarios.id);
  return linhas.map(({ u, perfis, profissional }) => ({ id: u.id, nome: u.nome, email: u.email, perfis, profissional, ativo: u.ativo, ultimoAcesso: isoOuNull(u.ultimoAcesso), versao: u.versao }));
}
const lerUsuario = async (tx: Db, id: string): Promise<Usuario> => (await listarUsuarios(tx, eq(t.usuarios.id, id)))[0]!;

/** Liga o usuário ao profissional. Técnico sem profissional: usa o de mesmo nome, se estiver livre, ou cria. */
async function resolverProfissional(tx: Db, d: { nome: string; perfis: Perfil[]; profissionalId: string | null }, usuarioId?: string): Promise<string | null> {
  let id = d.profissionalId;
  if (id) {
    if (!(await tx.select({ id: t.profissionais.id }).from(t.profissionais).where(eq(t.profissionais.id, id))).length) throw regra('Profissional não encontrado.', 'profissionalId');
  } else {
    if (!d.perfis.includes('tecnico')) return null;
    const [mesmo] = await tx.select({ id: t.profissionais.id }).from(t.profissionais).where(eq(t.profissionais.nomeBusca, normalizarTexto(d.nome)));
    id = mesmo?.id ?? (await tx.insert(t.profissionais).values({ nome: d.nome }).returning({ id: t.profissionais.id }))[0]!.id;
  }
  const [dono] = await tx.select({ id: t.usuarios.id }).from(t.usuarios).where(eq(t.usuarios.profissionalId, id));
  if (dono && dono.id !== usuarioId) throw duplicado('Este profissional já está ligado a outro usuário.', 'profissionalId');
  return id;
}
const retratoUsuario = (u: Usuario) => ({ nome: u.nome, email: u.email, perfis: [...u.perfis].sort(), profissional: u.profissional?.nome ?? null, ativo: u.ativo });

export async function lerConfiguracao(tx: Db): Promise<Configuracao> {
  const [l] = await tx.select({ c: t.configuracoes, texto: t.textosAceite.texto }).from(t.configuracoes).innerJoin(t.textosAceite, eq(t.textosAceite.versao, t.configuracoes.textoAceiteVersao));
  const c = l!.c;
  return {
    proximoNumeroProposta: c.proximoNumeroProposta, proximoNumeroOs: c.proximoNumeroOs, empresa: { razaoSocial: c.razaoSocial, cnpj: c.cnpj, endereco: c.endereco, telefone: c.telefone, email: c.email },
    textoAceite: l!.texto, textoAceiteVersao: c.textoAceiteVersao, versao: c.versao,
  };
}

export const acesso = {
  'auth.entrar': async ({ corpo, db, req, resp }) => {
    const tentativa = await reservarTentativa(db, corpo.email, req.ip);
    const [u] = await db.select().from(t.usuarios).where(eq(t.usuarios.email, corpo.email));
    // O mesmo tempo para conta inexistente ou sem senha: a demora não conta quem tem cadastro.
    const certa = await conferirSenha(corpo.senha, u && u.senhaHash !== SENHA_INUTILIZAVEL ? u.senhaHash : HASH_FALSO);
    if (!u || !certa || !u.ativo) {
      await auditar(db, { usuario: null, req }, { acao: 'entrar_falhou', entidade: 'sessao', entidadeId: u?.id ?? null, resumo: 'Tentativa de entrada recusada' });
      throw new ErroApi('nao_autenticado', 'E-mail ou senha incorretos.');
    }
    await tentativa.confirmar();
    return transacao(db, async (tx) => {
      await tx.update(t.usuarios).set({ ultimoAcesso: new Date() }).where(eq(t.usuarios.id, u.id));
      await criarSessao(tx, req, resp, u.id);
      await auditar(tx, { usuario: u, req }, { acao: 'entrar', entidade: 'sessao', entidadeId: u.id, resumo: 'Entrou no sistema' });
      return sessaoDe(tx, u.id);
    });
  },
  'auth.sair': async (c) => {
    await encerrarSessaoAtual(c.db, c.req, c.resp);
    await auditar(c.db, c, { acao: 'sair', entidade: 'sessao', entidadeId: c.usuario.id, resumo: 'Saiu do sistema' });
    return { ok: true };
  },
  'auth.eu': async ({ usuario }) => usuario,
  'auth.trocarSenha': async (c) => {
    const [u] = await c.db.select().from(t.usuarios).where(eq(t.usuarios.id, c.usuario.id));
    if (!u) throw naoEncontrado();
    const tentativa = await reservarTentativa(c.db, u.email, c.req.ip);
    if (!(await conferirSenha(c.corpo.atual, u.senhaHash))) throw regra('A senha atual não confere.', 'atual');
    await tentativa.confirmar();
    if (c.corpo.nova === c.corpo.atual) throw regra('A nova senha deve ser diferente da atual.', 'nova');
    const senhaHash = await gerarHashSenha(c.corpo.nova);
    await transacao(c.db, async (tx) => {
      await tx.update(t.usuarios).set({ senhaHash, trocarSenha: false, versao: sql`${t.usuarios.versao} + 1` }).where(eq(t.usuarios.id, u.id));
      await encerrarSessoes(tx, u.id, c.req);
      await auditar(tx, c, { acao: 'alterar', entidade: 'usuario', entidadeId: u.id, resumo: 'Trocou a própria senha' });
    });
    return { ok: true };
  },

  'usuarios.listar': ({ db, query }) => listarUsuarios(db, and(query.ativo === undefined ? undefined : eq(t.usuarios.ativo, query.ativo), query.q ? contem(sql`sem_acento(${t.usuarios.nome} || ' ' || ${t.usuarios.email})`, query.q) : undefined)),
  'usuarios.criar': async (c) => {
    const { senhaInicial, perfis, ...d } = c.corpo;
    const senhaHash = await gerarHashSenha(senhaInicial);
    return transacao(c.db, async (tx) => {
      if ((await tx.select({ id: t.usuarios.id }).from(t.usuarios).where(eq(t.usuarios.email, d.email))).length) throw duplicado('Já existe um usuário com este e-mail.', 'email');
      const profissionalId = await resolverProfissional(tx, c.corpo);
      const [u] = await tx.insert(t.usuarios).values({ nome: d.nome, email: d.email, senhaHash, trocarSenha: true, profissionalId }).returning({ id: t.usuarios.id });
      await tx.insert(t.usuarioPerfis).values([...new Set(perfis)].map((perfil) => ({ usuarioId: u!.id, perfil })));
      const novo = await lerUsuario(tx, u!.id);
      await auditar(tx, c, { acao: 'criar', entidade: 'usuario', entidadeId: novo.id, resumo: `Criou o usuário ${novo.nome}`, depois: retratoUsuario(novo) });
      return novo;
    });
  },
  'usuarios.atualizar': (c) => transacao(c.db, async (tx) => {
    const { versao, perfis, ...d } = c.corpo;
    // Um de cada vez, e a lista de administradores é lida depois da trava: dois pedidos simultâneos não tiram os dois últimos.
    await tx.execute(sql`select pg_advisory_xact_lock(727615)`);
    const admins = await tx.select({ id: t.usuarios.id, ativo: t.usuarios.ativo }).from(t.usuarios).where(inArray(t.usuarios.id, tx.select({ id: t.usuarioPerfis.usuarioId }).from(t.usuarioPerfis).where(eq(t.usuarioPerfis.perfil, 'admin'))));
    const [u] = await tx.select().from(t.usuarios).where(eq(t.usuarios.id, c.params.id)).for('update');
    if (!u) throw naoEncontrado();
    const antes = await lerUsuario(tx, u.id);
    await exigirVersao(u.versao, versao, async () => antes);
    if (antes.perfis.includes('admin') && u.ativo && !(perfis.includes('admin') && d.ativo) && !admins.some((a) => a.ativo && a.id !== u.id)) throw regra('Este é o último administrador ativo. Defina outro antes.');
    if (d.email !== u.email && (await tx.select({ id: t.usuarios.id }).from(t.usuarios).where(eq(t.usuarios.email, d.email))).length) throw duplicado('Já existe um usuário com este e-mail.', 'email');
    const profissionalId = await resolverProfissional(tx, c.corpo, u.id);
    await tx.update(t.usuarios).set({ nome: d.nome, email: d.email, ativo: d.ativo, profissionalId, versao: u.versao + 1 }).where(eq(t.usuarios.id, u.id));
    await tx.delete(t.usuarioPerfis).where(eq(t.usuarioPerfis.usuarioId, u.id));
    await tx.insert(t.usuarioPerfis).values([...new Set(perfis)].map((perfil) => ({ usuarioId: u.id, perfil })));
    if (!d.ativo) await encerrarSessoes(tx, u.id);
    const depois = await lerUsuario(tx, u.id);
    const m = mudancas(retratoUsuario(antes), retratoUsuario(depois));
    if (m) await auditar(tx, c, { acao: 'alterar', entidade: 'usuario', entidadeId: u.id, resumo: `Alterou o usuário ${depois.nome}`, ...m });
    return depois;
  }),
  'usuarios.redefinirSenha': async (c) => {
    const senhaHash = await gerarHashSenha(c.corpo.senhaInicial);
    await transacao(c.db, async (tx) => {
      const [u] = await tx.update(t.usuarios).set({ senhaHash, trocarSenha: true, versao: sql`${t.usuarios.versao} + 1` }).where(eq(t.usuarios.id, c.params.id)).returning({ id: t.usuarios.id, nome: t.usuarios.nome });
      if (!u) throw naoEncontrado();
      await encerrarSessoes(tx, u.id);
      await auditar(tx, c, { acao: 'alterar', entidade: 'usuario', entidadeId: u.id, resumo: `Redefiniu o acesso de ${u.nome}` });
    });
    return { ok: true };
  },

  'configuracao.obter': ({ db }) => lerConfiguracao(db),
  'configuracao.salvar': (c) => transacao(c.db, async (tx) => {
    const [atual] = await tx.select().from(t.configuracoes).for('update');
    const antes = await lerConfiguracao(tx);
    await exigirVersao(atual!.versao, c.corpo.versao, async () => antes);
    const [usados] = await tx.select({ p: sql<number>`(select coalesce(max(numero), 0)::int from propostas)`, o: sql<number>`(select coalesce(max(numero), 0)::int from ordens_servico)` }).from(t.configuracoes);
    if (c.corpo.proximoNumeroProposta <= usados!.p) throw regra(`O último número de proposta usado é ${usados!.p}. Informe um maior.`, 'proximoNumeroProposta');
    if (c.corpo.proximoNumeroOs <= usados!.o) throw regra(`O último número de OS usado é ${usados!.o}. Informe um maior.`, 'proximoNumeroOs');
    let textoAceiteVersao = atual!.textoAceiteVersao;
    if (c.corpo.textoAceite !== antes.textoAceite) {
      const [ultima] = await tx.select({ v: sql<number>`max(${t.textosAceite.versao})::int` }).from(t.textosAceite);
      textoAceiteVersao = ultima!.v + 1;
      await tx.insert(t.textosAceite).values({ versao: textoAceiteVersao, texto: c.corpo.textoAceite, autorId: c.usuario.id });
    }
    await tx.update(t.configuracoes).set({ proximoNumeroProposta: c.corpo.proximoNumeroProposta, proximoNumeroOs: c.corpo.proximoNumeroOs, ...c.corpo.empresa, textoAceiteVersao, versao: atual!.versao + 1 });
    const depois = await lerConfiguracao(tx);
    const m = mudancas({ ...antes }, { ...depois });
    if (m) await auditar(tx, c, { acao: 'alterar', entidade: 'configuracao', entidadeId: '1', resumo: 'Alterou a configuração', ...m });
    return depois;
  }),
} satisfies Manipuladores;
