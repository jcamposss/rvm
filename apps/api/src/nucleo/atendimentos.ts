import {
  acharConflitos, type AtendimentoLista, type Assinatura, type Atendimento, type Aviso, type CampoAtendimento, type CampoLista, type ConteudoRetrato, type Data, type Dispensa, equipamentosDaVisita, type Execucao, formatarData, hojeSP, montarUrl, numeroOs, type Reserva, type RegistroCampo, registroVazio, type Retrato,
} from '@rrvm/shared';
import { and, asc, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { Alcance } from '@rrvm/shared';
import { agrupar, dataEntre, emIds, exigirVersao, iso, isoOuNull, type Quem, semPermissao, tem, totalLinhas } from './comum.ts';
import { hashConteudoAssinado } from '../db/conteudo-assinado.ts';
import { consultaAnexos, type LinhaAnexo, saidaAnexo } from './arquivos.ts';
import { lerApontamentos } from './apontamentos.ts';
import { MOTIVO_RESTRITO, veSensivel } from './documentos.ts';
import { cadastroDasLinhas, previstosDaVisita, semRepetir } from './equipamentos.ts';
import { assinaturaPendente, previstoDe } from './escopos.ts';
import { saidaContato, saidaEndereco, saidaEquipamento } from '../rotas/cadastros.ts';

export const A = t.atendimentos;
export type LinhaAtendimentoBanco = typeof t.atendimentos.$inferSelect;
export const consultaAtendimentos = (tx: Db) => tx.select({
  a: A, os: { id: t.ordensServico.id, numero: t.ordensServico.numero, contatoId: t.ordensServico.contatoId, enderecoId: t.ordensServico.enderecoId }, cliente: { id: t.clientes.id, nome: t.clientes.razaoSocial, cpfCnpj: t.clientes.cpfCnpj }, veiculo: { id: t.veiculos.id, nome: t.veiculos.descricao },
  pendente: assinaturaPendente, total: totalLinhas,
}).from(A).innerJoin(t.ordensServico, eq(t.ordensServico.id, A.osId)).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId)).leftJoin(t.veiculos, eq(t.veiculos.id, A.veiculoId));
export type LinhaAtendimento = Omit<Awaited<ReturnType<typeof consultaAtendimentos>>[number], 'total'>;

const ABERTOS = ['agendado', 'encaminhado', 'em_andamento', 'pausado'] as const;
const aberto = (a: Pick<LinhaAtendimentoBanco, 'estado'>) => (ABERTOS as readonly string[]).includes(a.estado);

/** Atendimentos abertos que tocam o período, com equipe, no formato de acharConflitos. */
export async function reservas(tx: Db, de: Data, ate: Data, filtro: { profissionais: string[]; veiculos: string[] }): Promise<(Reserva & { os: string; nomes: Map<string, string>; veiculo: string | null })[]> {
  const linhas = await tx.select({ a: { id: A.id, estado: A.estado, dataInicio: A.dataInicio, dataFim: A.dataFim, horaInicio: A.horaInicio, horaFim: A.horaFim, veiculoId: A.veiculoId }, numero: t.ordensServico.numero, veiculo: t.veiculos.descricao }).from(A)
    .innerJoin(t.ordensServico, eq(t.ordensServico.id, A.osId)).leftJoin(t.veiculos, eq(t.veiculos.id, A.veiculoId))
    .where(and(inArray(A.estado, [...ABERTOS]), sql`${A.dataInicio} <= ${ate}::date`, sql`${A.dataFim} >= ${de}::date`,
      sql`(${emIds(A.veiculoId, filtro.veiculos)} or exists (select 1 from atendimento_equipe q where q.atendimento_id = ${A.id} and ${emIds(sql`q.profissional_id`, filtro.profissionais)}))`));
  const equipe = agrupar(linhas.length ? await tx.select({ at: t.atendimentoEquipe.atendimentoId, id: t.profissionais.id, nome: t.profissionais.nome }).from(t.atendimentoEquipe).innerJoin(t.profissionais, eq(t.profissionais.id, t.atendimentoEquipe.profissionalId)).where(emIds(t.atendimentoEquipe.atendimentoId, linhas.map((l) => l.a.id))) : [], (x) => x.at);
  return linhas.map(({ a, numero, veiculo }) => ({ ...a, profissionalIds: (equipe.get(a.id) ?? []).map((x) => x.id), os: numeroOs(numero), nomes: new Map((equipe.get(a.id) ?? []).map((x) => [x.id, x.nome])), veiculo }));
}
export async function conflitosDe(tx: Db, novo: Reserva): Promise<{ atendimentoId: string; texto: string }[]> {
  const existentes = await reservas(tx, novo.dataInicio, novo.dataFim, { profissionais: novo.profissionalIds, veiculos: novo.veiculoId ? [novo.veiculoId] : [] });
  return acharConflitos(novo, existentes).map((c) => {
    const x = existentes.find((r) => r.id === c.atendimentoId)!;
    const quem = [...c.profissionalIds.map((p) => x.nomes.get(p)!), ...(c.veiculoId ? [x.veiculo!] : [])].join(', ');
    const horas = x.horaInicio && x.horaFim ? `, ${x.horaInicio} às ${x.horaFim}` : '';
    return { atendimentoId: c.atendimentoId, texto: `${quem}: ${x.os}, ${formatarData(x.dataInicio)}${x.dataFim === x.dataInicio ? '' : ` a ${formatarData(x.dataFim)}`}${horas}` };
  });
}

export async function saidaAtendimentos(tx: Db, linhas: LinhaAtendimento[], comConflitos = true): Promise<AtendimentoLista[]> {
  const ids = linhas.map((l) => l.a.id);
  if (!ids.length) return [];
  const escopos = agrupar(await tx.select({ at: t.atendimentoEscopos.atendimentoId, id: t.escopos.id, codigo: t.escopos.codigo, servico: t.servicos.nome, material: t.escopos.material }).from(t.atendimentoEscopos)
    .innerJoin(t.escopos, eq(t.escopos.id, t.atendimentoEscopos.escopoId)).innerJoin(t.servicos, eq(t.servicos.id, t.escopos.servicoId)).where(emIds(t.atendimentoEscopos.atendimentoId, ids)).orderBy(t.escopos.codigo, t.escopos.id), (x) => x.at);
  const equipe = agrupar(await tx.select({ at: t.atendimentoEquipe.atendimentoId, papel: t.atendimentoEquipe.papel, id: t.profissionais.id, nome: t.profissionais.nome }).from(t.atendimentoEquipe)
    .innerJoin(t.profissionais, eq(t.profissionais.id, t.atendimentoEquipe.profissionalId)).where(emIds(t.atendimentoEquipe.atendimentoId, ids)).orderBy(t.profissionais.nome), (x) => x.at);
  const reserva = (a: LinhaAtendimentoBanco): Reserva => ({ id: a.id, estado: a.estado, dataInicio: a.dataInicio, dataFim: a.dataFim, horaInicio: a.horaInicio, horaFim: a.horaFim, veiculoId: a.veiculoId, profissionalIds: (equipe.get(a.id) ?? []).map((x) => x.id) });
  const abertas = linhas.filter((l) => aberto(l.a)).map((l) => reserva(l.a));
  const emConflito = new Set<string>();
  if (comConflitos && abertas.length) {
    const min = abertas.reduce((m, r) => (r.dataInicio < m ? r.dataInicio : m), abertas[0]!.dataInicio);
    const max = abertas.reduce((m, r) => (r.dataFim > m ? r.dataFim : m), abertas[0]!.dataFim);
    const outras = await reservas(tx, min, max, { profissionais: abertas.flatMap((r) => r.profissionalIds), veiculos: abertas.flatMap((r) => r.veiculoId ?? []) });
    // Por recurso, para não comparar todos com todos.
    const porRecurso = new Map<string, Reserva[]>();
    for (const r of outras) for (const k of [...r.profissionalIds, ...(r.veiculoId ? [r.veiculoId] : [])]) porRecurso.set(k, [...(porRecurso.get(k) ?? []), r]);
    for (const r of abertas) if ([...r.profissionalIds, ...(r.veiculoId ? [r.veiculoId] : [])].some((k) => acharConflitos(r, porRecurso.get(k) ?? []).length)) emConflito.add(r.id);
  }
  const hoje = hojeSP();
  return linhas.map(({ a, os, cliente, veiculo, pendente }) => {
    const pessoas = equipe.get(a.id) ?? [];
    const responsavel = pessoas.find((p) => p.papel === 'responsavel')!;
    const seus = escopos.get(a.id) ?? [];
    const avisos: Aviso[] = [];
    if ((a.estado === 'agendado' || a.estado === 'encaminhado') && a.dataInicio < hoje) avisos.push({ codigo: 'atrasado', mensagem: 'A data planejada já passou.' });
    if (emConflito.has(a.id)) avisos.push({ codigo: 'conflito_agenda', mensagem: 'Técnico ou veículo em outro atendimento no mesmo período.' });
    if ((a.estado === 'agendado' || a.estado === 'encaminhado') && seus.some((e) => e.material === 'aguardando_material' || e.material === 'aguardando_cliente')) avisos.push({ codigo: 'material_pendente', mensagem: 'O material ainda não chegou.' });
    if (pendente) avisos.push({ codigo: 'assinatura_pendente', mensagem: 'Falta a assinatura do cliente.' });
    return {
      id: a.id, os: { id: os.id, numero: numeroOs(os.numero) }, cliente: { id: cliente.id, nome: cliente.nome }, escopos: seus.map((e) => ({ id: e.id, codigo: e.codigo, servico: e.servico })), estado: a.estado, responsavel: { id: responsavel.id, nome: responsavel.nome },
      auxiliares: pessoas.filter((p) => p.papel === 'auxiliar').map((p) => ({ id: p.id, nome: p.nome })), veiculo, dataInicio: a.dataInicio, dataFim: a.dataFim, horaInicio: a.horaInicio, horaFim: a.horaFim,
      inicioReal: isoOuNull(a.inicioReal), terminoReal: isoOuNull(a.terminoReal), importado: a.importado, assinaturaPendente: pendente, avisos, versao: a.versao,
    };
  });
}
export async function lerLinhaAtendimento(tx: Db, id: string): Promise<LinhaAtendimento> {
  const [l] = await consultaAtendimentos(tx).where(eq(A.id, id));
  if (!l) throw naoEncontrado();
  return l;
}

/* ---------- Execução ---------- */
const FOTOS = ['foto', 'checklist', 'avaria'];
export async function lerRegistro(tx: Db, id: string): Promise<RegistroCampo> {
  const [r] = await tx.select({ r: t.registrosCampo.registro }).from(t.registrosCampo).where(eq(t.registrosCampo.atendimentoId, id));
  return r ? { ...registroVazio(), ...r.r } : registroVazio();
}
export const anexosDoAtendimento = (tx: Db, id: string): Promise<LinhaAnexo[]> => consultaAnexos(tx).where(and(eq(t.anexos.atendimentoId, id), isNull(t.anexos.removidoEm), ne(t.anexos.finalidade, 'assinatura'))).orderBy(asc(t.anexos.criadoEm), t.anexos.id);
/** O que a assinatura cobre: registro e fotos desta revisão. Horas, km, despesas e comprovantes ficam fora. */
export const hashConteudo = (registro: RegistroCampo, anexos: LinhaAnexo[]): string => hashConteudoAssinado(registro, anexos.filter((x) => FOTOS.includes(x.a.finalidade)).map((x) => x.a));
export type LinhaAssinatura = { s: typeof t.assinaturas.$inferSelect; autor: string; imagem: { sha256: string; caminho: string } };
export const assinaturasDe = (tx: Db, a: Pick<LinhaAtendimentoBanco, 'id' | 'revisao'>): Promise<LinhaAssinatura[]> => tx.select({ s: t.assinaturas, autor: t.usuarios.nome, imagem: { sha256: t.anexos.sha256, caminho: t.anexos.caminho } }).from(t.assinaturas)
  .innerJoin(t.usuarios, eq(t.usuarios.id, t.assinaturas.colhidaPor)).innerJoin(t.anexos, eq(t.anexos.id, t.assinaturas.anexoId)).where(and(eq(t.assinaturas.atendimentoId, a.id), eq(t.assinaturas.revisao, a.revisao), isNull(t.assinaturas.substituidaEm))).orderBy(desc(t.assinaturas.papel));
export const saidaAssinatura = ({ s, autor }: LinhaAssinatura, hash: string): Assinatura => ({
  id: s.id, papel: s.papel, nome: s.nome, cargo: s.cargo, documento: s.documento, url: montarUrl('anexos.baixar', { id: s.anexoId }), colhidaPor: autor, emAparelho: iso(s.emAparelho), emServidor: iso(s.emServidor), offline: s.offline, textoAceiteVersao: s.textoAceiteVersao, valida: s.conteudoSha256 === hash, revisao: s.revisao,
});
export async function lerDispensa(tx: Db, a: LinhaAtendimentoBanco): Promise<Dispensa | null> {
  if (!a.dispensaTipo) return null;
  const [u] = a.dispensaPor ? await tx.select({ nome: t.usuarios.nome }).from(t.usuarios).where(eq(t.usuarios.id, a.dispensaPor)) : [];
  return { tipo: a.dispensaTipo, observacao: a.dispensaObservacao!, em: iso(a.dispensaEm!), autor: u?.nome ?? 'Sistema' };
}
export const lerChecklist = async (tx: Db, id: string): Promise<Execucao['checklist']> => (await tx.select({ id: t.atendimentoChecklist.id, escopoId: t.atendimentoChecklist.escopoId, texto: t.atendimentoChecklist.texto, obrigatoria: t.atendimentoChecklist.obrigatoria }).from(t.atendimentoChecklist)
  .innerJoin(t.escopos, eq(t.escopos.id, t.atendimentoChecklist.escopoId)).where(eq(t.atendimentoChecklist.atendimentoId, id)).orderBy(t.escopos.codigo, t.escopos.id, asc(t.atendimentoChecklist.ordem)));
async function execucao(tx: Db, a: LinhaAtendimentoBanco, anexos: LinhaAnexo[], comComprovantes: (x: LinhaAnexo) => boolean): Promise<Execucao> {
  const registro = await lerRegistro(tx, a.id);
  const hash = hashConteudo(registro, anexos);
  const pausas = await tx.select().from(t.atendimentoPausas).where(eq(t.atendimentoPausas.atendimentoId, a.id)).orderBy(asc(t.atendimentoPausas.inicio));
  const ocorrencias = await tx.select({ o: t.ocorrencias, autor: t.usuarios.nome }).from(t.ocorrencias).innerJoin(t.usuarios, eq(t.usuarios.id, t.ocorrencias.autorId)).where(eq(t.ocorrencias.atendimentoId, a.id)).orderBy(asc(t.ocorrencias.em));
  return {
    registro, checklist: await lerChecklist(tx, a.id), ocorrencias: ocorrencias.map(({ o, autor }) => ({ id: o.id, tipo: o.tipo, texto: o.texto, em: iso(o.em), autor })), pausas: pausas.map((p) => ({ inicio: iso(p.inicio), fim: isoOuNull(p.fim), motivo: p.motivo })),
    fotos: anexos.filter((x) => FOTOS.includes(x.a.finalidade) || (x.a.finalidade === 'comprovante' && comComprovantes(x))).map(saidaAnexo), assinaturas: (await assinaturasDe(tx, a)).map((s) => saidaAssinatura(s, hash)), dispensaCliente: await lerDispensa(tx, a),
    revisao: a.revisao, retratos: await lerRetratos(tx, a.id),
  };
}
const saidaRetrato = (r: Omit<typeof t.retratos.$inferSelect, 'conteudo'>, autor: string): Retrato => ({ revisao: r.revisao, sha256: r.sha256, criadoEm: iso(r.criadoEm), autor, motivoReabertura: r.motivoReabertura });
async function lerRetratos(tx: Db, id: string): Promise<Retrato[]> {
  const R = t.retratos;
  return (await tx.select({ r: { id: R.id, atendimentoId: R.atendimentoId, revisao: R.revisao, sha256: R.sha256, motivoReabertura: R.motivoReabertura, autorId: R.autorId, criadoEm: R.criadoEm }, autor: t.usuarios.nome }).from(R).innerJoin(t.usuarios, eq(t.usuarios.id, R.autorId)).where(eq(R.atendimentoId, id)).orderBy(desc(R.revisao))).map((x) => saidaRetrato(x.r, x.autor));
}
/** revisao ausente = a última. */
export async function lerRetratoCompleto(tx: Db, id: string, revisao?: number): Promise<(Retrato & { conteudo: ConteudoRetrato }) | null> {
  const [x] = await tx.select({ r: t.retratos, autor: t.usuarios.nome }).from(t.retratos).innerJoin(t.usuarios, eq(t.usuarios.id, t.retratos.autorId)).where(and(eq(t.retratos.atendimentoId, id), revisao === undefined ? undefined : eq(t.retratos.revisao, Math.min(revisao, 1e6)))).orderBy(desc(t.retratos.revisao)).limit(1);
  return x ? { ...saidaRetrato(x.r, x.autor), conteudo: JSON.parse(x.r.conteudo) as ConteudoRetrato } : null;
}
export async function lerAtendimento(tx: Db, q: Quem, id: string): Promise<Atendimento> {
  const l = await lerLinhaAtendimento(tx, id);
  const [lista] = await saidaAtendimentos(tx, [l]);
  const anexos = await anexosDoAtendimento(tx, id);
  const valores = tem(q, 'apontamentos:ler');
  const vias = anexos.filter((x) => x.a.finalidade === 'via_assinada');
  const conflitos = aberto(l.a) ? await conflitosDe(tx, { ...l.a, profissionalIds: [lista!.responsavel.id, ...lista!.auxiliares.map((x) => x.id)] }) : [];
  const feito = await execucao(tx, l.a, anexos, () => valores);
  const equipamentos = equipamentosDaVisita(feito.registro, semRepetir(await previstosDaVisita(tx, l.a)));
  const cadastro = await cadastroDasLinhas(tx, l.cliente.id, equipamentos);
  return {
    ...lista!, ...feito, equipamentos: equipamentos.map((x) => ({ ...x, cadastroId: cadastro.get(x.id) ?? null })), observacao: l.a.observacao, motivo: l.a.motivo, conflitos, ...(valores && { apontamentos: await lerApontamentos(tx, id) }),
    viaAssinada: vias.length ? saidaAnexo(vias.at(-1)!) : null, outrosAnexos: anexos.filter((x) => x.a.finalidade === 'outro').map(saidaAnexo),
  };
}

/* ---------- Campo ---------- */
export type AcessoCampo = { a: LinhaAtendimentoBanco; papel: 'responsavel' | 'auxiliar' | null; /** Responsável, ou perfil com acesso geral. */ pleno: boolean };
/** Técnico só alcança o que já foi encaminhado e em que está na equipe; o resto é 404. */
export async function acessoCampo(tx: Db, q: Quem & { alcance: Alcance }, id: string, travar = false): Promise<AcessoCampo> {
  const consulta = tx.select().from(A).where(eq(A.id, id));
  const [a] = await (travar ? consulta.for('update') : consulta);
  if (!a) throw naoEncontrado();
  const [membro] = q.usuario.profissionalId ? await tx.select({ papel: t.atendimentoEquipe.papel }).from(t.atendimentoEquipe).where(and(eq(t.atendimentoEquipe.atendimentoId, id), eq(t.atendimentoEquipe.profissionalId, q.usuario.profissionalId))) : [];
  if (q.alcance === 'proprios' && (!membro || a.estado === 'agendado' || a.estado === 'cancelado')) throw naoEncontrado();
  return { a, papel: membro?.papel ?? null, pleno: q.alcance !== 'proprios' || membro?.papel === 'responsavel' };
}
export async function acessoPleno(tx: Db, q: Quem & { alcance: Alcance }, id: string, versao?: number): Promise<AcessoCampo> {
  const x = await acessoCampo(tx, q, id, true);
  if (!x.pleno) throw semPermissao('Só o responsável pelo atendimento pode fazer isto.');
  if (versao !== undefined) await exigirVersao(x.a.versao, versao, () => lerCampo(tx, q, x));
  return x;
}
export async function saidaCampoLista(tx: Db, q: Quem, linhas: LinhaAtendimento[]): Promise<CampoLista[]> {
  const lista = await saidaAtendimentos(tx, linhas, false);
  const enderecos = linhas.flatMap((l) => l.os.enderecoId ?? []);
  const cidades = new Map((enderecos.length ? await tx.select({ id: t.clienteEnderecos.id, cidade: t.clienteEnderecos.cidade, uf: t.clienteEnderecos.uf }).from(t.clienteEnderecos).where(emIds(t.clienteEnderecos.id, enderecos)) : []).map((e) => [e.id, `${e.cidade}/${e.uf}`]));
  return lista.map(({ importado: _i, ...a }, i) => ({
    ...a, cidade: (linhas[i]!.os.enderecoId && cidades.get(linhas[i]!.os.enderecoId!)) || null,
    papel: q.usuario.profissionalId == null ? null : a.responsavel.id === q.usuario.profissionalId ? 'responsavel' : a.auxiliares.some((x) => x.id === q.usuario.profissionalId) ? 'auxiliar' : null,
  }));
}
export async function lerCampo(tx: Db, q: Quem, acesso: Pick<AcessoCampo, 'a'>): Promise<CampoAtendimento> {
  const id = acesso.a.id;
  const l = await lerLinhaAtendimento(tx, id);
  const [lista] = await saidaCampoLista(tx, q, [l]);
  const anexos = await anexosDoAtendimento(tx, id);
  // Horas, km, despesas e comprovantes: quem lê apontamentos ou o responsável vê todos; o auxiliar, os próprios; os demais perfis, nenhum.
  const verApontamentos = tem(q, 'apontamentos:ler') || lista!.papel === 'responsavel' ? 'todos' : lista!.papel === 'auxiliar' ? 'proprios' : 'nenhum';
  const [endereco] = l.os.enderecoId ? await tx.select().from(t.clienteEnderecos).where(eq(t.clienteEnderecos.id, l.os.enderecoId)) : [];
  const [contato] = l.os.contatoId ? await tx.select().from(t.clienteContatos).where(eq(t.clienteContatos.id, l.os.contatoId)) : [];
  const equipamentos = await tx.select().from(t.equipamentos).where(and(eq(t.equipamentos.clienteId, l.cliente.id), t.equipamentos.ativo)).orderBy(t.equipamentos.busca).limit(1000);
  const veiculos = await tx.select({ id: t.veiculos.id, nome: t.veiculos.descricao }).from(t.veiculos).where(eq(t.veiculos.ativo, true)).orderBy(t.veiculos.descricao);
  const escopos = await tx.select({ e: t.escopos, servico: t.servicos.nome }).from(t.atendimentoEscopos).innerJoin(t.escopos, eq(t.escopos.id, t.atendimentoEscopos.escopoId)).innerJoin(t.servicos, eq(t.servicos.id, t.escopos.servicoId)).where(eq(t.atendimentoEscopos.atendimentoId, id)).orderBy(t.escopos.codigo, t.escopos.id);
  const previstos = await previstosDaVisita(tx, l.a);
  const documentos = await tx.select({ d: t.documentos, codigo: t.escopos.codigo, p: t.documentoPendencias, autor: t.usuarios.nome }).from(t.documentos).innerJoin(t.escopos, eq(t.escopos.id, t.documentos.escopoId))
    .leftJoin(t.documentoPendencias, and(eq(t.documentoPendencias.documentoId, t.documentos.id), isNull(t.documentoPendencias.resolvidaEm))).leftJoin(t.usuarios, eq(t.usuarios.id, t.documentoPendencias.autorId)).where(and(eq(t.documentos.atendimentoId, id), ne(t.documentos.estado, 'cancelado'))).orderBy(asc(t.documentos.criadoEm));
  // Quem corrige precisa ler o motivo; os demais, só se veem documento sensível.
  const corrige = lista!.papel === 'responsavel' || veSensivel(q);
  const [aceite] = await tx.select({ versao: t.textosAceite.versao, texto: t.textosAceite.texto }).from(t.configuracoes).innerJoin(t.textosAceite, eq(t.textosAceite.versao, t.configuracoes.textoAceiteVersao));
  return {
    ...lista!, ...(await execucao(tx, l.a, anexos, (x) => verApontamentos === 'todos' || (verApontamentos === 'proprios' && x.a.enviadoPor === q.usuario.id))), observacao: l.a.observacao, endereco: endereco ? saidaEndereco(endereco) : null, contato: contato ? saidaContato(contato) : null, equipamentosCliente: equipamentos.map(saidaEquipamento), veiculos,
    detalhesEscopos: escopos.map(({ e, servico }) => ({ id: e.id, codigo: e.codigo, servico, descricao: e.descricao, previsto: previstoDe(e), materiais: e.materiais, ferramentas: e.ferramentas, epis: e.epis, instrumentos: e.instrumentos, material: e.material, equipamentos: previstos.get(e.id) ?? [] })),
    apontamentos: verApontamentos === 'nenhum' ? [] : await lerApontamentos(tx, id, verApontamentos === 'todos' ? undefined : q.usuario.profissionalId),
    documentos: documentos.map(({ d, codigo, p, autor }) => ({ id: d.id, tipo: d.tipo, numero: d.sensivel ? null : d.numero, titulo: d.sensivel ? null : d.titulo, quantidade: d.quantidade, estado: d.estado, versao: d.versao, escopo: { id: d.escopoId, codigo }, pendencia: p ? { motivo: d.sensivel && !corrige ? MOTIVO_RESTRITO : p.motivo, destino: p.destino, abertaEm: iso(p.abertaEm), autor: autor! } : null })),
    textoAceite: aceite!,
  };
}
export const periodoSobrepoe = (de?: Data, ate?: Data) => and(dataEntre(A.dataFim, de, undefined), dataEntre(A.dataInicio, undefined, ate));
