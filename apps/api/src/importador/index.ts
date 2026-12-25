/**
 * Importação dos 4 mapas (RF-703). Rotas:
 *   importacoes.simular   → const { importacao, fim } = await simular(db, {...}); responda `importacao`; não espere `fim`.
 *   importacoes.confirmar → const { importacao, fim } = await confirmar(db, id, usuarioId); idem.
 *   listar · obter · linhas · unificar · descartar devolvem a resposta pronta do contrato.
 * `fim` nunca rejeita: a falha fica em `estado = falhou` e `erro`.
 */
import { randomUUID } from 'node:crypto';
import { hojeSP, type Importacao, type ImportacaoDetalhe, type LinhaImportacao, type MapaImportacao, normalizarTexto, type Pagina, registroVazio } from '@rrvm/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { SENHA_INUTILIZAVEL } from '../db/senha.ts';
import { ErroApi, naoEncontrado } from '../http/erros.ts';
import { semDados } from '../nucleo/comum.ts';
import { type DadosMapa, lerMapa, type LinhaMapa } from './mapas.ts';
import { type Existente, nomePessoa, sugerirUnificacoes, type TipoNome } from './nomes.ts';
import { type PlanoEscopo, planejar, type Resultado, type ServicoRef } from './plano.ts';
import { ErroPlanilha } from './xlsx.ts';

export type ArquivoMapa = { mapa: MapaImportacao; nome: string; conteudo: Buffer };
type Linha = typeof t.importacoes.$inferSelect;
const SEM_TECNICO = 'Não informado (importação)';
const blocos = <T>(l: T[], n = 500): T[][] => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n));
const inserir = async <T extends PgTable>(tx: Db, tabela: T, linhas: T['$inferInsert'][]) => { for (const b of blocos(linhas)) await tx.insert(tabela).values(b); };

/* ---------- Leitura para a API ---------- */
async function comAutor(db: Db, ls: Linha[]): Promise<Importacao[]> {
  const nomes = new Map((ls.length ? await db.select({ id: t.usuarios.id, nome: t.usuarios.nome }).from(t.usuarios).where(inArray(t.usuarios.id, ls.map((l) => l.autorId))) : []).map((u) => [u.id, u.nome]));
  return ls.map((l) => ({ id: l.id, ano: l.ano, estado: l.estado, erro: l.erro, arquivos: l.arquivos, resumo: l.resumo, autor: nomes.get(l.autorId) ?? '', criadaEm: l.criadaEm.toISOString(), confirmadaEm: l.confirmadaEm?.toISOString() ?? null }));
}
const ler = async (db: Db, id: string): Promise<Linha> => { const [l] = await db.select().from(t.importacoes).where(eq(t.importacoes.id, id)); if (!l) throw naoEncontrado(); return l; };
export const listar = async (db: Db): Promise<Importacao[]> => comAutor(db, await db.select().from(t.importacoes).orderBy(desc(t.importacoes.criadaEm)).limit(100));
export async function obter(db: Db, id: string): Promise<ImportacaoDetalhe> {
  const [imp] = await comAutor(db, [await ler(db, id)]);
  const grupos = await db.select().from(t.importacaoUnificacoes).where(eq(t.importacaoUnificacoes.importacaoId, id)).orderBy(asc(t.importacaoUnificacoes.tipo), asc(t.importacaoUnificacoes.nomeSugerido));
  const nomes = new Map<string, string>();
  for (const tipo of t.TIPOS_UNIFICACAO) for (const e of await existentes(db, tipo)) nomes.set(e.id, e.nome);
  return { ...imp!, unificacoes: grupos.map((g) => ({ id: g.id, tipo: g.tipo, grafias: g.grafias, nomeSugerido: g.nomeSugerido, destino: g.destinoId ? { id: g.destinoId, nome: nomes.get(g.destinoId) ?? g.nomeSugerido } : null, aceito: g.aceito })) };
}
export async function linhas(db: Db, id: string, f: { situacao?: LinhaImportacao['situacao']; comProblema?: boolean; q?: string; pagina: number; porPagina: number }): Promise<Pagina<LinhaImportacao>> {
  await ler(db, id);
  const l = t.importacaoLinhas;
  const onde = and(eq(l.importacaoId, id), f.situacao ? eq(l.situacao, f.situacao) : undefined, f.comProblema === undefined ? undefined : f.comProblema ? sql`jsonb_array_length(${l.problemas}) > 0` : sql`jsonb_array_length(${l.problemas}) = 0`,
    f.q ? sql`position(${normalizarTexto(f.q)} in sem_acento(coalesce(${l.codigo}, '') || ' ' || coalesce(${l.dados}->>'cliente', ''))) > 0` : undefined);
  const [{ total } = { total: 0 }] = await db.select({ total: sql<number>`count(*)::int` }).from(l).where(onde);
  const itens = await db.select({ mapa: l.mapa, linha: l.linha, codigo: l.codigo, situacao: l.situacao, problemas: l.problemas }).from(l).where(onde)
    .orderBy(sql`array_position(array['comercial','planejamento','suporte','controladoria'], ${l.mapa})`, asc(l.linha)).limit(f.porPagina).offset((f.pagina - 1) * f.porPagina);
  return { itens, total, pagina: f.pagina, porPagina: f.porPagina };
}

/* ---------- Apoio ---------- */
async function existentes(db: Db, tipo: TipoNome): Promise<Existente[]> {
  if (tipo === 'cliente') return db.select({ id: t.clientes.id, nome: t.clientes.razaoSocial }).from(t.clientes).orderBy(asc(t.clientes.criadoEm), asc(t.clientes.id));
  if (tipo === 'profissional') return db.select({ id: t.profissionais.id, nome: t.profissionais.nome }).from(t.profissionais).orderBy(asc(t.profissionais.criadoEm), asc(t.profissionais.id));
  return db.selectDistinct({ id: t.usuarios.id, nome: t.usuarios.nome }).from(t.usuarios).innerJoin(t.usuarioPerfis, eq(t.usuarioPerfis.usuarioId, t.usuarios.id)).where(eq(t.usuarioPerfis.perfil, 'suporte')).orderBy(asc(t.usuarios.nome), asc(t.usuarios.id));
}
async function servicosPorNome(db: Db): Promise<Map<string, ServicoRef>> {
  const r = new Map<string, ServicoRef>();
  const todos = await db.select().from(t.servicos);
  for (const s of todos) r.set(normalizarTexto(s.nome), s);
  for (const s of todos) if (s.nomeMapa) r.set(normalizarTexto(s.nomeMapa), s);
  return r;
}
type Atual = { id: string; osId: string; versao: number; hash: string | null; intocado: boolean };
/** intocado: veio da importação e ninguém mexeu nele, no atendimento, nos documentos nem nas notas. */
async function escoposAtuais(db: Db, ano: number): Promise<Map<string, Atual>> {
  const e = t.escopos;
  const ls = await db.select({
    codigo: e.codigo, id: e.id, osId: e.osId, versao: e.versao, hash: e.importacaoHash,
    intocado: sql<boolean>`${e.importado} and ${e.versao} = ${e.importacaoVersao}
      and not exists (select 1 from atendimento_escopos ae join atendimentos a on a.id = ae.atendimento_id where ae.escopo_id = ${e.id} and (not a.importado or a.versao <> 1))
      and not exists (select 1 from documentos d where d.escopo_id = ${e.id} and (not d.importado or d.versao <> 1))
      and not exists (select 1 from nota_escopos ne join notas n on n.id = ne.nota_id where ne.escopo_id = ${e.id} and (not n.importada or n.versao <> 1))`,
  }).from(e).where(eq(e.ano, ano));
  return new Map(ls.map(({ codigo, ...x }) => [codigo, x]));
}
type Situacao = LinhaImportacao['situacao'];
function situacaoDe(p: { hash: string } | undefined, a: Atual | undefined): { situacao: Situacao; motivo?: string } {
  if (!p) return { situacao: 'revisar' };
  if (!a) return { situacao: 'criado' };
  if (a.hash === p.hash) return { situacao: 'ignorado' };
  if (!a.intocado) return { situacao: 'revisar', motivo: 'Este código já existe e foi criado ou alterado no sistema: a planilha não sobrescreve. Ajuste na tela do escopo' };
  return { situacao: 'atualizado' };
}
/** Mapa que não veio desta vez: usa as linhas da última importação confirmada do ano, para não apagar o que ele trouxe. */
async function completar(db: Db, id: string, ano: number, atuais: LinhaMapa[]): Promise<LinhaMapa[]> {
  const tem = new Set(atuais.map((l) => l.mapa));
  const faltam = t.MAPAS.filter((m) => !tem.has(m));
  const codigos = new Set(atuais.map((l) => l.codigo));
  const r = [...atuais];
  for (const mapa of faltam) {
    const [ultima] = await db.select({ id: t.importacoes.id }).from(t.importacoes).innerJoin(t.importacaoLinhas, and(eq(t.importacaoLinhas.importacaoId, t.importacoes.id), eq(t.importacaoLinhas.mapa, mapa)))
      .where(and(eq(t.importacoes.ano, ano), eq(t.importacoes.estado, 'confirmada'), sql`${t.importacoes.id} <> ${id}`)).orderBy(desc(t.importacoes.confirmadaEm)).limit(1);
    if (!ultima) continue;
    for (const l of await db.select().from(t.importacaoLinhas).where(and(eq(t.importacaoLinhas.importacaoId, ultima.id), eq(t.importacaoLinhas.mapa, mapa))))
      if (l.codigo && codigos.has(l.codigo)) r.push({ mapa, linha: l.linha, codigo: l.codigo, dados: l.dados as DadosMapa, problemas: [] });
  }
  return r;
}
const mensagemDe = (e: unknown): string => (e instanceof ErroPlanilha || e instanceof ErroApi ? e.message : 'Não foi possível concluir a importação. Nada foi gravado.');
/** Marca como falha sem deixar rejeição solta. */
async function vigiar(db: Db, id: string, tarefa: () => Promise<void>): Promise<void> {
  try { await tarefa(); } catch (e) {
    if (!(e instanceof ErroPlanilha || e instanceof ErroApi)) console.error('importação', id, JSON.stringify(semDados(e)));
    await db.update(t.importacoes).set({ estado: 'falhou', erro: mensagemDe(e) }).where(eq(t.importacoes.id, id)).catch(() => undefined);
  }
}

/* ---------- Simular ---------- */
export async function simular(db: Db, d: { ano: number; arquivos: ArquivoMapa[]; autorId: string }): Promise<{ importacao: Importacao; fim: Promise<void> }> {
  const [l] = await db.insert(t.importacoes).values({ ano: d.ano, autorId: d.autorId, arquivos: d.arquivos.map((a) => ({ mapa: a.mapa, nome: a.nome.slice(0, 200), linhas: 0 })) }).returning();
  const [importacao] = await comAutor(db, [l!]);
  return { importacao: importacao!, fim: vigiar(db, l!.id, () => processar(db, l!.id, d.ano, d.arquivos)) };
}
async function processar(db: Db, id: string, ano: number, arquivos: ArquivoMapa[]): Promise<void> {
  const hoje = hojeSP();
  const lidas: LinhaMapa[] = [];
  for (const a of arquivos) {
    await new Promise((ok) => setImmediate(ok)); // deixa o servidor atender entre um mapa e outro
    lidas.push(...lerMapa(a.mapa, a.conteudo, hoje));
  }
  const todas = await completar(db, id, ano, lidas);
  const plano = planejar(todas, await servicosPorNome(db), ano, hoje);
  const atuais = await escoposAtuais(db, ano);
  const situacao = new Map<string, Situacao>();
  for (const codigo of new Set(lidas.flatMap((l) => (l.codigo ? [l.codigo] : [])))) {
    const s = situacaoDe(plano.planos.get(codigo), atuais.get(codigo));
    situacao.set(codigo, s.situacao);
    if (s.motivo) plano.avisos.push({ codigo, mapa: lidas.find((l) => l.codigo === codigo)!.mapa, campo: 'erp', mensagem: s.motivo });
  }
  // Avisos do cruzamento vão para a linha do mapa em questão ou, se ele não veio, para a primeira do código.
  const porChave = new Map<string, LinhaMapa>();
  for (const l of lidas) if (l.codigo) for (const k of [`${l.codigo}|${l.mapa}`, l.codigo]) if (!porChave.has(k)) porChave.set(k, l);
  for (const a of plano.avisos) (porChave.get(`${a.codigo}|${a.mapa}`) ?? porChave.get(a.codigo))?.problemas.push({ campo: a.campo, mensagem: a.mensagem });

  const grupos: (typeof t.importacaoUnificacoes.$inferInsert)[] = [];
  const conhecidas = new Set((await db.select().from(t.importacaoApelidos)).map((a) => `${a.tipo}|${a.grafia}`));
  const usos = nomesUsados([...plano.planos.values()].filter((p) => ['criado', 'atualizado'].includes(situacao.get(p.codigo) ?? '')));
  for (const tipo of t.TIPOS_UNIFICACAO) {
    const novos = new Map([...usos[tipo]].filter(([g]) => !conhecidas.has(`${tipo}|${normalizarTexto(g)}`)));
    for (const s of sugerirUnificacoes(tipo, novos, await existentes(db, tipo))) grupos.push({ importacaoId: id, tipo, grafias: s.grafias, grafiasSugeridas: s.grafias, nomeSugerido: s.nomeSugerido, destinoId: s.destino?.id ?? null });
  }
  const contar = (s: Situacao) => [...situacao.values()].filter((x) => x === s).length;
  const semCodigo = lidas.filter((l) => !l.codigo).length;
  await db.transaction(async (tx) => {
    await inserir(tx, t.importacaoLinhas, lidas.map((l) => ({ importacaoId: id, mapa: l.mapa, linha: l.linha, codigo: l.codigo, situacao: l.codigo ? situacao.get(l.codigo)! : 'ignorado' as const, problemas: l.problemas, dados: l.dados })));
    await inserir(tx, t.importacaoUnificacoes, grupos);
    await tx.update(t.importacoes).set({
      estado: 'simulada', arquivos: arquivos.map((a) => ({ mapa: a.mapa, nome: a.nome.slice(0, 200), linhas: lidas.filter((l) => l.mapa === a.mapa).length })),
      resumo: { criados: contar('criado'), atualizados: contar('atualizado'), ignorados: contar('ignorado') + semCodigo, revisar: contar('revisar'), problemas: lidas.reduce((s, l) => s + l.problemas.length, 0) },
    }).where(and(eq(t.importacoes.id, id), eq(t.importacoes.estado, 'simulando')));
  });
}
function nomesUsados(planos: PlanoEscopo[]): Record<TipoNome, Map<string, number>> {
  const r = { cliente: new Map<string, number>(), profissional: new Map<string, number>(), responsavel_suporte: new Map<string, number>() };
  const usar = (tipo: TipoNome, n: string) => r[tipo].set(n, (r[tipo].get(n) ?? 0) + 1);
  for (const p of planos) { usar('cliente', p.cliente); p.atendimento?.tecnicos.forEach((n) => usar('profissional', n)); if (p.documento?.responsavel) usar('responsavel_suporte', p.documento.responsavel); }
  return r;
}

/* ---------- Unificar e descartar ---------- */
export async function unificar(db: Db, id: string, grupos: { id: string; aceito: boolean; nome: string; destinoId: string | null; grafias: string[] }[]): Promise<ImportacaoDetalhe> {
  await db.transaction(async (tx) => {
    const [imp] = await tx.select().from(t.importacoes).where(eq(t.importacoes.id, id)).for('update');
    if (!imp) throw naoEncontrado();
    if (imp.estado !== 'simulada') throw new ErroApi('transicao_invalida', 'Só dá para unificar nomes em uma importação simulada.');
    const atuais = new Map((await tx.select().from(t.importacaoUnificacoes).where(eq(t.importacaoUnificacoes.importacaoId, id))).map((g) => [g.id, g]));
    const validos: Partial<Record<TipoNome, Set<string>>> = {};
    for (const [i, g] of grupos.entries()) {
      const atual = atuais.get(g.id);
      const erro = (campo: string, mensagem: string) => new ErroApi('regra_violada', mensagem, { campos: [{ caminho: `grupos.${i}.${campo}`, mensagem }] });
      if (!atual) throw erro('id', 'Grupo não encontrado nesta importação.');
      if (g.grafias.some((x) => !atual.grafiasSugeridas.includes(x))) throw erro('grafias', 'Há um nome que não faz parte deste grupo.');
      if (g.destinoId) {
        validos[atual.tipo] ??= new Set((await existentes(tx as Db, atual.tipo)).map((x) => x.id));
        if (!validos[atual.tipo]!.has(g.destinoId)) throw erro('destinoId', 'O cadastro escolhido não existe.');
      }
      await tx.update(t.importacaoUnificacoes).set({ aceito: g.aceito, nomeSugerido: g.nome, destinoId: g.destinoId, grafias: [...new Set(g.grafias)] }).where(eq(t.importacaoUnificacoes.id, g.id));
    }
  });
  return obter(db, id);
}
export async function descartar(db: Db, id: string): Promise<Importacao> {
  const [l] = await db.update(t.importacoes).set({ estado: 'descartada' }).where(and(eq(t.importacoes.id, id), inArray(t.importacoes.estado, ['simulada', 'falhou']))).returning();
  if (!l) { await ler(db, id); throw new ErroApi('transicao_invalida', 'Esta importação não pode mais ser descartada.'); }
  return (await comAutor(db, [l]))[0]!;
}

/* ---------- Confirmar ---------- */
export async function confirmar(db: Db, id: string, usuarioId: string): Promise<{ importacao: Importacao; fim: Promise<void> }> {
  const l = await db.transaction(async (tx) => {
    const [imp] = await tx.select().from(t.importacoes).where(eq(t.importacoes.id, id)).for('update');
    if (!imp) throw naoEncontrado();
    if (imp.estado === 'confirmada' || imp.estado === 'gravando') return null; // repetir não duplica
    if (imp.estado !== 'simulada') throw new ErroApi('transicao_invalida', 'Só dá para confirmar uma importação simulada.');
    const abertos = (await tx.select({ aceito: t.importacaoUnificacoes.aceito }).from(t.importacaoUnificacoes).where(eq(t.importacaoUnificacoes.importacaoId, id))).filter((g) => g.aceito == null).length;
    if (abertos) throw new ErroApi('regra_violada', `Decida ${abertos === 1 ? 'a unificação que falta' : `as ${abertos} unificações que faltam`} antes de confirmar.`);
    return (await tx.update(t.importacoes).set({ estado: 'gravando' }).where(eq(t.importacoes.id, id)).returning())[0]!;
  });
  const [importacao] = await comAutor(db, [l ?? (await ler(db, id))]);
  return { importacao: importacao!, fim: l ? vigiar(db, id, () => db.transaction((tx) => gravar(tx as Db, l, usuarioId))) : Promise.resolve() };
}

/** Meio-dia em São Paulo: o mapa só tem a data, e assim ela não muda de dia em nenhum fuso do país. */
const meioDia = (d: string) => new Date(`${d}T12:00:00-03:00`);

async function gravar(tx: Db, imp: Linha, usuarioId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(727614)`); // uma importação por vez
  const { ano } = imp;
  const guardadas = await tx.select().from(t.importacaoLinhas).where(eq(t.importacaoLinhas.importacaoId, imp.id));
  const lidas: LinhaMapa[] = guardadas.map((l) => ({ mapa: l.mapa, linha: l.linha, codigo: l.codigo, dados: l.dados as DadosMapa, problemas: [] }))
    .sort((a, b) => t.MAPAS.indexOf(a.mapa) - t.MAPAS.indexOf(b.mapa) || a.linha - b.linha);
  const servicos = await servicosPorNome(tx);
  const servicoPorId = new Map([...servicos.values()].map((s) => [s.id, s]));
  const plano: Resultado = planejar(await completar(tx, imp.id, ano, lidas), servicos, ano, hojeSP(imp.criadaEm));
  const atuais = await escoposAtuais(tx, ano);
  const doArquivo = new Set(lidas.map((l) => l.codigo));
  const fazer: { p: PlanoEscopo & { hash: string }; atual: Atual | undefined }[] = [];
  const mudou = new Map<string, Situacao>();
  for (const [codigo, p] of plano.planos) {
    if (!doArquivo.has(codigo)) continue;
    const { situacao } = situacaoDe(p, atuais.get(codigo));
    if (situacao === 'criado' || situacao === 'atualizado') fazer.push({ p, atual: atuais.get(codigo) });
    // Entre simular e confirmar alguém pode ter mexido no escopo.
    if (guardadas.some((l) => l.codigo === codigo && l.situacao !== situacao)) mudou.set(codigo, situacao);
  }
  const resolver = await criarResolvedor(tx, imp.id);

  /* OS: uma por número base e ano. */
  const [cfg] = await tx.select().from(t.configuracoes).for('update');
  let numeroOs = cfg!.proximoNumeroOs;
  const osPorBase = new Map((await tx.select().from(t.ordensServico).where(eq(t.ordensServico.anoMapa, ano))).map((o) => [o.codigoBase, o.id]));
  const notasAtuais = new Map((await tx.select().from(t.notas).where(eq(t.notas.importada, true))).map((n) => [n.numero, n]));
  // Número já registrado à mão pela Controladoria: liga nela seria decidir valor; só avisa.
  const manuais = new Set((await tx.select({ numero: t.notas.numero }).from(t.notas).where(eq(t.notas.importada, false))).map((n) => n.numero));

  const novo = { os: [] as (typeof t.ordensServico.$inferInsert)[], escopos: [] as (typeof t.escopos.$inferInsert)[], papel: [] as (typeof t.escopoOsPapel.$inferInsert)[], ats: [] as (typeof t.atendimentos.$inferInsert)[], equipe: [] as (typeof t.atendimentoEquipe.$inferInsert)[],
    ae: [] as (typeof t.atendimentoEscopos.$inferInsert)[], registros: [] as (typeof t.registrosCampo.$inferInsert)[], docs: [] as (typeof t.documentos.$inferInsert)[], notas: [] as (typeof t.notas.$inferInsert)[], ne: [] as (typeof t.notaEscopos.$inferInsert)[] };
  const agora = new Date();
  for (const { p, atual } of fazer) {
    const servico = servicoPorId.get(p.servicoId)!;
    const clienteId = await resolver('cliente', p.cliente);
    let osId = atual?.osId ?? osPorBase.get(p.base);
    if (!osId) {
      osId = randomUUID();
      osPorBase.set(p.base, osId);
      novo.os.push({ id: osId, numero: numeroOs++, codigoBase: p.base, clienteId, tipo: p.tipo, importada: true, anoMapa: ano });
    }
    const certificado = servico.grupo === 'instrumentacao';
    const versao = (atual?.versao ?? 0) + 1;
    const escopoId = atual?.id ?? randomUUID();
    const campos = {
      osId, codigo: p.codigo, ano, indice: p.indice, servicoId: servico.id, grupo: servico.grupo, exigeCampo: servico.exigeCampo, exigeArt: servico.exigeArt, mesReferencia: p.mesReferencia, dataEnvioEscopo: p.dataEnvioEscopo, diasPlanejados: p.diasPlanejados,
      previstoRelatorio: certificado ? null : p.previsto, previstoCertificado: certificado ? p.previsto : null, observacao: p.observacao, observacaoPlanejamento: p.observacaoPlanejamento, material: p.material, dataLiberacao: p.dataLiberacao,
      envioControladoria: p.envioControladoria, devolucaoSuporte: p.devolucaoSuporte, canceladoEm: p.cancelado ? agora : null, canceladoMotivo: p.cancelado ? 'Cancelado no mapa Comercial (importação)' : null, canceladoPor: p.cancelado ? usuarioId : null,
      importado: true, importacaoHash: p.hash, importacaoVersao: versao, versao,
    };
    if (atual) {
      await tx.update(t.escopos).set(campos).where(eq(t.escopos.id, escopoId));
      await tx.delete(t.escopoOsPapel).where(eq(t.escopoOsPapel.escopoId, escopoId));
    } else novo.escopos.push({ id: escopoId, ...campos });
    novo.papel.push(...p.osPapel.map((numero) => ({ escopoId, numero })));

    // Atendimento: atualiza o importado que já existe, em vez de criar outro.
    const antigos = atual ? await tx.select({ id: t.atendimentos.id }).from(t.atendimentos).innerJoin(t.atendimentoEscopos, eq(t.atendimentoEscopos.atendimentoId, t.atendimentos.id)).where(and(eq(t.atendimentoEscopos.escopoId, escopoId), eq(t.atendimentos.importado, true))) : [];
    let atId = antigos[0]?.id ?? null;
    if (p.atendimento) {
      const a = p.atendimento;
      const dadosAt = { osId, estado: a.estado, dataInicio: a.dataInicio, dataFim: a.dataFim, inicioReal: a.inicio ? meioDia(a.inicio) : null, terminoReal: a.termino ? meioDia(a.termino) : null, motivo: null, importado: true, versao: 1, observacao: 'Importado do mapa de Planejamento: o mapa só tem datas, sem horário.' };
      const executado = { executadoRelatorio: certificado ? null : a.executado, executadoCertificado: certificado ? a.executado : null };
      if (atId) {
        await tx.update(t.atendimentos).set(dadosAt).where(eq(t.atendimentos.id, atId));
        await tx.update(t.atendimentoEscopos).set(executado).where(eq(t.atendimentoEscopos.atendimentoId, atId));
        await tx.delete(t.atendimentoEquipe).where(eq(t.atendimentoEquipe.atendimentoId, atId));
      } else {
        atId = randomUUID();
        novo.ats.push({ id: atId, criadoPor: usuarioId, ...dadosAt });
        novo.ae.push({ atendimentoId: atId, escopoId, ...executado });
        if (a.inicio) novo.registros.push({ atendimentoId: atId, registro: registroVazio() });
      }
      const equipe = new Set<string>();
      for (const n of a.tecnicos.length ? a.tecnicos : [SEM_TECNICO]) equipe.add(await resolver('profissional', n));
      [...equipe].forEach((profissionalId, i) => novo.equipe.push({ atendimentoId: atId!, profissionalId, papel: i ? 'auxiliar' : 'responsavel' }));
    } else if (atId) await tx.update(t.atendimentos).set({ estado: 'cancelado', motivo: 'Saiu do mapa de Planejamento (importação)', versao: 1 }).where(eq(t.atendimentos.id, atId));

    const [docAntigo] = atual ? await tx.select({ id: t.documentos.id }).from(t.documentos).where(and(eq(t.documentos.escopoId, escopoId), eq(t.documentos.importado, true))) : [];
    if (p.documento) {
      const d = p.documento;
      const dadosDoc = {
        escopoId, atendimentoId: p.atendimento ? atId : null, tipo: certificado ? 'certificado' as const : 'relatorio' as const, titulo: 'Lote importado do mapa', quantidade: d.quantidade, estado: d.estado, responsavelRevisaoId: d.responsavel ? await resolver('responsavel_suporte', d.responsavel) : null,
        inicioRevisao: d.inicioRevisao, terminoRevisao: d.liberado, liberacaoTecnicaEm: d.tecnica, liberadoEm: d.liberado, enviadoClienteEm: d.enviado, motivoCancelamento: null, importado: true, versao: 1,
      };
      if (docAntigo) await tx.update(t.documentos).set(dadosDoc).where(eq(t.documentos.id, docAntigo.id));
      else novo.docs.push({ criadoPor: usuarioId, ...dadosDoc });
    } else if (docAntigo) await tx.update(t.documentos).set({ estado: 'cancelado', motivoCancelamento: 'Saiu do mapa (importação)', versao: 1 }).where(eq(t.documentos.id, docAntigo.id));

    if (atual) await tx.delete(t.notaEscopos).where(eq(t.notaEscopos.escopoId, escopoId)); // só há notas importadas: o escopo está intocado
    for (const n of p.notas) {
      if (manuais.has(n.numero)) continue;
      let nota = notasAtuais.get(n.numero);
      if (nota && nota.clienteId !== clienteId) continue;
      if (!nota) {
        const linha = { id: randomUUID(), emitenteCnpj: cfg!.cnpj, tipo: 'servico' as const, numero: n.numero, dataEmissao: n.data!, clienteId, importada: true, observacao: 'Importada do mapa da Controladoria, sem valor.' };
        novo.notas.push(linha);
        nota = linha as unknown as typeof t.notas.$inferSelect;
        notasAtuais.set(n.numero, nota);
      }
      // valor nulo = não informado
      novo.ne.push({ notaId: nota.id, escopoId, valorCentavos: null });
    }
  }
  await inserir(tx, t.ordensServico, novo.os); await inserir(tx, t.escopos, novo.escopos); await inserir(tx, t.escopoOsPapel, novo.papel); await inserir(tx, t.atendimentos, novo.ats); await inserir(tx, t.atendimentoEquipe, novo.equipe);
  await inserir(tx, t.atendimentoEscopos, novo.ae); await inserir(tx, t.registrosCampo, novo.registros); await inserir(tx, t.documentos, novo.docs); await inserir(tx, t.notas, novo.notas); await inserir(tx, t.notaEscopos, novo.ne);

  // Propostas novas não podem repetir número já usado nos mapas.
  const maior = Math.max(0, ...[...osPorBase.keys()].map(Number).filter((n) => Number.isInteger(n) && n < 9_000_000));
  await tx.update(t.configuracoes).set({ proximoNumeroOs: numeroOs, proximoNumeroProposta: Math.max(cfg!.proximoNumeroProposta, maior + 1), versao: cfg!.versao + 1 });

  for (const [codigo, situacao] of mudou) await tx.update(t.importacaoLinhas).set({ situacao }).where(and(eq(t.importacaoLinhas.importacaoId, imp.id), eq(t.importacaoLinhas.codigo, codigo)));
  const criados = fazer.filter((f) => !f.atual).length;
  const revisar = new Set((await tx.selectDistinct({ c: t.importacaoLinhas.codigo }).from(t.importacaoLinhas).where(and(eq(t.importacaoLinhas.importacaoId, imp.id), eq(t.importacaoLinhas.situacao, 'revisar')))).map((x) => x.c)).size;
  const total = new Set(guardadas.flatMap((l) => (l.codigo ? [l.codigo] : []))).size;
  const resumo = { ...imp.resumo, criados, atualizados: fazer.length - criados, revisar, ignorados: total - fazer.length - revisar + guardadas.filter((l) => !l.codigo).length };
  await tx.update(t.importacoes).set({ estado: 'confirmada', confirmadaEm: new Date(), resumo }).where(eq(t.importacoes.id, imp.id));
  const [autor] = await tx.select({ nome: t.usuarios.nome }).from(t.usuarios).where(eq(t.usuarios.id, usuarioId));
  await tx.insert(t.auditoria).values({ usuarioId, usuarioNome: autor?.nome, acao: 'transicao', entidade: 'importacao', entidadeId: imp.id, resumo: `Mapas de ${ano} importados: ${criados} escopos criados e ${resumo.atualizados} atualizados`, depois: resumo });
}

/** Nome da planilha → cadastro: apelido já confirmado, grupo aceito, nome igual ou cadastro novo. */
async function criarResolvedor(tx: Db, importacaoId: string): Promise<(tipo: TipoNome, grafia: string) => Promise<string>> {
  const chave = (tipo: TipoNome, g: string) => `${tipo}|${normalizarTexto(g)}`;
  const ids = new Map<string, string>();
  const nomeFinal = new Map<string, string>();
  for (const tipo of t.TIPOS_UNIFICACAO) for (const e of await existentes(tx, tipo)) if (!ids.has(chave(tipo, e.nome))) ids.set(chave(tipo, e.nome), e.id);
  for (const a of await tx.select().from(t.importacaoApelidos)) ids.set(chave(a.tipo, a.grafia), a.destinoId);
  const lembrar = (tipo: TipoNome, g: string, destinoId: string) => { ids.set(chave(tipo, g), destinoId); return tx.insert(t.importacaoApelidos).values({ tipo, grafia: normalizarTexto(g), destinoId }).onConflictDoUpdate({ target: [t.importacaoApelidos.tipo, t.importacaoApelidos.grafia], set: { destinoId } }); };
  for (const g of await tx.select().from(t.importacaoUnificacoes).where(and(eq(t.importacaoUnificacoes.importacaoId, importacaoId), eq(t.importacaoUnificacoes.aceito, true)))) {
    for (const x of g.grafias) if (g.destinoId) await lembrar(g.tipo, x, g.destinoId); else { nomeFinal.set(chave(g.tipo, x), g.nomeSugerido); ids.delete(chave(g.tipo, x)); }
  }
  const criar = async (tipo: TipoNome, nome: string): Promise<string> => {
    if (tipo === 'cliente') return (await tx.insert(t.clientes).values({ razaoSocial: nome, importado: true }).returning({ id: t.clientes.id }))[0]!.id;
    if (tipo === 'profissional') return (await tx.insert(t.profissionais).values({ nome: nome === SEM_TECNICO ? nome : nomePessoa(nome), importado: true, ativo: nome !== SEM_TECNICO }).returning({ id: t.profissionais.id }))[0]!.id;
    // Responsável do Suporte vira usuário inativo e sem senha: guarda o nome no histórico e não dá acesso. O domínio .invalid não existe.
    const base = normalizarTexto(nome).replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || 'responsavel';
    const [u] = await tx.insert(t.usuarios).values({ nome: nomePessoa(nome), email: `${base}.${randomUUID().slice(0, 8)}@importado.invalid`, senhaHash: SENHA_INUTILIZAVEL, ativo: false }).returning({ id: t.usuarios.id });
    await tx.insert(t.usuarioPerfis).values({ usuarioId: u!.id, perfil: 'suporte' });
    return u!.id;
  };
  return async (tipo, grafia) => {
    const k = chave(tipo, grafia);
    const achado = ids.get(k);
    if (achado) return achado;
    const nome = nomeFinal.get(k) ?? grafia;
    const id = ids.get(chave(tipo, nome)) ?? (await criar(tipo, nome));
    ids.set(chave(tipo, nome), id);
    await lembrar(tipo, grafia, id);
    return id;
  };
}
