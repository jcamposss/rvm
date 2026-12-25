import {
  acharConflitos, calcularStatus, calcularStatusEscopo, calcularStatusSuporte, CHAVES_PROIBIDAS_CAMPO, classificar, dataSP, definicaoIndicador, derivarDatas, DOCUMENTO_CONTA_LIBERADO, ESTADOS_ATENDIMENTO, ESTADOS_DOCUMENTO, ESTADOS_PROPOSTA, faturamento, hojeSP,
  mediaDias, avaliarPrazo, MATERIAIS, SITUACOES_DESPESA, SITUACOES_FATURAMENTO, somaDocumentos, STATUS, vendasSobreMeta, mesDe, escopoFuturo, somarDias,
} from '@rrvm/shared';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Banco, abrirBanco } from '../src/db/cliente.ts';
import { hashConteudoAssinado } from '../src/db/conteudo-assinado.ts';
import { semear } from '../src/db/demonstracao/semear.ts';
import * as t from '../src/db/schema.ts';

/** Vários dias de semana e viradas de mês: o seed é relativo a hoje. */
describe.each([undefined, '2026-03-01', '2027-01-04', '2026-12-23'])('seed em %s', (dia) => {
  let b: Banco;
  const hoje = dia ?? hojeSP();
  let calc: (typeof t.escoposCalculados.$inferSelect)[];
  beforeAll(async () => {
    b = await abrirBanco({ memoria: true });
    if (dia) await b.db.execute(sql.raw(`set rrvm.hoje = '${dia}'`));
    await semear(b.db, { hoje: dia, pastaAnexos: null });
    calc = await b.db.select().from(t.escoposCalculados);
  }, 120_000);
  afterAll(() => b.fechar());

  it('tem exemplo de cada status, estado e situação', async () => {
    const tem = (v: unknown[]) => new Set(v);
    expect(tem(calc.map((c) => c.status))).toEqual(new Set(STATUS));
    expect(tem((await b.db.select().from(t.propostas)).map((p) => p.estado))).toEqual(new Set(ESTADOS_PROPOSTA));
    expect(tem((await b.db.select().from(t.documentos)).map((p) => p.estado))).toEqual(new Set(ESTADOS_DOCUMENTO));
    expect(tem((await b.db.select().from(t.atendimentos)).map((p) => p.estado))).toEqual(new Set(ESTADOS_ATENDIMENTO));
    expect(tem((await b.db.select().from(t.despesas)).map((p) => p.situacao))).toEqual(new Set(SITUACOES_DESPESA));
    expect(tem(calc.map((c) => c.situacaoFaturamento))).toEqual(new Set(SITUACOES_FATURAMENTO.filter((s) => s !== 'valor_nao_informado')));
    expect((await b.db.select().from(t.escopos)).filter((e) => e.material !== 'entregue').length).toBeGreaterThan(MATERIAIS.length);
  });

  it('a visão do banco dá o mesmo resultado das regras de shared', async () => {
    const [escopos, ats, aes, docs, nes, notas] = [await b.db.select().from(t.escopos), await b.db.select().from(t.atendimentos), await b.db.select().from(t.atendimentoEscopos), await b.db.select().from(t.documentos), await b.db.select().from(t.notaEscopos), await b.db.select().from(t.notas)];
    const at = new Map(ats.map((a) => [a.id, a]));
    const validas = new Set(notas.filter((n) => n.status === 'valida').map((n) => n.id));
    const porEscopo = new Map(calc.map((c) => [c.escopoId, c]));
    expect(calc.length).toBe(escopos.length);
    for (const e of escopos) {
      const c = porEscopo.get(e.id)!;
      const datas = derivarDatas(aes.filter((x) => x.escopoId === e.id).map((x) => {
        const a = at.get(x.atendimentoId)!;
        return { estado: a.estado, dataInicio: a.dataInicio, inicioReal: a.inicioReal?.toISOString() ?? null, terminoReal: a.terminoReal?.toISOString() ?? null, executado: { relatorio: x.executadoRelatorio, certificado: x.executadoCertificado, laudo: x.executadoLaudo, art: x.executadoArt } };
      }), hoje, e.conclusaoAdministrativa);
      const previsto = somaDocumentos({ relatorio: e.previstoRelatorio, certificado: e.previstoCertificado, laudo: e.previstoLaudo, art: e.previstoArt });
      const meus = docs.filter((d) => d.escopoId === e.id);
      const liberado = meus.filter((d) => d.tipo !== 'art' && DOCUMENTO_CONTA_LIBERADO.includes(d.estado)).reduce((s, d) => s + d.quantidade, 0);
      const houve = e.dataLiberacao != null || meus.some((d) => d.estado !== 'cancelado' && d.liberacaoTecnicaEm);
      const statusEscopo = calcularStatusEscopo(previsto, datas.executado);
      const fat = faturamento(e.valorCentavos, nes.filter((n) => n.escopoId === e.id && validas.has(n.notaId)).map((n) => n.valorCentavos), e.encerramentoFaturamentoEm != null);
      expect(c).toMatchObject({
        previsto, executado: datas.executado, inicio: datas.inicio, termino: datas.termino, atrasado: datas.atrasado, liberado, statusEscopo, statusSuporte: calcularStatusSuporte(previsto, liberado, houve),
        status: calcularStatus({ cancelado: e.canceladoEm != null, material: e.material, statusEscopo, dataLiberacao: e.dataLiberacao, inicio: datas.inicio, termino: datas.termino, hoje }),
        faturadoCentavos: fat.faturadoCentavos, situacaoFaturamento: fat.situacao, futuro: escopoFuturo(e.mesReferencia, hoje),
      });
      if (e.dataLiberacao && datas.termino) expect(e.dataLiberacao >= datas.termino, e.codigo).toBe(true);
      if (e.valorCentavos != null) expect(fat.faturadoCentavos).toBeLessThanOrEqual(e.valorCentavos);
    }
  });

  it('indicadores têm faixas variadas e períodos vazios', async () => {
    const escopos = new Map((await b.db.select().from(t.escopos)).map((e) => [e.id, e]));
    const prazos = new Map<string, number[]>(), certificados = new Map<string, number>();
    for (const c of calc) {
      const e = escopos.get(c.escopoId)!;
      if (!e.dataLiberacao || e.grupo === 'outros') continue;
      const r = avaliarPrazo({ cancelado: !!e.canceladoEm, previsto: c.previsto, inicial: c.termino, final: e.dataLiberacao });
      if ('dias' in r) { const k = `${e.grupo} ${mesDe(e.dataLiberacao)}`; prazos.set(k, [...(prazos.get(k) ?? []), r.dias]); }
    }
    for (const d of await b.db.select().from(t.documentos)) if (d.tipo === 'certificado' && d.liberacaoTecnicaEm && d.estado !== 'cancelado') { const m = mesDe(d.liberacaoTecnicaEm); certificados.set(m, (certificados.get(m) ?? 0) + d.quantidade); }
    const f = (c: Parameters<typeof definicaoIndicador>[0], v: number | null) => classificar(v, definicaoIndicador(c).faixas);
    const metas = new Map((await b.db.select().from(t.metasVendas)).map((m) => [m.mes, m.valorCentavos]));
    const vendas = new Map<string, number>();
    for (const p of await b.db.select().from(t.propostas)) if (p.estado === 'aprovada') { const m = mesDe(dataSP(p.decididaEm!)); vendas.set(m, (vendas.get(m) ?? 0) + p.totalCentavos); }
    const obtido = {
      prazos: new Set([...prazos.values()].map((d) => f('prazo_eletrica', mediaDias(d)))), certificados: new Set([...certificados.values()].map((v) => f('certificados_emitidos', v))),
      vendas: new Set([...vendas].map(([m, v]) => f('vendas_meta', vendasSobreMeta(v, metas.get(m) ?? null)))),
    };
    expect(obtido.prazos.size).toBeGreaterThanOrEqual(3);
    expect(obtido.certificados.size).toBeGreaterThanOrEqual(3);
    for (const x of ['A', 'B', 'C', 'D', null] as const) expect(obtido.vendas.has(x)).toBe(true);
  });

  it('o técnico tem atendimentos hoje e as assinaturas conferem', async () => {
    const meus = await b.db.select({ estado: t.atendimentos.estado, papel: t.atendimentoEquipe.papel }).from(t.atendimentos).innerJoin(t.atendimentoEquipe, eq(t.atendimentoEquipe.atendimentoId, t.atendimentos.id))
      .innerJoin(t.usuarios, eq(t.usuarios.profissionalId, t.atendimentoEquipe.profissionalId)).where(sql`${t.usuarios.email} = 'tecnico@demo.rrvm' and ${t.atendimentos.dataInicio} = ${hoje}`);
    expect(meus.map((m) => `${m.estado}/${m.papel}`).sort()).toEqual(['em_andamento/responsavel', 'encaminhado/responsavel', 'pausado/auxiliar']);
    const [a] = await b.db.select().from(t.assinaturas).innerJoin(t.registrosCampo, eq(t.registrosCampo.atendimentoId, t.assinaturas.atendimentoId)).innerJoin(t.anexos, sql`${t.anexos.atendimentoId} = ${t.assinaturas.atendimentoId} and ${t.anexos.finalidade} = 'foto'`).limit(1);
    const fotos = await b.db.select().from(t.anexos).where(sql`${t.anexos.atendimentoId} = ${a!.assinaturas.atendimentoId} and ${t.anexos.finalidade} in ('foto','checklist','avaria')`);
    expect(hashConteudoAssinado(a!.registros_campo.registro, fotos)).toBe(a!.assinaturas.conteudoSha256);
    const [r] = await b.db.select().from(t.retratos).limit(1);
    const chaves = (v: unknown): string[] => (v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => [...(Array.isArray(v) ? [] : [k]), ...chaves(x)]) : []);
    expect(chaves(JSON.parse(r!.conteudo)).filter((k) => CHAVES_PROIBIDAS_CAMPO.test(k))).toEqual([]);
    await expect(b.db.delete(t.retratos)).rejects.toThrow();
  });
  it('a agenda tem um só conflito, o proposital, nos próximos dias', async () => {
    const equipe = await b.db.select().from(t.atendimentoEquipe);
    const reservas = (await b.db.select().from(t.atendimentos)).map((x) => ({ id: x.id, estado: x.estado, dataInicio: x.dataInicio, dataFim: x.dataFim, horaInicio: x.horaInicio, horaFim: x.horaFim, veiculoId: x.veiculoId, profissionalIds: equipe.filter((e) => e.atendimentoId === x.id).map((e) => e.profissionalId) }));
    // Concluído, cancelado e não realizado não conflitam, dos dois lados.
    const abertas = reservas.filter((r) => ['agendado', 'encaminhado', 'em_andamento', 'pausado'].includes(r.estado));
    const pares = abertas.flatMap((r) => acharConflitos(r, abertas).map((c) => [r.id, c.atendimentoId].sort().join()));
    expect(new Set(pares).size).toBe(1);
    const r = abertas.find((x) => pares[0]!.startsWith(x.id))!;
    expect(r.dataInicio > hoje && r.dataInicio <= somarDias(hoje, 14)).toBe(true);
  });
  it('recusa produção e banco com dados', async () => {
    await expect(semear(b.db, { pastaAnexos: null })).rejects.toThrow(/banco vazio/);
    const antes = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try { await expect(semear(b.db, { pastaAnexos: null })).rejects.toThrow(/produção/); } finally { process.env.NODE_ENV = antes; }
  });
});
