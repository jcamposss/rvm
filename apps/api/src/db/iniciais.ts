import { INDICADORES, somarDias, hojeSP, zEmail, zSenha } from '@rrvm/shared';
import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import { CATALOGO_INICIAL } from './catalogo.ts';
import type { Db } from './cliente.ts';
import * as t from './schema.ts';
import { gerarHashSenha } from './senha.ts';

export const TEXTO_ACEITE_INICIAL =
  'Declaro que recebi o atendimento descrito nesta Ordem de Serviço e que as informações registradas correspondem ao que foi executado. Esta assinatura confirma o atendimento e não substitui relatório técnico, laudo, certificado ou ART.';

/** Dados que o sistema precisa para funcionar, também em produção. Pode rodar a cada subida: só inclui o que falta. */
export async function garantirDadosIniciais(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(727613)`);
    if ((await tx.select({ id: t.configuracoes.id }).from(t.configuracoes)).length === 0) {
      await tx.insert(t.textosAceite).values({ versao: 1, texto: TEXTO_ACEITE_INICIAL }).onConflictDoNothing();
      await tx.insert(t.configuracoes).values({ razaoSocial: 'RRVM Assessoria Técnica', textoAceiteVersao: 1 });
      // Só na primeira subida: serviço renomeado ou inativado depois não volta.
      await tx.insert(t.servicos).values(CATALOGO_INICIAL.map((s) => ({ ...s, nomeMapa: s.nome }))).onConflictDoNothing();
    }
    await tx.insert(t.indicadorFaixas).values(INDICADORES.map((i) => ({ codigo: i.codigo, vigenciaInicio: '2020-01', faixas: i.faixas, aConfirmar: true, motivo: 'Valor inicial, a confirmar pela Qualidade' }))).onConflictDoNothing();
  });
}

/** Limpeza ao subir: sessões vencidas, idempotência com mais de 30 dias e importação interrompida por queda do servidor. */
export async function limparAntigos(db: Db): Promise<void> {
  const dia = (n: number) => new Date(`${somarDias(hojeSP(), -n)}T00:00:00Z`);
  await db.delete(t.sessoes).where(lt(t.sessoes.expiraEm, new Date()));
  await db.delete(t.requisicoesIdempotentes).where(lt(t.requisicoesIdempotentes.criadoEm, dia(30)));
  await db.delete(t.tentativasLogin).where(lt(t.tentativasLogin.em, dia(30)));
  await db.update(t.importacoes).set({ estado: 'falhou', erro: 'O servidor foi reiniciado durante a importação. Envie os arquivos de novo.' })
    .where(and(inArray(t.importacoes.estado, ['simulando', 'gravando']), lt(t.importacoes.criadaEm, new Date(Date.now() - 3_600_000))));
}

/** Cria o administrador ou, se o e-mail já existe, devolve o acesso a ele: reativa, dá o perfil e troca a senha. */
export async function criarAdmin(db: Db, dados: { email: string; senha: string; nome?: string; trocarSenha?: boolean }): Promise<'criado' | 'atualizado'> {
  const email = zEmail.parse(dados.email);
  const senhaHash = await gerarHashSenha(zSenha.parse(dados.senha));
  const trocarSenha = dados.trocarSenha ?? true;
  return db.transaction(async (tx) => {
    const [existente] = await tx.select().from(t.usuarios).where(eq(t.usuarios.email, email));
    const [u] = existente
      ? await tx.update(t.usuarios).set({ senhaHash, trocarSenha, ativo: true, versao: existente.versao + 1 }).where(eq(t.usuarios.id, existente.id)).returning()
      : await tx.insert(t.usuarios).values({ nome: dados.nome ?? 'Administrador', email, senhaHash, trocarSenha }).returning();
    await tx.insert(t.usuarioPerfis).values({ usuarioId: u!.id, perfil: 'admin' }).onConflictDoNothing();
    await tx.delete(t.sessoes).where(eq(t.sessoes.usuarioId, u!.id));
    await tx.insert(t.auditoria).values({ acao: existente ? 'alterar' : 'criar', entidade: 'usuario', entidadeId: u!.id, resumo: 'Administrador definido pelo servidor' });
    return existente ? 'atualizado' : 'criado';
  });
}
/** ADMIN_EMAIL e ADMIN_SENHA_INICIAL: só valem enquanto não houver usuário. */
export async function garantirPrimeiroAdmin(db: Db): Promise<void> {
  const { ADMIN_EMAIL: email, ADMIN_SENHA_INICIAL: senha } = process.env;
  if (!email || !senha || (await db.select({ id: t.usuarios.id }).from(t.usuarios).limit(1)).length) return;
  await criarAdmin(db, { email, senha });
}
