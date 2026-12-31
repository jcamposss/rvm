import {
  type Alcance, type ConteudoRetrato, type EstadoAtendimento, MAX_FOTOS_ATENDIMENTO, type NomeRota, numeroOs, pendenciasParaConcluir, type RegistroCampo, ROTULO_OCORRENCIA,
} from '@rrvm/shared';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { ErroApi, naoEncontrado } from '../http/erros.ts';
import type { Manipuladores } from '../http/registrar.ts';
import { navegador } from '../http/sessao.ts';
import { lerApontamentos, salvarApontamento } from '../nucleo/apontamentos.ts';
import { comArquivo, consultaAnexos, inserirAnexo, saidaAnexo, sha256 } from '../nucleo/arquivos.ts';
import { previstosDaVisita, semRepetir } from '../nucleo/equipamentos.ts';
import { A, type AcessoCampo, acessoCampo, acessoPleno, anexosDoAtendimento, assinaturasDe, consultaAtendimentos, hashConteudo, lerCampo, lerChecklist, lerDispensa, lerLinhaAtendimento, lerRegistro, saidaCampoLista } from '../nucleo/atendimentos.ts';
import { auditar, canonico, emIds, iso, notificar, type Quem, regra, semPermissao, transacao, transicaoInvalida } from '../nucleo/comum.ts';
import { saidaContato, saidaEndereco } from './cadastros.ts';
import { mover } from './atendimentos.ts';

type Ctx = Quem & { db: Db; alcance: Alcance; params: { id: string } };
/**
 * Um envio do aparelho = uma transação. Repetido (mesmo usuário e clientRequestId): devolve a resposta guardada, sem repetir o efeito.
 * A trava consultiva faz dois envios iguais e simultâneos esperarem um pelo outro. Só sucesso é guardado.
 */
async function umaVez<T>(c: Ctx, rota: NomeRota, clientRequestId: string, fn: (tx: Db) => Promise<T>): Promise<T> {
  const I = t.requisicoesIdempotentes;
  const chave = `${rota}:${c.params.id}`;
  return transacao(c.db, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${c.usuario.id}:${clientRequestId}`}, 0))`);
    const [feita] = await tx.select().from(I).where(and(eq(I.usuarioId, c.usuario.id), eq(I.clientRequestId, clientRequestId)));
    if (feita) {
      if (feita.rota !== chave) throw regra('Este envio já foi usado em outra ação.', 'clientRequestId');
      return feita.resposta as T;
    }
    const resposta = await fn(tx);
    await tx.insert(I).values({ usuarioId: c.usuario.id, clientRequestId, rota: chave, resposta });
    return resposta;
  });
}
const TOLERANCIA_MS = 2 * 60_000;
/** O horário vem do aparelho: aceita relógio até 2 minutos adiantado. */
function instante(em: string, minimo?: Date | null, mensagem = 'O horário não pode ser antes do anterior.'): Date {
  const d = new Date(em);
  if (d.getTime() > Date.now() + TOLERANCIA_MS) throw regra('O horário não pode ser no futuro.', 'em');
  if (minimo && d < minimo) throw regra(mensagem, 'em');
  return d;
}
const EM_CURSO: readonly EstadoAtendimento[] = ['em_andamento', 'pausado'];
const ANTES_DE_CONCLUIR: readonly EstadoAtendimento[] = ['encaminhado', ...EM_CURSO];
function exigirEstado(x: AcessoCampo, estados: readonly EstadoAtendimento[], mensagem = 'O atendimento não está em andamento.') {
  if (!estados.includes(x.a.estado)) throw transicaoInvalida(mensagem);
}
const gravar = (tx: Db, x: AcessoCampo, dados: Partial<typeof t.atendimentos.$inferInsert>) => tx.update(A).set({ ...dados, versao: x.a.versao + 1 }).where(eq(A.id, x.a.id));
const reler = async (tx: Db, c: Ctx) => lerCampo(tx, c, await acessoCampo(tx, c, c.params.id));
const ultimaPausa = async (tx: Db, id: string) => (await tx.select().from(t.atendimentoPausas).where(eq(t.atendimentoPausas.atendimentoId, id)).orderBy(desc(t.atendimentoPausas.inicio)).limit(1))[0];

/** Ids que o registro cita precisam ser deste atendimento. Foto já removida sai da lista sem erro. */
async function conferirRegistro(tx: Db, x: AcessoCampo, r: RegistroCampo): Promise<RegistroCampo> {
  const campos: { caminho: string; mensagem: string }[] = [];
  const itens = new Set((await lerChecklist(tx, x.a.id)).map((i) => i.id));
  r.checklist.forEach((i, n) => { if (!itens.has(i.id)) campos.push({ caminho: `checklist.${n}.id`, mensagem: 'Este item não é do atendimento' }); });
  const escopos = new Set((await tx.select({ id: t.atendimentoEscopos.escopoId }).from(t.atendimentoEscopos).where(eq(t.atendimentoEscopos.atendimentoId, x.a.id))).map((e) => e.id));
  r.executados.forEach((e, n) => { if (!escopos.has(e.escopoId) || r.executados.findIndex((o) => o.escopoId === e.escopoId) !== n) campos.push({ caminho: `executados.${n}.escopoId`, mensagem: 'Escopo repetido ou de outro atendimento' }); });
  const fotos = new Map((await tx.select({ id: t.anexos.id, removidoEm: t.anexos.removidoEm }).from(t.anexos).where(eq(t.anexos.atendimentoId, x.a.id))).map((a) => [a.id, a.removidoEm]));
  r.avarias.forEach((a, n) => { if (a.anexoIds.some((id) => !fotos.has(id))) campos.push({ caminho: `avarias.${n}.anexoIds`, mensagem: 'Envie a foto antes do registro' }); });
  const citados = [r.equipamento, ...r.equipamentos].flatMap((q) => q.equipamentoId ?? []);
  if (citados.length) {
    const doCliente = new Set((await tx.select({ id: t.equipamentos.id }).from(t.equipamentos).innerJoin(t.ordensServico, eq(t.ordensServico.clienteId, t.equipamentos.clienteId)).where(and(emIds(t.equipamentos.id, citados), eq(t.ordensServico.id, x.a.osId)))).map((e) => e.id));
    if (r.equipamento.equipamentoId && !doCliente.has(r.equipamento.equipamentoId)) campos.push({ caminho: 'equipamento.equipamentoId', mensagem: 'Este equipamento não é do cliente' });
    r.equipamentos.forEach((q, n) => { if (q.equipamentoId && !doCliente.has(q.equipamentoId)) campos.push({ caminho: `equipamentos.${n}.equipamentoId`, mensagem: 'Este equipamento não é do cliente' }); });
  }
  r.equipamentos.forEach((q, n) => { if (r.equipamentos.findIndex((o) => o.id === q.id || (q.equipamentoId && o.equipamentoId === q.equipamentoId)) !== n) campos.push({ caminho: `equipamentos.${n}.id`, mensagem: 'Este equipamento está repetido' }); });
  if (campos.length) throw new ErroApi('regra_violada', 'O registro cita itens que não são deste atendimento.', { campos });
  return { ...r, avarias: r.avarias.map((a) => ({ ...a, anexoIds: a.anexoIds.filter((id) => !fotos.get(id)) })) };
}
const gravarRegistro = (tx: Db, id: string, registro: RegistroCampo, usuarioId: string) => tx.insert(t.registrosCampo).values({ atendimentoId: id, registro, atualizadoPor: usuarioId }).onConflictDoUpdate({ target: t.registrosCampo.atendimentoId, set: { registro, atualizadoPor: usuarioId, atualizadoEm: new Date() } });

export const campo = {
  'campo.listar': async (c) => {
    if (!c.usuario.profissionalId) return [];
    const abertos = c.query.situacao === 'abertos';
    const linhas = await consultaAtendimentos(c.db).where(and(inArray(A.estado, abertos ? [...ANTES_DE_CONCLUIR] : ['concluido', 'nao_realizado']), sql`exists (select 1 from atendimento_equipe q where q.atendimento_id = ${A.id} and q.profissional_id = ${c.usuario.profissionalId})`))
      .orderBy(...(abertos ? [asc(A.dataInicio), sql`${A.horaInicio} asc nulls first`] : [desc(sql`coalesce(${A.terminoReal}, ${A.atualizadoEm})`)]), A.id).limit(abertos ? 500 : 50);
    return saidaCampoLista(c.db, c, linhas);
  },
  'campo.obter': async (c) => lerCampo(c.db, c, await acessoCampo(c.db, c, c.params.id)),
  'campo.iniciar': (c) => umaVez(c, 'campo.iniciar', c.corpo.clientRequestId, async (tx) => {
    const x = await acessoPleno(tx, c, c.params.id, c.corpo.versao);
    const estado = mover(x.a.estado, 'iniciar');
    const inicioReal = instante(c.corpo.em);
    await gravar(tx, x, { estado, inicioReal });
    await auditar(tx, c, { acao: 'transicao', entidade: 'atendimento', entidadeId: x.a.id, resumo: 'Iniciou o atendimento', motivo: c.corpo.motivoCorrecao, antes: { estado: x.a.estado }, depois: { estado, inicioReal: c.corpo.em, emAparelho: c.corpo.emAparelho } });
    return reler(tx, c);
  }),
  'campo.pausar': (c) => umaVez(c, 'campo.pausar', c.corpo.clientRequestId, async (tx) => {
    const x = await acessoPleno(tx, c, c.params.id, c.corpo.versao);
    const estado = mover(x.a.estado, 'pausar');
    const inicio = instante(c.corpo.em, (await ultimaPausa(tx, x.a.id))?.fim ?? x.a.inicioReal);
    await tx.insert(t.atendimentoPausas).values({ atendimentoId: x.a.id, inicio, motivo: c.corpo.motivo });
    await gravar(tx, x, { estado });
    await auditar(tx, c, { acao: 'transicao', entidade: 'atendimento', entidadeId: x.a.id, resumo: 'Pausou o atendimento', motivo: c.corpo.motivo, antes: { estado: x.a.estado }, depois: { estado, em: c.corpo.em, motivoCorrecao: c.corpo.motivoCorrecao } });
    return reler(tx, c);
  }),
  'campo.retomar': (c) => umaVez(c, 'campo.retomar', c.corpo.clientRequestId, async (tx) => {
    const x = await acessoPleno(tx, c, c.params.id, c.corpo.versao);
    const estado = mover(x.a.estado, 'retomar');
    const p = await ultimaPausa(tx, x.a.id);
    await tx.update(t.atendimentoPausas).set({ fim: instante(c.corpo.em, p!.inicio) }).where(eq(t.atendimentoPausas.id, p!.id));
    await gravar(tx, x, { estado });
    await auditar(tx, c, { acao: 'transicao', entidade: 'atendimento', entidadeId: x.a.id, resumo: 'Retomou o atendimento', motivo: c.corpo.motivoCorrecao, antes: { estado: x.a.estado }, depois: { estado, em: c.corpo.em } });
    return reler(tx, c);
  }),
  'campo.naoRealizado': (c) => umaVez(c, 'campo.naoRealizado', c.corpo.clientRequestId, async (tx) => {
    const x = await acessoPleno(tx, c, c.params.id, c.corpo.versao);
    const estado = mover(x.a.estado, 'nao_realizado');
    await gravar(tx, x, { estado, motivo: c.corpo.motivo });
    const { os } = await lerLinhaAtendimento(tx, x.a.id);
    await notificar(tx, c, { perfis: ['planejamento'] }, { tipo: 'atendimento_nao_realizado', titulo: `Atendimento não realizado: ${numeroOs(os.numero)}`, texto: c.corpo.motivo, link: `/atendimentos/${x.a.id}` });
    await auditar(tx, c, { acao: 'transicao', entidade: 'atendimento', entidadeId: x.a.id, resumo: 'Marcou o atendimento como não realizado', motivo: c.corpo.motivo, antes: { estado: x.a.estado }, depois: { estado } });
    return reler(tx, c);
  }),
  'campo.salvarRegistro': (c) => umaVez(c, 'campo.salvarRegistro', c.corpo.clientRequestId, async (tx) => {
    const x = await acessoPleno(tx, c, c.params.id, c.corpo.versao);
    exigirEstado(x, EM_CURSO);
    const antes = await lerRegistro(tx, x.a.id);
    const registro = await conferirRegistro(tx, x, c.corpo.registro);
    await gravarRegistro(tx, x.a.id, registro, c.usuario.id);
    await gravar(tx, x, {});
    if (canonico(antes) !== canonico(registro)) await auditar(tx, c, { acao: 'alterar', entidade: 'atendimento', entidadeId: x.a.id, resumo: 'Salvou o registro de campo', antes: { registro: antes }, depois: { registro } });
    return reler(tx, c);
  }),
  'campo.concluir': (c) => umaVez(c, 'campo.concluir', c.corpo.clientRequestId, async (tx) => {
    const x = await acessoPleno(tx, c, c.params.id, c.corpo.versao);
    const estado = mover(x.a.estado, 'concluir');
    const { a } = x;
    const registro = await lerRegistro(tx, a.id);
    const anexos = await anexosDoAtendimento(tx, a.id);
    const hash = hashConteudo(registro, anexos);
    const assinaturas = await assinaturasDe(tx, a);
    const valida = (papel: string) => assinaturas.some((s) => s.s.papel === papel && s.s.conteudoSha256 === hash);
    const dispensa = await lerDispensa(tx, a);
    const l = await lerLinhaAtendimento(tx, a.id);
    const [lista] = await saidaCampoLista(tx, c, [l]);
    const checklist = await lerChecklist(tx, a.id);
    const pendencias = pendenciasParaConcluir(registro, { checklist, escopos: lista!.escopos, equipamentosPrevistos: semRepetir(await previstosDaVisita(tx, a)), assinaturaTecnicoValida: valida('tecnico'), clienteResolvido: valida('cliente') || dispensa != null });
    if (pendencias.length) throw new ErroApi('regra_violada', 'Faltam informações para concluir.', { campos: pendencias });
    const terminoReal = instante(c.corpo.em, (await ultimaPausa(tx, a.id))?.fim ?? a.inicioReal, 'O término não pode ser antes do início nem da última pausa.');

    for (const e of registro.executados) await tx.update(t.atendimentoEscopos).set({ executadoRelatorio: e.relatorio, executadoCertificado: e.certificado, executadoLaudo: e.laudo, executadoArt: e.art }).where(and(eq(t.atendimentoEscopos.atendimentoId, a.id), eq(t.atendimentoEscopos.escopoId, e.escopoId)));
    const [endereco] = l.os.enderecoId ? await tx.select().from(t.clienteEnderecos).where(eq(t.clienteEnderecos.id, l.os.enderecoId)) : [];
    const [contato] = l.os.contatoId ? await tx.select().from(t.clienteContatos).where(eq(t.clienteContatos.id, l.os.contatoId)) : [];
    const descricoes = new Map((await tx.select({ id: t.escopos.id, d: t.escopos.descricao }).from(t.escopos).where(emIds(t.escopos.id, lista!.escopos.map((e) => e.id)))).map((e) => [e.id, e.d]));
    // Só entra no retrato a assinatura que vale para este conteúdo.
    const validas = assinaturas.filter((s) => s.s.conteudoSha256 === hash);
    const [aceite] = await tx.select({ texto: t.textosAceite.texto }).from(t.textosAceite).where(eq(t.textosAceite.versao, validas[0]!.s.textoAceiteVersao));
    const conteudo: ConteudoRetrato = {
      revisao: a.revisao, os: numeroOs(l.os.numero), cliente: { razaoSocial: l.cliente.nome, cpfCnpj: l.cliente.cpfCnpj }, endereco: endereco ? saidaEndereco(endereco) : null, contato: contato ? saidaContato(contato) : null,
      responsavel: lista!.responsavel.nome, auxiliares: lista!.auxiliares.map((p) => p.nome), inicioReal: iso(a.inicioReal!), terminoReal: iso(terminoReal), escopos: lista!.escopos.map((e) => ({ codigo: e.codigo, servico: e.servico, descricao: descricoes.get(e.id) ?? null })), registro, checklist,
      fotos: anexos.filter((f) => ['foto', 'checklist', 'avaria'].includes(f.a.finalidade)).map((f) => ({ id: f.a.id, sha256: f.a.sha256, legenda: f.a.legenda })),
      assinaturas: validas.map(({ s, autor, imagem }) => ({ id: s.id, papel: s.papel, nome: s.nome, cargo: s.cargo, documento: s.documento, colhidaPor: autor, emAparelho: iso(s.emAparelho), emServidor: iso(s.emServidor), offline: s.offline, textoAceiteVersao: s.textoAceiteVersao, revisao: s.revisao, sha256: imagem.sha256, ip: s.ip, navegador: s.navegador })),
      dispensaCliente: valida('cliente') ? null : dispensa, textoAceite: aceite!.texto,
    };
    const textoRetrato = JSON.stringify(conteudo);
    await tx.insert(t.retratos).values({ atendimentoId: a.id, revisao: a.revisao, conteudo: textoRetrato, sha256: sha256(textoRetrato), motivoReabertura: a.motivoReabertura, autorId: c.usuario.id });
    await gravar(tx, x, { estado, terminoReal });
    await notificar(tx, c, { perfis: ['planejamento'] }, { tipo: 'atendimento_concluido', titulo: `Atendimento concluído: ${numeroOs(l.os.numero)}`, texto: lista!.escopos.map((e) => e.codigo).join(', '), link: `/atendimentos/${a.id}` });
    await auditar(tx, c, { acao: 'transicao', entidade: 'atendimento', entidadeId: a.id, resumo: `Concluiu o atendimento (revisão ${a.revisao})`, motivo: c.corpo.motivoCorrecao, antes: { estado: a.estado }, depois: { estado, terminoReal: c.corpo.em, retratoSha256: sha256(textoRetrato), executados: registro.executados } });
    return reler(tx, c);
  }),

  'campo.enviarFoto': async (c) => {
    // Antes de gastar tempo com a imagem.
    await acessoCampo(c.db, c, c.params.id);
    return comArquivo(c.arquivos[0]!, (g) => umaVez(c, 'campo.enviarFoto', c.corpo.clientRequestId, async (tx) => {
      const x = await acessoCampo(tx, c, c.params.id, true);
      const comprovante = c.corpo.finalidade === 'comprovante';
      exigirEstado(x, comprovante ? ANTES_DE_CONCLUIR : EM_CURSO, 'Fotos só entram com o atendimento em andamento.');
      const [mesmo] = await consultaAnexos(tx).where(eq(t.anexos.id, c.corpo.id));
      if (mesmo) {
        if (mesmo.a.atendimentoId === x.a.id && mesmo.a.enviadoPor === c.usuario.id && !mesmo.a.removidoEm) return saidaAnexo(mesmo);
        throw regra('Este identificador de foto já foi usado.', 'id');
      }
      if (!comprovante) {
        const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(t.anexos).where(and(eq(t.anexos.atendimentoId, x.a.id), isNull(t.anexos.removidoEm), inArray(t.anexos.finalidade, ['foto', 'checklist', 'avaria'])));
        if (n!.n >= MAX_FOTOS_ATENDIMENTO) throw regra(`O limite é de ${MAX_FOTOS_ATENDIMENTO} fotos por atendimento.`, 'arquivo');
      }
      if (c.corpo.checklistId && !(await lerChecklist(tx, x.a.id)).some((i) => i.id === c.corpo.checklistId)) throw regra('Este item do checklist não é do atendimento.', 'checklistId');
      const { clientRequestId: _r, ...dados } = c.corpo;
      await inserirAnexo(tx, g, { atendimentoId: x.a.id, ...dados, enviadoPor: c.usuario.id });
      await auditar(tx, c, { acao: 'criar', entidade: 'atendimento', entidadeId: x.a.id, resumo: comprovante ? 'Enviou um comprovante' : 'Enviou uma foto', depois: { anexo: dados.id, sha256: g.sha256 } });
      return saidaAnexo((await consultaAnexos(tx).where(eq(t.anexos.id, dados.id)))[0]!);
    }));
  },
  'campo.removerFoto': (c) => transacao(c.db, async (tx) => {
    const x = await acessoCampo(tx, c, c.params.id, true);
    const [f] = await tx.select().from(t.anexos).where(and(eq(t.anexos.id, c.params.anexoId), eq(t.anexos.atendimentoId, x.a.id), inArray(t.anexos.finalidade, ['foto', 'checklist', 'avaria', 'comprovante'])));
    if (!f || (!x.pleno && f.finalidade === 'comprovante' && f.enviadoPor !== c.usuario.id)) throw naoEncontrado();
    if (f.removidoEm) return { ok: true };
    exigirEstado(x, ANTES_DE_CONCLUIR, 'O atendimento já terminou; a foto não pode sair.');
    if (!x.pleno && f.enviadoPor !== c.usuario.id) throw semPermissao('Você só pode remover as fotos que enviou.');
    if (f.finalidade === 'comprovante' && (await tx.select({ id: t.despesas.id }).from(t.despesas).where(eq(t.despesas.comprovanteId, f.id)).limit(1)).length) throw new ErroApi('em_uso', 'Este comprovante está em uma despesa. Tire-o da despesa antes.');
    await tx.update(t.anexos).set({ removidoEm: new Date() }).where(eq(t.anexos.id, f.id));
    const registro = await lerRegistro(tx, x.a.id);
    if (registro.avarias.some((a) => a.anexoIds.includes(f.id))) await gravarRegistro(tx, x.a.id, { ...registro, avarias: registro.avarias.map((a) => ({ ...a, anexoIds: a.anexoIds.filter((i) => i !== f.id) })) }, c.usuario.id);
    await auditar(tx, c, { acao: 'excluir', entidade: 'atendimento', entidadeId: x.a.id, resumo: 'Removeu uma foto', antes: { anexo: f.id, sha256: f.sha256 } });
    return { ok: true };
  }),
  'campo.registrarOcorrencia': (c) => umaVez(c, 'campo.registrarOcorrencia', c.corpo.clientRequestId, async (tx) => {
    const x = await acessoPleno(tx, c, c.params.id);
    exigirEstado(x, ANTES_DE_CONCLUIR);
    const [o] = await tx.insert(t.ocorrencias).values({ atendimentoId: x.a.id, tipo: c.corpo.tipo, texto: c.corpo.texto, em: instante(c.corpo.em), autorId: c.usuario.id }).returning();
    const { os } = await lerLinhaAtendimento(tx, x.a.id);
    await notificar(tx, c, { perfis: ['planejamento'] }, { tipo: 'ocorrencia', titulo: `${ROTULO_OCORRENCIA[o!.tipo]}: ${numeroOs(os.numero)}`, texto: o!.texto.slice(0, 300), link: `/atendimentos/${x.a.id}` });
    await auditar(tx, c, { acao: 'criar', entidade: 'atendimento', entidadeId: x.a.id, resumo: 'Registrou uma ocorrência', depois: { tipo: o!.tipo, texto: o!.texto, em: c.corpo.em } });
    return { id: o!.id, tipo: o!.tipo, texto: o!.texto, em: iso(o!.em), autor: c.usuario.nome };
  }),
  'campo.salvarApontamento': (c) => umaVez(c, 'campo.salvarApontamento', c.corpo.clientRequestId, async (tx) => {
    const x = await acessoCampo(tx, c, c.params.id, true);
    const { clientRequestId: _r, ...corpo } = c.corpo;
    if (!x.pleno) {
      if (corpo.profissionalId !== c.usuario.profissionalId) throw semPermissao('Você só registra as próprias horas.');
      // O auxiliar não mexe em km e despesas: o que o responsável lançou para ele fica como está.
      const atual = (await lerApontamentos(tx, x.a.id, corpo.profissionalId))[0]!;
      if (corpo.deslocamentos.some((d) => !atual.deslocamentos.some((o) => o.id === d.id)) || corpo.despesas.some((d) => !atual.despesas.some((o) => o.id === d.id))) throw semPermissao('Km e despesas são lançados pelo responsável.');
      corpo.deslocamentos = atual.deslocamentos;
      corpo.despesas = atual.despesas.map(({ situacao: _s, motivoRecusa: _m, ...d }) => d);
    }
    exigirEstado(x, ANTES_DE_CONCLUIR, 'O atendimento já terminou. Peça a correção ao Planejamento.');
    const { saida, mudou } = await salvarApontamento(tx, x.a.id, corpo);
    if (mudou) await auditar(tx, c, { acao: 'alterar', entidade: 'atendimento', entidadeId: x.a.id, resumo: `Apontou horas, km ou despesas de ${saida.profissional.nome}`, ...mudou });
    return saida;
  }),
  'campo.assinar': async (c) => {
    await acessoCampo(c.db, c, c.params.id);
    const conteudo = Buffer.from(c.corpo.imagemPng.slice('data:image/png;base64,'.length), 'base64');
    return comArquivo({ conteudo, nome: `assinatura-${c.corpo.papel}.png`, tipo: 'image/png' }, (g) => umaVez(c, 'campo.assinar', c.corpo.clientRequestId, async (tx) => {
      const x = await acessoPleno(tx, c, c.params.id, c.corpo.versao);
      exigirEstado(x, EM_CURSO);
      const d = c.corpo;
      if (!(await tx.select({ v: t.textosAceite.versao }).from(t.textosAceite).where(eq(t.textosAceite.versao, d.textoAceiteVersao))).length) throw regra('Texto de aceite desconhecido.', 'textoAceiteVersao');
      const hash = hashConteudo(await lerRegistro(tx, x.a.id), await anexosDoAtendimento(tx, x.a.id));
      await substituirAssinatura(tx, x, d.papel);
      const anexoId = await inserirAnexo(tx, g, { atendimentoId: x.a.id, finalidade: 'assinatura', enviadoPor: c.usuario.id });
      await tx.insert(t.assinaturas).values({
        atendimentoId: x.a.id, revisao: x.a.revisao, papel: d.papel, nome: d.nome, cargo: d.cargo, documento: d.documento, anexoId, colhidaPor: c.usuario.id, emAparelho: new Date(d.emAparelho), offline: d.offline, textoAceiteVersao: d.textoAceiteVersao, conteudoSha256: hash, ip: c.req.ip, navegador: navegador(c.req),
      });
      if (d.papel === 'cliente' && x.a.dispensaTipo) await tx.update(A).set({ dispensaTipo: null, dispensaObservacao: null, dispensaEm: null, dispensaPor: null }).where(eq(A.id, x.a.id));
      await auditar(tx, c, { acao: 'criar', entidade: 'atendimento', entidadeId: x.a.id, resumo: d.papel === 'cliente' ? 'Colheu a assinatura do cliente' : 'Colheu a assinatura do técnico', depois: { papel: d.papel, offline: d.offline, revisao: x.a.revisao, conteudoSha256: hash } });
      return reler(tx, c);
    }));
  },
  'campo.dispensarAssinatura': (c) => umaVez(c, 'campo.dispensarAssinatura', c.corpo.clientRequestId, async (tx) => {
    const x = await acessoPleno(tx, c, c.params.id, c.corpo.versao);
    exigirEstado(x, EM_CURSO);
    await substituirAssinatura(tx, x, 'cliente');
    await tx.update(A).set({ dispensaTipo: c.corpo.tipo, dispensaObservacao: c.corpo.observacao, dispensaEm: new Date(), dispensaPor: c.usuario.id }).where(eq(A.id, x.a.id));
    await auditar(tx, c, { acao: 'alterar', entidade: 'atendimento', entidadeId: x.a.id, resumo: 'Registrou a falta de assinatura do cliente', motivo: c.corpo.observacao, depois: { tipo: c.corpo.tipo } });
    return reler(tx, c);
  }),
} satisfies Manipuladores;

const substituirAssinatura = (tx: Db, x: AcessoCampo, papel: 'tecnico' | 'cliente') => tx.update(t.assinaturas).set({ substituidaEm: new Date() }).where(and(eq(t.assinaturas.atendimentoId, x.a.id), eq(t.assinaturas.revisao, x.a.revisao), eq(t.assinaturas.papel, papel), isNull(t.assinaturas.substituidaEm)));
