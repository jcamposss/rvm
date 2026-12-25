import { type AcaoDocumento, hojeSP, MAQUINA_DOCUMENTO, ROTULO_ESTADO_DOCUMENTO, ROTULO_TIPO_DOCUMENTO, transitar } from '@rrvm/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { ArquivoRecebido, Contexto, Manipuladores } from '../http/registrar.ts';
import { abrirArquivo, comArquivo, type Guardado, inserirAnexo } from '../nucleo/arquivos.ts';
import { acessoCampo } from '../nucleo/atendimentos.ts';
import { auditar, canonico, mudancas, notificar, type Quem, regra, semPermissao, tem, transacao, transicaoInvalida } from '../nucleo/comum.ts';
import { conferirQuantidade, D, lerDocumento, type LinhaDocumentoBanco, listarDocumentos, papelNoAtendimento, resumoDocumento, travarDocumento, veSensivel } from '../nucleo/documentos.ts';
import { exigirAtivo, travarEscopo } from '../nucleo/escopos.ts';
import { alcance } from '@rrvm/shared';

export function moverDocumento(d: Pick<LinhaDocumentoBanco, 'estado'>, acao: AcaoDocumento) {
  const para = transitar(MAQUINA_DOCUMENTO, d.estado, acao);
  if (!para) throw transicaoInvalida(`O documento está em "${ROTULO_ESTADO_DOCUMENTO[d.estado]}"; esta ação não é possível.`);
  return para;
}
const gravar = (tx: Db, d: LinhaDocumentoBanco, dados: Partial<typeof t.documentos.$inferInsert>) => tx.update(D).set({ ...dados, versao: d.versao + 1 }).where(eq(D.id, d.id));
const nomeDe = (d: Pick<LinhaDocumentoBanco, 'tipo'>) => ROTULO_TIPO_DOCUMENTO[d.tipo].toLowerCase();
const genero = (d: Pick<LinhaDocumentoBanco, 'tipo'>) => (d.tipo === 'art' ? 'a ART' : `o ${nomeDe(d)}`);
async function novaVersao(tx: Db, q: Quem, d: LinhaDocumentoBanco, g: Guardado, motivo: string | null): Promise<number> {
  const revisao = d.revisaoAtual + 1;
  const anexoId = await inserirAnexo(tx, g, { documentoId: d.id, finalidade: 'documento', enviadoPor: q.usuario.id });
  await tx.insert(t.documentoRevisoes).values({ documentoId: d.id, revisao, anexoId, motivo, autorId: q.usuario.id });
  return revisao;
}
const pdfUnico = (a: ArquivoRecebido[]) => a[0]!;
type ArtEntrada = Contexto<'documentos.registrar'>['corpo']['art'];
const gravarArt = async (tx: Db, documentoId: string, art: ArtEntrada) => { if (art) await tx.insert(t.arts).values({ documentoId, ...art }).onConflictDoUpdate({ target: t.arts.documentoId, set: art }); };
const resolverPendencia = (tx: Db, q: Quem, id: string) => tx.update(t.documentoPendencias).set({ resolvidaEm: new Date(), resolvidaPor: q.usuario.id }).where(and(eq(t.documentoPendencias.documentoId, id), isNull(t.documentoPendencias.resolvidaEm)));
async function conferirRevisor(tx: Db, id: string) {
  const [u] = await tx.select({ id: t.usuarios.id }).from(t.usuarios).where(and(eq(t.usuarios.id, id), eq(t.usuarios.ativo, true), sql`exists (select 1 from usuario_perfis p where p.usuario_id = ${t.usuarios.id} and p.perfil in ('suporte', 'admin'))`));
  if (!u) throw regra('Escolha um usuário ativo do Suporte.', 'responsavelId');
}

export const documentos = {
  'suporte.responsaveis': async ({ db }) => (await db.select({ id: t.usuarios.id, nome: t.usuarios.nome, perfis: sql<import('@rrvm/shared').Perfil[]>`array(select p.perfil from usuario_perfis p where p.usuario_id = "usuarios"."id" order by 1)` }).from(t.usuarios).where(eq(t.usuarios.ativo, true)).orderBy(t.usuarios.nome)).filter((u) => u.perfis.includes('suporte') || u.perfis.includes('admin')),
  'documentos.listar': (c) => listarDocumentos(c.db, c, c.query, c.query),
  'documentos.obter': async (c) => {
    const d = await lerDocumento(c.db, c, c.params.id);
    if (c.alcance === 'proprios' && !(await papelNoAtendimento(c.db, c, d.atendimentoId))) throw naoEncontrado();
    if (d.sensivel && !d.restrito) await auditar(c.db, c, { acao: 'acessar_sensivel', entidade: 'documento', entidadeId: d.id, resumo: `Abriu documento sensível do escopo ${d.escopo.codigo}` });
    return d;
  },
  'documentos.registrar': (c) => transacao(c.db, async (tx) => {
    const { art, atendimentoId, ...dados } = c.corpo;
    if (c.alcance === 'proprios') {
      if (!atendimentoId) throw regra('Informe o atendimento.', 'atendimentoId');
      const x = await acessoCampo(tx, c, atendimentoId);
      if (!x.pleno) throw semPermissao('Só o responsável pelo atendimento registra documentos.');
      if (!(await tx.select({ e: t.atendimentoEscopos.escopoId }).from(t.atendimentoEscopos).where(and(eq(t.atendimentoEscopos.atendimentoId, atendimentoId), eq(t.atendimentoEscopos.escopoId, c.params.id)))).length) throw naoEncontrado();
    }
    const e = await travarEscopo(tx, c, c.params.id);
    exigirAtivo(e);
    if (atendimentoId && !(await tx.select({ e: t.atendimentoEscopos.escopoId }).from(t.atendimentoEscopos).where(and(eq(t.atendimentoEscopos.atendimentoId, atendimentoId), eq(t.atendimentoEscopos.escopoId, e.id)))).length) throw regra('Este atendimento não é do escopo.', 'atendimentoId');
    await conferirQuantidade(tx, e.id, dados.tipo, dados.quantidade);
    const [n] = await tx.insert(D).values({ ...dados, escopoId: e.id, atendimentoId, criadoPor: c.usuario.id }).returning({ id: D.id });
    await gravarArt(tx, n!.id, art);
    const novo = await lerDocumento(tx, c, n!.id);
    await auditar(tx, c, { acao: 'criar', entidade: 'documento', entidadeId: novo.id, resumo: `Registrou ${nomeDe(novo)} no escopo ${e.codigo}`, depois: { tipo: dados.tipo, quantidade: dados.quantidade, sensivel: dados.sensivel, ...(!dados.sensivel && { numero: dados.numero, titulo: dados.titulo, art }) } });
    return novo;
  }),
  'documentos.atualizar': (c) => transacao(c.db, async (tx) => {
    const { versao, art, ...dados } = c.corpo;
    const { d } = await travarDocumento(tx, c, c.params.id, versao);
    if (d.estado === 'cancelado') throw transicaoInvalida('Este documento está cancelado.');
    if ((d.tipo === 'art') !== (art != null)) throw regra('Dados da ART só para o tipo ART.', 'art');
    const antes = await lerDocumento(tx, c, d.id);
    const mudou = canonico(dados) !== canonico({ numero: d.numero, titulo: d.titulo, quantidade: d.quantidade, sensivel: d.sensivel });
    if (mudou && (d.estado === 'liberado' || d.estado === 'enviado')) throw transicaoInvalida('Documento liberado não muda. Reabra a revisão; só os dados da ART podem ser atualizados.');
    if (dados.quantidade !== d.quantidade) {
      await travarEscopo(tx, c, d.escopoId);
      await conferirQuantidade(tx, d.escopoId, d.tipo, dados.quantidade, d.id);
    }
    await gravar(tx, d, dados);
    await gravarArt(tx, d.id, art);
    const depois = await lerDocumento(tx, c, d.id);
    const m = mudancas(resumoDocumento({ ...antes, sensivel: antes.sensivel || depois.sensivel }), resumoDocumento({ ...depois, sensivel: antes.sensivel || depois.sensivel }));
    if (m || antes.sensivel !== depois.sensivel) await auditar(tx, c, { acao: 'alterar', entidade: 'documento', entidadeId: d.id, resumo: `Alterou ${genero(d)} do escopo ${depois.escopo.codigo}`, antes: { ...m?.antes, sensivel: antes.sensivel }, depois: { ...m?.depois, sensivel: depois.sensivel } });
    return depois;
  }),
  'documentos.enviarArquivo': (c) => comArquivo(pdfUnico(c.arquivos), (g) => transacao(c.db, async (tx) => {
    const { d, papel } = await travarDocumento(tx, c, c.params.id, c.corpo.versao);
    if (c.alcance === 'proprios' && papel !== 'responsavel') throw semPermissao('Só o responsável pelo atendimento envia arquivos.');
    if (d.estado !== 'em_elaboracao') throw transicaoInvalida('Só um documento em elaboração recebe arquivo. Para corrigir, aponte uma pendência.');
    if (d.revisaoAtual > 0 && (c.corpo.motivo?.length ?? 0) < 5) throw regra('Explique por que o arquivo mudou.', 'motivo');
    const revisaoAtual = await novaVersao(tx, c, d, g, c.corpo.motivo);
    await gravar(tx, d, { revisaoAtual });
    await auditar(tx, c, { acao: 'alterar', entidade: 'documento', entidadeId: d.id, resumo: `Anexou a revisão ${revisaoAtual} d${genero(d)}`, motivo: c.corpo.motivo, depois: { revisao: revisaoAtual, sha256: g.sha256 } });
    return lerDocumento(tx, c, d.id);
  })),
  'documentos.corrigir': (c) => comArquivo(pdfUnico(c.arquivos), (g) => transacao(c.db, async (tx) => {
    const { d, papel } = await travarDocumento(tx, c, c.params.id, c.corpo.versao);
    const estado = moverDocumento(d, 'corrigir');
    const [p] = await tx.select().from(t.documentoPendencias).where(and(eq(t.documentoPendencias.documentoId, d.id), isNull(t.documentoPendencias.resolvidaEm)));
    const { perfis } = c.usuario;
    const pode = perfis.includes('admin') || (p?.destino === 'tecnico' ? papel === 'responsavel' : perfis.includes(p?.destino === 'planejamento' ? 'planejamento' : 'suporte'));
    if (!pode) throw semPermissao('A correção cabe a quem recebeu a pendência.');
    const quantidade = c.corpo.quantidade ?? d.quantidade;
    if (quantidade !== d.quantidade) {
      await travarEscopo(tx, c, d.escopoId);
      await conferirQuantidade(tx, d.escopoId, d.tipo, quantidade, d.id);
    }
    const revisaoAtual = await novaVersao(tx, c, d, g, c.corpo.motivo);
    await resolverPendencia(tx, c, d.id);
    await gravar(tx, d, { estado, revisaoAtual, quantidade });
    const depois = await lerDocumento(tx, c, d.id);
    await notificar(tx, c, { perfis: ['suporte'] }, { tipo: 'documentos_para_revisao', titulo: `Documento corrigido: ${depois.escopo.codigo}`, link: `/documentos/${d.id}` });
    await auditar(tx, c, { acao: 'transicao', entidade: 'documento', entidadeId: d.id, resumo: `Corrigiu ${genero(d)} do escopo ${depois.escopo.codigo} (revisão ${revisaoAtual})`, motivo: c.corpo.motivo, antes: { estado: d.estado, quantidade: d.quantidade }, depois: { estado, quantidade, revisao: revisaoAtual, sha256: g.sha256 } });
    return depois;
  })),
  'documentos.iniciarRevisao': (c) => transacao(c.db, async (tx) => {
    const { d } = await travarDocumento(tx, c, c.params.id, c.corpo.versao);
    const estado = moverDocumento(d, 'iniciar_revisao');
    const responsavelRevisaoId = c.corpo.responsavelId ?? c.usuario.id;
    if (c.corpo.responsavelId) await conferirRevisor(tx, c.corpo.responsavelId);
    // Depois de uma correção, o início continua o da primeira revisão, salvo data informada.
    const inicioRevisao = c.corpo.data ?? d.inicioRevisao ?? hojeSP();
    if (inicioRevisao < d.liberacaoTecnicaEm!) throw regra('A revisão não pode começar antes da liberação técnica.', 'data');
    await gravar(tx, d, { estado, responsavelRevisaoId, inicioRevisao, terminoRevisao: null });
    await auditar(tx, c, { acao: 'transicao', entidade: 'documento', entidadeId: d.id, resumo: `Iniciou a revisão d${genero(d)}`, antes: { estado: d.estado }, depois: { estado, inicioRevisao, responsavelRevisaoId } });
    return lerDocumento(tx, c, d.id);
  }),
  'documentos.apontarPendencia': (c) => transacao(c.db, async (tx) => {
    const { d } = await travarDocumento(tx, c, c.params.id, c.corpo.versao);
    const estado = moverDocumento(d, 'apontar_pendencia');
    const { destino, motivo } = c.corpo;
    if (destino === 'tecnico' && !d.atendimentoId) throw regra('Este documento não está ligado a um atendimento. Envie a pendência ao Planejamento.', 'destino');
    await tx.insert(t.documentoPendencias).values({ documentoId: d.id, motivo, destino, autorId: c.usuario.id });
    await gravar(tx, d, { estado });
    const depois = await lerDocumento(tx, c, d.id);
    const aviso = { tipo: 'documento_pendente' as const, titulo: `Pendência em ${nomeDe(d)}: ${depois.escopo.codigo}`, texto: motivo };
    if (destino === 'tecnico') {
      const [r] = await tx.select({ id: t.atendimentoEquipe.profissionalId }).from(t.atendimentoEquipe).where(and(eq(t.atendimentoEquipe.atendimentoId, d.atendimentoId!), eq(t.atendimentoEquipe.papel, 'responsavel')));
      await notificar(tx, c, { profissionais: [r!.id] }, { ...aviso, link: `/campo/${d.atendimentoId}` });
    } else await notificar(tx, c, { perfis: [destino === 'planejamento' ? 'planejamento' : 'suporte'] }, { ...aviso, link: `/documentos/${d.id}` });
    await auditar(tx, c, { acao: 'transicao', entidade: 'documento', entidadeId: d.id, resumo: `Apontou pendência n${genero(d)}`, motivo, antes: { estado: d.estado }, depois: { estado, destino } });
    return depois;
  }),
  'documentos.liberar': (c) => transacao(c.db, async (tx) => {
    const { d } = await travarDocumento(tx, c, c.params.id, c.corpo.versao);
    const estado = moverDocumento(d, 'liberar');
    if (d.revisaoAtual === 0) throw regra('Anexe o arquivo antes de liberar.', 'arquivo');
    const terminoRevisao = c.corpo.data ?? hojeSP();
    if (terminoRevisao < d.inicioRevisao!) throw regra('O término da revisão não pode ser antes do início.', 'data');
    await gravar(tx, d, { estado, terminoRevisao, liberadoEm: d.liberadoEm ?? terminoRevisao });
    await tx.update(t.documentoRevisoes).set({ liberadaEm: new Date() }).where(and(eq(t.documentoRevisoes.documentoId, d.id), eq(t.documentoRevisoes.revisao, d.revisaoAtual), isNull(t.documentoRevisoes.liberadaEm)));
    await auditar(tx, c, { acao: 'transicao', entidade: 'documento', entidadeId: d.id, resumo: `Liberou ${genero(d)} (revisão ${d.revisaoAtual})`, antes: { estado: d.estado }, depois: { estado, terminoRevisao } });
    return lerDocumento(tx, c, d.id);
  }),
  'documentos.reabrir': (c) => transacao(c.db, async (tx) => {
    const { d } = await travarDocumento(tx, c, c.params.id, c.corpo.versao);
    const estado = moverDocumento(d, 'reabrir');
    await gravar(tx, d, { estado, terminoRevisao: null });
    await auditar(tx, c, { acao: 'transicao', entidade: 'documento', entidadeId: d.id, resumo: `Reabriu ${genero(d)}`, motivo: c.corpo.motivo, antes: { estado: d.estado }, depois: { estado } });
    return lerDocumento(tx, c, d.id);
  }),
  'documentos.cancelar': (c) => transacao(c.db, async (tx) => {
    const { d } = await travarDocumento(tx, c, c.params.id, c.corpo.versao);
    const estado = moverDocumento(d, 'cancelar');
    await resolverPendencia(tx, c, d.id);
    await gravar(tx, d, { estado, motivoCancelamento: c.corpo.motivo });
    await auditar(tx, c, { acao: 'transicao', entidade: 'documento', entidadeId: d.id, resumo: `Cancelou ${genero(d)}`, motivo: c.corpo.motivo, antes: { estado: d.estado }, depois: { estado } });
    return lerDocumento(tx, c, d.id);
  }),

  'anexos.baixar': async (c) => {
    const [a] = await c.db.select().from(t.anexos).where(eq(t.anexos.id, c.params.id));
    if (!a || a.removidoEm || !(await podeBaixar(c.db, c, a))) throw naoEncontrado();
    const nome = encodeURIComponent(a.nome).replace(/['()*]/g, (x) => `%${x.charCodeAt(0).toString(16).toUpperCase()}`);
    const fluxo = await abrirArquivo(a.caminho);
    return c.resp.header('content-type', a.tipo).header('content-length', a.tamanho).header('cache-control', 'private, no-store').header('content-disposition', `${c.query.baixar ? 'attachment' : 'inline'}; filename*=UTF-8''${nome}`)
      .header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'").send(fluxo);
  },
} satisfies Manipuladores;

/** Vale a permissão do dono do anexo; sem ela, 404. */
async function podeBaixar(db: Db, q: Quem, a: typeof t.anexos.$inferSelect): Promise<boolean> {
  if (a.atendimentoId) {
    if (a.finalidade === 'comprovante' ? tem(q, 'apontamentos:ler') : tem(q, 'execucao:ler')) return true;
    if (alcance(q.usuario.perfis, 'execucao:ler') !== 'proprios') return false;
    const papel = await papelNoAtendimento(db, q, a.atendimentoId);
    return papel === 'responsavel' || (papel === 'auxiliar' && (a.finalidade !== 'comprovante' || a.enviadoPor === q.usuario.id));
  }
  // A nota em PDF mostra valores: o alcance parcial (Suporte) não basta.
  if (a.notaId) return alcance(q.usuario.perfis, 'notas:ler') === 'tudo';
  const [d] = await db.select({ sensivel: D.sensivel, atendimentoId: D.atendimentoId, codigo: t.escopos.codigo }).from(D).innerJoin(t.escopos, eq(t.escopos.id, D.escopoId)).where(eq(D.id, a.documentoId!));
  if (!d || (d.sensivel && !veSensivel(q))) return false;
  if (!tem(q, 'documentos:ler') && !(alcance(q.usuario.perfis, 'documentos:ler') === 'proprios' && (await papelNoAtendimento(db, q, d.atendimentoId)))) return false;
  if (d.sensivel) await auditar(db, q, { acao: 'acessar_sensivel', entidade: 'documento', entidadeId: a.documentoId, resumo: `Baixou documento sensível do escopo ${d.codigo}` });
  return true;
}
