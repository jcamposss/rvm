import { formatarDataHora, hojeSP, mesDe, normalizarCodigo, numeroOs, type PainelInicial, ROTULO_ENTIDADE, ROTULO_ESTADO_ATENDIMENTO, type RegistroAuditoria, type ResultadoBusca } from '@rrvm/shared';
import { alcance } from '@rrvm/shared';
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import { config } from '../config.ts';
import { type Db, verificarBanco } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import type { Contexto, Manipuladores } from '../http/registrar.ts';
import { enquantoNaoMuda } from '../nucleo/cache.ts';
import { A, consultaAtendimentos, periodoSobrepoe, saidaAtendimentos, saidaCampoLista } from '../nucleo/atendimentos.ts';
import { type Corte, escaparLike, instanteEntre, iso, motivoCitaValor, paginar, type Quem, responderCsv, tem, totalLinhas, transacao, TUDO } from '../nucleo/comum.ts';
import { documentosOcultos } from '../nucleo/documentos.ts';
import { assinaturaPendente, buscaEscopo, C, contarEscopos, E, numeroOsDaBusca } from '../nucleo/escopos.ts';
import { painelDoMes, porFaixa } from '../nucleo/indicadores.ts';
import { buscaCliente } from './cadastros.ts';
import { ETAPAS, naFila } from './suporte.ts';

const contar = (cond?: unknown) => (cond ? sql<number>`(count(*) filter (where ${cond}))::int` : sql<number>`count(*)::int`);
const meu = (profissionalId: string) => sql`exists (select 1 from atendimento_equipe q where q.atendimento_id = ${A.id} and q.profissional_id = ${profissionalId})`;

async function painel(db: Db, q: Quem): Promise<PainelInicial> {
  const hoje = hojeSP();
  const mes = mesDe(hoje);
  const saida: PainelInicial = { hoje };
  if (tem(q, 'precos:ler')) {
    const P = t.propostas;
    const noMes = and(eq(P.estado, 'aprovada'), instanteEntre(P.decididaEm, `${mes}-01`, hoje));
    const [p] = await db.select({ rascunhos: contar(eq(P.estado, 'rascunho')), enviadas: contar(eq(P.estado, 'enviada')), vencidas: contar(and(eq(P.estado, 'enviada'), sql`${P.validade} < ${hoje}::date`)), aprovadasNoMes: contar(noMes), valor: sql`coalesce(sum(${P.totalCentavos}) filter (where ${noMes}), 0)`.mapWith(Number) }).from(P);
    const [meta] = await db.select({ v: t.metasVendas.valorCentavos }).from(t.metasVendas).where(eq(t.metasVendas.mes, mes));
    const { valor, ...resto } = p!;
    saida.comercial = { ...resto, valorAprovadoNoMesCentavos: valor, metaDoMesCentavos: meta?.v ?? null };
  }
  if (tem(q, 'agenda:ler')) {
    const deHoje = await consultaAtendimentos(db).where(and(inArray(A.estado, ['agendado', 'encaminhado', 'em_andamento', 'pausado', 'concluido']), periodoSobrepoe(hoje, hoje))).orderBy(asc(A.dataInicio), sql`${A.horaInicio} asc nulls first`, A.id).limit(50);
    const recentes = await db.select({ o: t.ocorrencias, autor: t.usuarios.nome, numero: t.ordensServico.numero }).from(t.ocorrencias).innerJoin(t.usuarios, eq(t.usuarios.id, t.ocorrencias.autorId)).innerJoin(A, eq(A.id, t.ocorrencias.atendimentoId)).innerJoin(t.ordensServico, eq(t.ordensServico.id, A.osId)).orderBy(desc(t.ocorrencias.em)).limit(5);
    const [pend] = await db.select({ n: contar() }).from(A).where(assinaturaPendente);
    saida.planejamento = {
      contagem: await enquantoNaoMuda(db, 'painel:contagem', () => contarEscopos(db, { incluirFuturos: false, campoData: 'dataEnvioEscopo' })), atendimentosHoje: await saidaAtendimentos(db, deHoje), assinaturasPendentes: pend!.n,
      ocorrenciasRecentes: recentes.map(({ o, autor, numero }) => ({ id: o.id, tipo: o.tipo, texto: o.texto, em: iso(o.em), autor, atendimentoId: o.atendimentoId, os: numeroOs(numero) })),
    };
  }
  if (q.usuario.profissionalId) {
    const abertos = and(inArray(A.estado, ['encaminhado', 'em_andamento', 'pausado']), meu(q.usuario.profissionalId));
    // Hoje inclui o atrasado e o que ficou aberto: é o que a pessoa precisa resolver.
    const deHoje = await consultaAtendimentos(db).where(and(abertos, sql`${A.dataInicio} <= ${hoje}::date`)).orderBy(asc(A.dataInicio), sql`${A.horaInicio} asc nulls first`, A.id).limit(50);
    const [prox] = await db.select({ n: contar() }).from(A).where(and(abertos, sql`${A.dataInicio} > ${hoje}::date`));
    saida.campo = { hoje: await saidaCampoLista(db, q, deHoje), proximos: prox!.n };
  }
  if (tem(q, 'documentos:ler')) {
    const D = t.documentos;
    const [d] = await db.select({ aguardandoRevisao: contar(eq(D.estado, 'aguardando_revisao')), emRevisao: contar(eq(D.estado, 'em_revisao')), pendentes: contar(eq(D.estado, 'pendente')) }).from(D);
    const [e] = await enquantoNaoMuda(db, 'painel:suporte', async () => db.select({ aEnviarCliente: contar(ETAPAS.a_enviar_cliente), aEnviarControladoria: contar(ETAPAS.a_enviar_controladoria) }).from(E).innerJoin(C, eq(C.escopoId, E.id)).where(naFila));
    saida.suporte = { ...d!, ...e! };
  }
  if (tem(q, 'notas:ler')) {
    const [f] = await enquantoNaoMuda(db, 'painel:faturamento', async () => db.select({ aFaturar: contar(eq(C.situacaoFaturamento, 'a_faturar')), parciais: contar(eq(C.situacaoFaturamento, 'parcial')), saldo: sql`coalesce(sum(${E.valorCentavos} - ${C.faturadoCentavos}) filter (where ${C.situacaoFaturamento} in ('a_faturar', 'parcial')), 0)`.mapWith(Number) }).from(E).innerJoin(C, eq(C.escopoId, E.id)).where(and(isNotNull(E.envioControladoria), isNull(E.canceladoEm))));
    const [g] = await db.select({ n: contar() }).from(t.despesas).where(eq(t.despesas.situacao, 'pendente'));
    const [n] = await db.select({ n: contar() }).from(t.notas).where(and(eq(t.notas.status, 'valida'), isNull(t.notas.valorBrutoCentavos)));
    saida.controladoria = { aFaturar: f!.aFaturar, parciais: f!.parciais, ...(tem(q, 'escopo_valor:ler') && { saldoCentavos: f!.saldo }), despesasPendentes: g!.n, notasSemValor: n!.n };
  }
  if (tem(q, 'indicadores:ler')) {
    const v = await painelDoMes(db, mes);
    saida.qualidade = { mes, porFaixa: porFaixa(v), criticos: v.filter((i) => i.faixa === 'D' || i.faixa === 'C').sort((a, b) => (a.faixa! > b.faixa! ? -1 : a.faixa! < b.faixa! ? 1 : 0)).map(({ codigo, nome, valor, unidade, faixa }) => ({ codigo, nome, valor, unidade, faixa })) };
  }
  return saida;
}

const POR_TIPO = 8;
async function buscar(db: Db, q: Quem, texto: string): Promise<ResultadoBusca> {
  const n = numeroOsDaBusca(texto);
  const r: ResultadoBusca = [];
  const juntar = (tipo: ResultadoBusca[number]['tipo'], linhas: { id: string; titulo: string; subtitulo: string | null }[]) => r.push(...linhas.map((l) => ({ tipo, ...l })));
  const cliente = t.clientes.razaoSocial;
  if (tem(q, 'escopos:ler')) {
    juntar('escopo', (await db.select({ id: E.id, codigo: E.codigo, ano: E.ano, cliente, servico: t.servicos.nome }).from(E).innerJoin(t.ordensServico, eq(t.ordensServico.id, E.osId)).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId)).innerJoin(t.servicos, eq(t.servicos.id, E.servicoId))
      .where(buscaEscopo(texto)).orderBy(sql`(${E.codigo} = ${normalizarCodigo(texto)}) desc`, desc(E.ano), E.codigo).limit(POR_TIPO)).map((x) => ({ id: x.id, titulo: `${x.codigo} (${x.ano})`, subtitulo: `${x.cliente} · ${x.servico}` })));
    juntar('os', (await db.select({ id: t.ordensServico.id, numero: t.ordensServico.numero, cliente }).from(t.ordensServico).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId))
      .where(or(buscaCliente(texto), n == null ? undefined : eq(t.ordensServico.numero, n), eq(t.ordensServico.codigoBase, texto))).orderBy(desc(t.ordensServico.numero)).limit(POR_TIPO)).map((x) => ({ id: x.id, titulo: numeroOs(x.numero), subtitulo: x.cliente })));
  }
  if (tem(q, 'clientes:ler')) juntar('cliente', (await db.select({ id: t.clientes.id, nome: cliente, fantasia: t.clientes.nomeFantasia }).from(t.clientes).where(buscaCliente(texto)).orderBy(desc(t.clientes.ativo), t.clientes.razaoBusca).limit(POR_TIPO)).map((x) => ({ id: x.id, titulo: x.nome, subtitulo: x.fantasia })));
  if (tem(q, 'precos:ler')) juntar('proposta', (await db.select({ id: t.propostas.id, numero: t.propostas.numero, cliente }).from(t.propostas).innerJoin(t.clientes, eq(t.clientes.id, t.propostas.clienteId))
    .where(or(buscaCliente(texto), /^\d{1,9}$/.test(texto) ? eq(t.propostas.numero, Number(texto)) : undefined)).orderBy(desc(t.propostas.numero)).limit(POR_TIPO)).map((x) => ({ id: x.id, titulo: `Proposta ${x.numero}`, subtitulo: x.cliente })));
  const execucao = alcance(q.usuario.perfis, 'execucao:ler');
  if (execucao && (execucao !== 'proprios' || q.usuario.profissionalId)) {
    const codigo = sql`exists (select 1 from atendimento_escopos x join escopos xe on xe.id = x.escopo_id where x.atendimento_id = ${A.id} and xe.codigo like ${`${escaparLike(normalizarCodigo(texto))}%`})`;
    juntar('atendimento', (await db.select({ id: A.id, numero: t.ordensServico.numero, estado: A.estado, data: A.dataInicio, cliente }).from(A).innerJoin(t.ordensServico, eq(t.ordensServico.id, A.osId)).innerJoin(t.clientes, eq(t.clientes.id, t.ordensServico.clienteId))
      .where(and(or(buscaCliente(texto), n == null ? undefined : eq(t.ordensServico.numero, n), codigo), execucao === 'proprios' ? and(meu(q.usuario.profissionalId!), sql`${A.estado} not in ('agendado', 'cancelado')`) : undefined)).orderBy(desc(A.dataInicio)).limit(POR_TIPO))
      .map((x) => ({ id: x.id, titulo: `${numeroOs(x.numero)}, ${x.data.split('-').reverse().join('/')}`, subtitulo: `${x.cliente} · ${ROTULO_ESTADO_ATENDIMENTO[x.estado]}` })));
  }
  if (tem(q, 'notas:ler')) juntar('nota', (await db.select({ id: t.notas.id, numero: t.notas.numero, cliente }).from(t.notas).innerJoin(t.clientes, eq(t.clientes.id, t.notas.clienteId)).where(or(buscaCliente(texto), sql`${t.notas.numero} like ${`${escaparLike(texto)}%`}`)).orderBy(desc(t.notas.dataEmissao)).limit(POR_TIPO)).map((x) => ({ id: x.id, titulo: `Nota ${x.numero}`, subtitulo: x.cliente })));
  return r;
}

/** `comValores` falso (Qualidade): sem antes, depois nem motivo que cite valor. Conteúdo de documento sensível, só para quem pode ver o documento. */
function listarAuditoria(db: Db, q: Quem, f: Contexto<'auditoria.csv'>['query'], corte: Corte, comValores: boolean) {
  const U = t.auditoria;
  const filtro = and(f.entidade ? eq(U.entidade, f.entidade) : undefined, f.entidadeId ? eq(U.entidadeId, f.entidadeId) : undefined, f.usuarioId ? eq(U.usuarioId, f.usuarioId) : undefined, instanteEntre(U.em, f.de, f.ate));
  return paginar(corte, (l, d) => db.select({ u: U, total: totalLinhas }).from(U).where(filtro).orderBy(desc(U.em), U.id).limit(l).offset(d), async (ls): Promise<RegistroAuditoria[]> => {
    const ocultos = await documentosOcultos(db, q, ls.flatMap(({ u }) => (u.entidade === 'documento' && u.entidadeId ? [u.entidadeId] : [])));
    return ls.map(({ u }) => {
      const oculto = u.entidade === 'documento' && ocultos.has(u.entidadeId!);
      return {
        id: u.id, em: iso(u.em), usuario: u.usuarioNome, acao: u.acao, entidade: u.entidade, entidadeId: u.entidadeId, resumo: u.resumo, motivo: oculto || (!comValores && motivoCitaValor(u)) ? null : u.motivo,
        ...(comValores && { antes: oculto ? null : u.antes, depois: oculto ? null : u.depois }),
      };
    });
  });
}
const ROTULO_ACAO: Record<RegistroAuditoria['acao'], string> = { criar: 'Criou', alterar: 'Alterou', excluir: 'Excluiu', transicao: 'Mudou de situação', entrar: 'Entrou', entrar_falhou: 'Entrada recusada', sair: 'Saiu', exportar: 'Exportou', acessar_sensivel: 'Acessou documento sensível' };

export const transversal = {
  'saude': async ({ db }) => {
    await verificarBanco(db);
    return { ok: true, banco: config.databaseUrl ? 'postgres' : 'pglite', hora: new Date().toISOString() };
  },
  'painel': (c) => painel(c.db, c),
  'busca': (c) => buscar(c.db, c, c.query.q),
  'notificacoes.listar': async (c) => {
    const X = t.notificacoes;
    const minhas = eq(X.usuarioId, c.usuario.id);
    const pagina = await paginar(c.query, (l, d) => c.db.select({ n: X, total: totalLinhas }).from(X).where(and(minhas, c.query.naoLidas ? isNull(X.lidaEm) : undefined)).orderBy(desc(X.criadoEm), X.id).limit(l).offset(d),
      (ls) => ls.map(({ n }) => ({ id: n.id, tipo: n.tipo, titulo: n.titulo, texto: n.texto, link: n.link, lida: n.lidaEm != null, criadoEm: iso(n.criadoEm) })));
    const [nl] = await c.db.select({ n: contar() }).from(X).where(and(minhas, isNull(X.lidaEm)));
    return { ...pagina, naoLidas: nl!.n };
  },
  'notificacoes.ler': (c) => transacao(c.db, async (tx) => {
    await tx.update(t.notificacoes).set({ lidaEm: new Date() }).where(and(eq(t.notificacoes.id, c.params.id), eq(t.notificacoes.usuarioId, c.usuario.id), isNull(t.notificacoes.lidaEm)));
    return { ok: true };
  }),
  'notificacoes.lerTodas': (c) => transacao(c.db, async (tx) => {
    await tx.update(t.notificacoes).set({ lidaEm: new Date() }).where(and(eq(t.notificacoes.usuarioId, c.usuario.id), isNull(t.notificacoes.lidaEm)));
    return { ok: true };
  }),
  'auditoria.listar': (c) => listarAuditoria(c.db, c, c.query, c.query, c.alcance === 'tudo'),
  'auditoria.csv': async (c) => {
    const valores = c.alcance === 'tudo';
    const { itens } = await listarAuditoria(c.db, c, c.query, TUDO, valores);
    return responderCsv(c, 'sessao', 'auditoria', itens, [
      ['Quando', (i) => formatarDataHora(i.em)], ['Usuário', (i) => i.usuario], ['Ação', (i) => ROTULO_ACAO[i.acao]], ['Entidade', (i) => ROTULO_ENTIDADE[i.entidade]], ['Identificador', (i) => i.entidadeId], ['Resumo', (i) => i.resumo], ['Motivo', (i) => i.motivo],
      ...(valores ? (['antes', 'depois'] as const).map((k): [string, (i: RegistroAuditoria) => string] => [k === 'antes' ? 'Antes' : 'Depois', (i) => (i[k] ? JSON.stringify(i[k]) : '')]) : []),
    ]);
  },
} satisfies Manipuladores;
