import { CHAVES_PROIBIDAS_CAMPO, hojeSP, mesDe, registroVazio, somarDias } from '@rrvm/shared';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as t from '../src/db/schema.ts';
import { type Ambiente, aprovada, arquivoPdf, assinaturaPng, chaves, envio, executar, imagem, momento, previsto, servicoPorNome, subir, uuid } from './apoio.ts';

let a: Ambiente;
beforeAll(async () => { a = await subir(); }, 120_000);
afterAll(() => a.fechar());
const hoje = hojeSP();

describe('fluxo completo', () => {
  let osId = '', escopoId = '', at1 = '', docs: string[] = [];
  const params = () => ({ id: escopoId });
  const escopo = () => a.ok('admin', 'escopos.obter', { params: params() });

  it('proposta: subtotal, desconto e total; aprovar duas vezes ao mesmo tempo cria uma OS', async () => {
    const s = await servicoPorNome(a, 'Insp.');
    const c = await a.ok('comercial', 'clientes.criar', { corpo: { razaoSocial: 'Metalúrgica Fictícia Ltda' } });
    const p = await a.ok('comercial', 'propostas.criar', { corpo: { clienteId: c.id, tipo: 'SPOT', validade: hoje, desconto: { tipo: 'percentual', valor: 500 }, itens: [{ servicoId: s.id, unitarioCentavos: 14900, previsto: previsto(3) }, { servicoId: s.id, unitarioCentavos: 100000, previsto: previsto(1) }] } });
    expect([p.subtotalCentavos, p.descontoCentavos, p.totalCentavos]).toEqual([114900, 5745, 109155]);
    expect(p.itens.map((i) => i.liquidoCentavos).reduce((x, y) => x + y)).toBe(109155);
    const e = await a.ok('comercial', 'propostas.enviar', { params: { id: p.id }, corpo: { versao: p.versao } });
    const duplas = await Promise.all([1, 2, 3].map(() => a.chamar('comercial', 'propostas.aprovar', { params: { id: p.id }, corpo: { versao: e.versao } })));
    expect(duplas.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(new Set(duplas.map((r) => r.corpo.os!.id)).size).toBe(1);
    osId = duplas[0]!.corpo.os!.id;
    const os = await a.ok('admin', 'os.obter', { params: { id: osId } });
    expect(os.escopos.map((x) => x.codigo)).toEqual([`${p.numero}A`, `${p.numero}B`]);
    expect(os.totais).toEqual({ subtotalCentavos: 114900, descontoCentavos: 5745, totalCentavos: 109155 });
    escopoId = os.escopos[0]!.id;
    const x = await escopo();
    expect(x).toMatchObject({ status: 'agendar', statusSuporte: null, valorCentavos: 14155, dataEnvioEscopo: hoje, previstoTotal: 3 });
    expect(x.atividades.length).toBeGreaterThan(0);
    // Editar aprovada: 409 sem mudar nada.
    const r = await a.chamar('comercial', 'propostas.enviar', { params: { id: p.id }, corpo: { versao: duplas[0]!.corpo.versao } });
    expect([r.status, r.corpo.erro!.codigo]).toEqual([409, 'transicao_invalida']);
  });

  it('1ª visita parcial não cai em Reagendar enquanto a 2ª está aberta', async () => {
    const c = await executar(a, osId, [{ escopoId, relatorio: 1 }], { auxiliar: 'auxiliar' });
    at1 = c.id;
    expect(c.estado).toBe('concluido');
    expect(c.retratos).toHaveLength(1);
    expect((await escopo()).status).toBe('reagendar');
    const at = await a.ok('planejamento', 'atendimentos.criar', { corpo: { osId, escopoIds: [escopoId], responsavelId: a.ids.tecnico!.profissional, dataInicio: somarDias(hoje, 2), dataFim: somarDias(hoje, 3) } });
    expect((await escopo()).status).toBe('em_atendimento');
    // Em agendado, o técnico ainda não vê.
    expect((await a.chamar('tecnico', 'campo.obter', { params: { id: at.id } })).status).toBe(404);
    const v2 = await a.ok('planejamento', 'atendimentos.encaminhar', { params: { id: at.id }, corpo: { versao: at.versao } });
    expect((await a.ok('tecnico', 'notificacoes.listar')).itens.some((n) => n.link === `/campo/${at.id}`)).toBe(true);

    // Envio offline em série, cada um repetido: mesmo efeito, mesma resposta.
    const p = { id: at.id };
    const repetir = async <N extends 'campo.iniciar' | 'campo.salvarRegistro' | 'campo.concluir'>(nome: N, corpo: object) => {
      const [x, y] = await Promise.all([a.ok('tecnico', nome, { params: p, corpo }), a.ok('tecnico', nome, { params: p, corpo })]);
      expect(y).toEqual(x);
      expect(await a.ok('tecnico', nome, { params: p, corpo })).toEqual(x);
      return x;
    };
    let c2 = await repetir('campo.iniciar', { ...envio(), versao: v2.versao, ...momento(20) });
    const foto = { ...envio(), id: uuid(), finalidade: 'foto' };
    const arq = [{ campo: 'arquivo', nome: 'foto.jpg', tipo: 'image/jpeg', conteudo: await imagem() }];
    const f1 = await a.ok('tecnico', 'campo.enviarFoto', { params: p, corpo: foto, arquivos: arq });
    expect(await a.ok('tecnico', 'campo.enviarFoto', { params: p, corpo: foto, arquivos: arq })).toEqual(f1);
    c2 = await repetir('campo.salvarRegistro', { ...envio(), versao: c2.versao, registro: { ...registroVazio(), descricao: 'Segunda visita', checklist: c2.checklist.map((i) => ({ id: i.id, concluido: true })), executados: [{ escopoId, relatorio: 2, certificado: 0, laudo: 0 }] } });
    const semAssinar = await a.chamar('tecnico', 'campo.concluir', { params: p, corpo: { ...envio(), versao: c2.versao, ...momento(1) } });
    expect(semAssinar.status).toBe(422);
    expect(semAssinar.corpo.erro!.campos!.map((x) => x.caminho)).toEqual(['assinaturas.tecnico', 'assinaturas.cliente']);
    const idsAp = { hora: uuid(), km: uuid() };
    await a.ok('tecnico', 'campo.salvarApontamento', { params: p, corpo: { ...envio(), profissionalId: a.ids.tecnico!.profissional, versao: 0, horas: [{ id: idsAp.hora, inicio: momento(20).em, fim: momento(5).em }], deslocamentos: [{ id: idsAp.km, data: hoje, kmInicialMetros: 1000, kmFinalMetros: 21000 }] } });
    for (const papel of ['tecnico', 'cliente']) await a.ok('tecnico', 'campo.assinar', { params: p, corpo: { ...envio(), versao: c2.versao, papel, nome: 'Fulano Teste', imagemPng: await assinaturaPng(), emAparelho: new Date().toISOString(), offline: true, textoAceiteVersao: 1 } });
    // Mudou depois de assinar: as assinaturas deixam de valer.
    const c3 = await a.ok('tecnico', 'campo.salvarRegistro', { params: p, corpo: { ...envio(), versao: c2.versao, registro: { ...c2.registro, observacoes: 'mudou' } } });
    expect(c3.assinaturas.map((s) => s.valida)).toEqual([false, false]);
    for (const papel of ['tecnico', 'cliente']) await a.ok('tecnico', 'campo.assinar', { params: p, corpo: { ...envio(), versao: c3.versao, papel, nome: 'Fulano Teste', imagemPng: await assinaturaPng(), emAparelho: new Date().toISOString(), offline: true, textoAceiteVersao: 1 } });
    const fim = await repetir('campo.concluir', { ...envio(), versao: c3.versao, ...momento(1) });
    expect(fim.assinaturas.every((s) => s.valida)).toBe(true);
    const [n] = await a.db.select({ retratos: sql<number>`(select count(*)::int from retratos where atendimento_id = ${at.id})`, fotos: sql<number>`(select count(*)::int from anexos where atendimento_id = ${at.id} and finalidade = 'foto')`, horas: sql<number>`(select count(*)::int from apontamento_horas)` }).from(t.configuracoes);
    expect(n).toEqual({ retratos: 1, fotos: 1, horas: 1 });
    expect(await escopo()).toMatchObject({ status: 'relatorio', statusEscopo: 'finalizado', executadoTotal: 3, inicio: hoje, termino: hoje });
  });

  it('o mesmo clientRequestId em outra ação é recusado', async () => {
    const e = envio();
    const at = await a.ok('planejamento', 'atendimentos.criar', { corpo: { osId, escopoIds: [escopoId], responsavelId: a.ids.tecnico!.profissional, dataInicio: somarDias(hoje, 20), dataFim: somarDias(hoje, 20), encaminhar: true } });
    const oc = { ...e, tipo: 'atraso', texto: 'Trânsito', em: new Date().toISOString() };
    const o1 = await a.ok('tecnico', 'campo.registrarOcorrencia', { params: { id: at.id }, corpo: oc });
    expect(await a.ok('tecnico', 'campo.registrarOcorrencia', { params: { id: at.id }, corpo: oc })).toEqual(o1);
    expect((await a.chamar('tecnico', 'campo.naoRealizado', { params: { id: at.id }, corpo: { ...e, versao: at.versao, motivo: 'local fechado' } })).status).toBe(422);
    await a.ok('tecnico', 'campo.naoRealizado', { params: { id: at.id }, corpo: { ...envio(), versao: at.versao, motivo: 'local fechado' } });
    expect((await escopo()).status).toBe('relatorio'); // não realizado não conta
  });

  it('retrato confere com o SHA-256 e a reabertura cria revisão nova sem mexer na antiga', async () => {
    const r = await a.ok('planejamento', 'atendimentos.retrato', { params: { id: at1, revisao: '1' } });
    expect(r.conteudo.assinaturas).toHaveLength(2);
    expect(r.conteudo.assinaturas[0]).toMatchObject({ textoAceiteVersao: 1, ip: expect.any(String) });
    let x = await a.ok('planejamento', 'atendimentos.obter', { params: { id: at1 } });
    x = await a.ok('planejamento', 'atendimentos.reabrir', { params: { id: at1 }, corpo: { versao: x.versao, motivo: 'Faltou uma foto' } });
    expect(x).toMatchObject({ estado: 'em_andamento', revisao: 2, assinaturas: [] });
    expect((await escopo()).status).toBe('em_atendimento');
    const semNova = await a.chamar('tecnico', 'campo.concluir', { params: { id: at1 }, corpo: { ...envio(), versao: x.versao, ...momento(0) } });
    expect(semNova.status).toBe(422);
    for (const papel of ['tecnico', 'cliente']) await a.ok('tecnico', 'campo.assinar', { params: { id: at1 }, corpo: { ...envio(), versao: x.versao, papel, nome: 'De novo', imagemPng: await assinaturaPng(), emAparelho: new Date().toISOString(), offline: false, textoAceiteVersao: 1 } });
    await a.ok('tecnico', 'campo.concluir', { params: { id: at1 }, corpo: { ...envio(), versao: x.versao, ...momento(0) } });
    expect(await a.ok('planejamento', 'atendimentos.retrato', { params: { id: at1, revisao: '1' } })).toEqual(r);
    expect((await a.ok('planejamento', 'atendimentos.retrato', { params: { id: at1, revisao: '2' } })).motivoReabertura).toBe('Faltou uma foto');
  });

  it('documentos: limite pelo executado, liberação parcial do Suporte, bytes conferidos e versão imutável', async () => {
    const registrar = (quantidade: number, tipo = 'relatorio') => a.chamar('planejamento', 'documentos.registrar', { params: params(), corpo: { tipo, quantidade, titulo: `Rel. ${quantidade}` } });
    const d1 = (await registrar(2)).corpo;
    expect((await registrar(2)).status).toBe(422);
    const d2 = (await registrar(1)).corpo;
    expect((await registrar(1, 'certificado')).status).toBe(422);
    docs = [d1.id, d2.id];
    const falso = await a.chamar('planejamento', 'documentos.enviarArquivo', { params: { id: d1.id }, corpo: { versao: 1 }, arquivos: [{ campo: 'arquivo', nome: 'x.pdf', tipo: 'application/pdf', conteudo: Buffer.from('<html>') }] });
    expect(falso.status).toBe(415);
    for (const id of docs) expect((await a.ok('planejamento', 'documentos.enviarArquivo', { params: { id }, corpo: { versao: 1 }, arquivos: arquivoPdf })).revisaoAtual).toBe(1);

    let e = await escopo();
    expect(e.statusSuporte).toBeNull();
    expect((await a.chamar('planejamento', 'escopos.liberarTecnicamente', { params: params(), corpo: { versao: e.versao, tipo: 'total', data: somarDias(hoje, -1) } })).status).toBe(422);
    e = await a.ok('planejamento', 'escopos.liberarTecnicamente', { params: params(), corpo: { versao: e.versao, tipo: 'total', data: hoje } });
    expect(e).toMatchObject({ status: 'finalizado', statusSuporte: 'pendencia', dataLiberacao: hoje });
    const revisar = async (id: string) => a.ok('suporte', 'documentos.iniciarRevisao', { params: { id }, corpo: { versao: (await a.ok('suporte', 'documentos.obter', { params: { id } })).versao } });
    let r = await revisar(d1.id);
    r = await a.ok('suporte', 'documentos.liberar', { params: { id: d1.id }, corpo: { versao: r.versao } });
    expect(r).toMatchObject({ estado: 'liberado', diasRevisao: 0, liberadoEm: hoje });
    expect(await escopo()).toMatchObject({ liberadoTotal: 2, statusSuporte: 'pendencia' });
    // Pendência → quem não é o destino não corrige.
    let p = await revisar(d2.id);
    p = await a.ok('suporte', 'documentos.apontarPendencia', { params: { id: d2.id }, corpo: { versao: p.versao, destino: 'planejamento', motivo: 'Falta assinatura' } });
    expect((await a.chamar('suporte', 'documentos.corrigir', { params: { id: d2.id }, corpo: { versao: p.versao, motivo: 'corrigido' }, arquivos: arquivoPdf })).status).toBe(403);
    p = await a.ok('planejamento', 'documentos.corrigir', { params: { id: d2.id }, corpo: { versao: p.versao, motivo: 'corrigido' }, arquivos: arquivoPdf });
    expect(p).toMatchObject({ estado: 'aguardando_revisao', revisaoAtual: 2, pendencia: null });
    expect((await a.ok('suporte', 'suporte.fila', { query: { etapa: 'a_revisar' } })).itens.map((i) => i.escopo.id)).toContain(escopoId);
    await expect(a.db.update(t.documentoRevisoes).set({ motivo: 'x' }).where(eq(t.documentoRevisoes.documentoId, d1.id))).rejects.toThrow();
  });

  it('envio com pendência pede confirmação com motivo; nota parcial, saldo, e cancelamento devolve', async () => {
    let e = await escopo();
    const enviar = (extra = {}) => a.chamar('suporte', 'escopos.enviarControladoria', { params: params(), corpo: { versao: e.versao, data: hoje, ...extra } });
    const pedido = await enviar();
    expect([pedido.status, pedido.corpo.erro!.confirmacoes![0]!.codigo]).toEqual([409, 'envio_com_pendencia']);
    expect((await enviar({ confirmacoes: ['envio_com_pendencia'] })).status).toBe(409);
    e = (await enviar({ confirmacoes: ['envio_com_pendencia'], motivoConfirmacao: 'Cliente pediu parcial' })).corpo;
    expect(e.envioControladoria).toBe(hoje);
    const os = await a.ok('admin', 'os.obter', { params: { id: osId } });
    const nota = (numero: string, valor: number, extra = {}) => a.chamar('controladoria', 'notas.criar', { corpo: { emitenteCnpj: '11222333000181', tipo: 'servico', numero, dataEmissao: hoje, clienteId: os.cliente.id, valorBrutoCentavos: valor, retencoes: [{ tributo: 'iss', valorCentavos: 100 }], alocacoes: [{ escopoId, valorCentavos: valor }], ...extra } });
    const n1 = await nota('0101', 4000);
    expect(n1.corpo).toMatchObject({ numero: '0101', liquidoCentavos: 3900 });
    expect((await nota('0101', 100)).corpo.erro!.codigo).toBe('duplicado');
    expect((await nota('102', 10156)).status).toBe(422);
    // Duas notas simultâneas que juntas passam do saldo: só uma entra.
    const corrida = await Promise.all([nota('201', 10000), nota('202', 10000)]);
    expect(corrida.map((r) => r.status).sort()).toEqual([200, 422]);
    const lista = await a.ok('controladoria', 'faturamento.listar', { query: { situacao: ['parcial'] } });
    expect(lista.itens[0]).toMatchObject({ faturadoCentavos: 14000, saldoCentavos: 155, situacao: 'parcial' });
    expect((await a.chamar('comercial', 'escopos.alterarValor', { params: params(), corpo: { versao: e.versao, valorCentavos: 13999, motivo: 'desconto depois' } })).status).toBe(422);
    const c = await a.ok('controladoria', 'notas.cancelar', { params: { id: n1.corpo.id }, corpo: { versao: 1, data: hoje, motivo: 'Emitida errada' } });
    expect(c.status).toBe('cancelada');
    expect((await a.ok('controladoria', 'faturamento.listar')).itens.find((i) => i.escopo.id === escopoId)).toMatchObject({ faturadoCentavos: 10000, saldoCentavos: 4155 });
    // Suporte vê número e data, nunca valor.
    const ns = await a.ok('suporte', 'notas.obter', { params: { id: n1.corpo.id } });
    expect([...chaves(ns)].filter((k) => /centavos|retenc|aloca|emitente/i.test(k))).toEqual([]);
  });

  it('indicadores: a composição reproduz o valor', async () => {
    const mes = mesDe(hoje);
    const painel = await a.ok('qualidade', 'indicadores.painel', { query: { mes } });
    expect(painel.indicadores).toHaveLength(21);
    const v = (c: string) => painel.indicadores.find((i) => i.codigo === c)!;
    expect(v('prazo_inspecao')).toMatchObject({ valor: 0, faixa: 'A', considerados: 1, parcial: true });
    expect(v('prazo_suporte')).toMatchObject({ valor: 0, considerados: 1 });
    expect(v('relatorios_emitidos').valor).toBe(3);
    expect(v('laudos_finalizados').valor).toBe(2);
    expect(v('certificados_emitidos').valor).toBe(0); // houve documento no mês: zero de verdade
    expect(v('prazo_eletrica')).toMatchObject({ valor: null, faixa: null });
    expect(v('vendas_meta').valor).toBeNull();
    await a.ok('diretoria', 'metas.salvar', { params: { mes }, corpo: { valorCentavos: 100000, versao: null } });
    expect((await a.ok('qualidade', 'indicadores.painel')).indicadores.find((i) => i.codigo === 'vendas_meta')!.valor).toBe(109.2);
    for (const i of painel.indicadores.filter((x) => x.origem === 'automatico')) {
      const { itens } = await a.ok('admin', 'indicadores.composicao', { params: { codigo: i.codigo }, query: { periodo: mes, incluidos: true, porPagina: 100 } });
      expect(itens.length).toBe(i.considerados);
      if (i.unidade === 'quantidade' && i.valor != null) expect(itens.reduce((s, x) => s + x.quantidade!, 0)).toBe(i.valor);
      if (i.unidade === 'dias' && i.valor != null) expect(Math.round((itens.reduce((s, x) => s + x.dias!, 0) / itens.length) * 10) / 10).toBe(i.valor);
    }
    // Qualidade não lê preços: a composição de vendas vem sem valor.
    expect([...chaves(await a.ok('qualidade', 'indicadores.composicao', { params: { codigo: 'vendas_meta' }, query: { periodo: mes } }))]).not.toContain('valorCentavos');
  });

  it('custo incompleto sem tarifa; tarifa nova preenche só o que faltava', async () => {
    let c = await a.ok('controladoria', 'custos.obterEscopo', { params: params() });
    expect(c).toMatchObject({ incompleto: true, realizadoCentavos: null, margemCentavos: null });
    await a.ok('controladoria', 'custos.criarTarifa', { corpo: { tipo: 'hora', valorCentavos: 6000, vigenciaInicio: hoje } });
    await a.ok('controladoria', 'custos.criarTarifa', { corpo: { tipo: 'km', valorCentavos: 137, vigenciaInicio: hoje } });
    c = await a.ok('controladoria', 'custos.obterEscopo', { params: params() });
    expect(c).toMatchObject({ incompleto: false, realizadoCentavos: 1500 + 2740 });
    expect((await a.chamar('controladoria', 'custos.criarTarifa', { corpo: { tipo: 'hora', valorCentavos: 1, vigenciaInicio: hoje } })).status).toBe(409);
    await a.ok('controladoria', 'custos.criarTarifa', { corpo: { tipo: 'hora', profissionalId: a.ids.tecnico!.profissional, valorCentavos: 99999, vigenciaInicio: hoje } });
    expect((await a.ok('controladoria', 'custos.obterEscopo', { params: params() })).realizadoCentavos).toBe(4240);
  });

  it('envio ao cliente é por documento e só fecha com tudo enviado', async () => {
    await a.ok('suporte', 'escopos.enviarCliente', { params: params(), corpo: { documentoIds: [docs[0]!], data: hoje } });
    expect((await escopo()).envioCliente).toBeNull();
    let d = await a.ok('suporte', 'documentos.obter', { params: { id: docs[1]! } });
    d = await a.ok('suporte', 'documentos.iniciarRevisao', { params: { id: d.id }, corpo: { versao: d.versao } });
    await a.ok('suporte', 'documentos.liberar', { params: { id: d.id }, corpo: { versao: d.versao } });
    await a.ok('suporte', 'escopos.enviarCliente', { params: params(), corpo: { documentoIds: [d.id], data: hoje } });
    expect(await escopo()).toMatchObject({ envioCliente: hoje, statusSuporte: 'finalizado', liberadoTotal: 3 });
    expect((await a.ok('qualidade', 'indicadores.painel')).indicadores.find((i) => i.codigo === 'clientes_finalizados')!.valor).toBe(1);
  });

  it('técnico: nenhuma chave de preço em lugar nenhum e recurso alheio é 404', async () => {
    for (const nome of ['campo.obter'] as const) for (const id of [at1]) {
      const r = await a.ok('tecnico', nome, { params: { id } });
      expect([...chaves(r)].filter((k) => CHAVES_PROIBIDAS_CAMPO.test(k))).toEqual([]);
      expect(JSON.stringify(r)).not.toMatch(/14155|14900/);
    }
    for (const situacao of ['abertos', 'concluidos']) expect([...chaves(await a.ok('tecnico', 'campo.listar', { query: { situacao } }))].filter((k) => CHAVES_PROIBIDAS_CAMPO.test(k))).toEqual([]);
    const foto = (await a.ok('tecnico', 'campo.obter', { params: { id: at1 } })).assinaturas[0]!.url;
    expect((await a.app.inject({ url: foto, cookies: { rrvm_sessao: a.cookies.get('tecnico')! } })).statusCode).toBe(200);
    expect((await a.app.inject({ url: foto, cookies: { rrvm_sessao: a.cookies.get('tecnico2')! } })).statusCode).toBe(404);
    const e = envio();
    const outro = { params: { id: at1 } };
    expect((await a.chamar('tecnico2', 'campo.obter', outro)).status).toBe(404);
    expect((await a.chamar('tecnico2', 'atendimentos.pdf', outro)).status).toBe(404);
    expect((await a.chamar('tecnico2', 'campo.iniciar', { ...outro, corpo: { ...e, versao: 1, ...momento() } })).status).toBe(404);
    expect((await a.chamar('tecnico2', 'campo.salvarRegistro', { ...outro, corpo: { ...e, versao: 1, registro: registroVazio() } })).status).toBe(404);
    expect((await a.chamar('tecnico2', 'campo.salvarApontamento', { ...outro, corpo: { ...e, versao: 0, profissionalId: a.ids.tecnico2!.profissional } })).status).toBe(404);
    expect((await a.chamar('tecnico2', 'campo.removerFoto', { params: { id: at1, anexoId: uuid() } })).status).toBe(404);
    expect((await a.chamar('tecnico2', 'campo.enviarFoto', { ...outro, corpo: { ...e, id: uuid(), finalidade: 'foto' }, arquivos: [{ campo: 'arquivo', nome: 'a.jpg', tipo: 'image/jpeg', conteudo: await imagem() }] })).status).toBe(404);
    expect((await a.chamar('tecnico2', 'documentos.obter', { params: { id: docs[0]! } })).status).toBe(404);
    expect((await a.chamar('tecnico2', 'documentos.registrar', { params: params(), corpo: { tipo: 'relatorio', quantidade: 1, atendimentoId: at1 } })).status).toBe(404);
    // Horas e despesas: o Comercial lê a execução, mas não os apontamentos.
    const segundo = (await a.ok('tecnico', 'campo.listar', { query: { situacao: 'concluidos' } })).map((x) => x.id);
    for (const id of segundo) for (const p of ['comercial', 'suporte', 'qualidade']) expect((await a.ok(p, 'campo.obter', { params: { id } })).apontamentos).toEqual([]);
    expect((await Promise.all(segundo.map((id) => a.ok('tecnico', 'campo.obter', { params: { id } })))).some((x) => x.apontamentos.some((y) => y.horas.length))).toBe(true);
    // Auxiliar lê, mas não conclui nem registra.
    expect((await a.chamar('auxiliar', 'campo.obter', outro)).status).toBe(200);
    expect((await a.chamar('auxiliar', 'campo.pausar', { ...outro, corpo: { ...e, versao: 1, motivo: 'almoço', ...momento() } })).status).toBe(403);
    expect((await a.ok('tecnico2', 'busca', { query: { q: 'Metal' } }))).toEqual([]);
    expect((await a.ok('tecnico', 'busca', { query: { q: 'Metal' } })).every((r) => r.tipo === 'atendimento')).toBe(true);
  });

  it('PDF: com desconto visível, sem preço para quem não pode', async () => {
    const pdf = await a.chamar('comercial', 'os.pdf', { params: { id: osId }, query: { precos: true } });
    expect(pdf.status).toBe(200);
    expect(pdf.bruto.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await a.chamar('planejamento', 'os.pdf', { params: { id: osId }, query: { precos: true } })).status).toBe(403);
    expect((await a.chamar('planejamento', 'os.pdf', { params: { id: osId } })).status).toBe(200);
    expect((await a.chamar('tecnico', 'atendimentos.pdf', { params: { id: at1 } })).status).toBe(200);
  });

  it('linha do tempo e histórico não mostram valor a quem não pode', async () => {
    let e = await escopo();
    e = await a.ok('comercial', 'escopos.alterarValor', { params: params(), corpo: { versao: e.versao, valorCentavos: 20000, motivo: 'acréscimo combinado' } });
    expect((await a.ok('comercial', 'escopos.historico', { params: params() }))[0]!.alteracoes[0]).toMatchObject({ campo: 'valorCentavos', antes: expect.stringContaining('141,55') });
    expect(JSON.stringify(await a.ok('planejamento', 'escopos.historico', { params: params() }))).not.toMatch(/141,55|valorCentavos|acréscimo/);
    const lt = await a.ok('planejamento', 'os.linhaTempo', { params: { id: osId } });
    expect(lt.length).toBeGreaterThan(20);
    expect(JSON.stringify(lt)).not.toMatch(/141,55|20000|acréscimo|"nota"/);
    expect(JSON.stringify(await a.ok('planejamento', 'escopos.obter', { params: params() }))).not.toMatch(/valorCentavos|20000/);
    // Qualidade lê a auditoria sem antes/depois.
    const au = await a.ok('qualidade', 'auditoria.listar', { query: { porPagina: 100 } });
    expect([...chaves(au)].filter((k) => k === 'antes' || k === 'depois')).toEqual([]);
  });

  it('auditoria nunca guarda senha, token nem imagem de assinatura', async () => {
    const tudo = JSON.stringify(await a.db.select().from(t.auditoria));
    expect(tudo).not.toMatch(/scrypt|senha-de-teste|data:image|base64/i);
    expect((await a.db.select().from(t.auditoria).where(and(eq(t.auditoria.entidade, 'escopo'), eq(t.auditoria.entidadeId, escopoId)))).length).toBeGreaterThan(3);
  });
});

describe('dispensa e custo dividido', () => {
  it('cliente ausente conclui com aviso até anexar a via assinada; custo de dois escopos soma o inteiro', async () => {
    const s = await servicoPorNome(a, 'Manut.');
    const { os } = await aprovada(a, [{ servicoId: s.id, unitarioCentavos: 50000, previsto: previsto(1) }, { servicoId: s.id, unitarioCentavos: 70000, previsto: previsto(1) }]);
    const [e1, e2] = os.escopos.map((e) => e.id) as [string, string];
    const material = uuid();
    const c = await executar(a, os.id, [{ escopoId: e1, relatorio: 1 }, { escopoId: e2, relatorio: 1 }], { dispensa: true, registro: { materiaisUsados: [{ id: material, descricao: 'Junta', quantidadeMilesimos: 1000, unidade: 'un' }] },
      antesDeAssinar: async (id) => { await a.ok('tecnico', 'campo.salvarApontamento', { params: { id }, corpo: { ...envio(), profissionalId: a.ids.tecnico!.profissional, versao: 0, despesas: [{ id: uuid(), data: hoje, categoria: 'pedagio', valorDespesaCentavos: 1001, formaPagamento: 'empresa', justificativaSemComprovante: 'sem recibo' }] } }); } });
    expect(c.avisos.map((x) => x.codigo)).toContain('assinatura_pendente');
    let [x1, x2] = await Promise.all([e1, e2].map((id) => a.ok('controladoria', 'custos.obterEscopo', { params: { id } })));
    expect(x1!.incompleto).toBe(true);
    x1 = await a.ok('controladoria', 'custos.salvarLancamentos', { params: { id: e1 }, corpo: { versao: x1!.versao, previstos: [{ tipo: 'hora', descricao: 'Técnico', quantidade: 60, tarifaCentavos: 700 }], materiaisRealizados: [{ id: material, tipo: 'material', descricao: 'Junta', quantidade: 1000, tarifaCentavos: 333 }] } });
    x2 = await a.ok('controladoria', 'custos.obterEscopo', { params: { id: e2 } });
    expect([x1.incompleto, x2.incompleto]).toEqual([false, false]);
    expect(x1.realizadoCentavos! + x2.realizadoCentavos!).toBe(1001 + 333);
    expect(x1).toMatchObject({ previstoCentavos: 700, desvioCentavos: x1.realizadoCentavos! - 700 });
    const [, r2] = await a.ok('controladoria', 'custos.ratear', { params: { id: c.id }, corpo: { versao: x1.rateios[0]!.versao, partes: [{ escopoId: e1, parteBp: 10000 }, { escopoId: e2, parteBp: 0 }] } });
    expect(r2!.realizadoCentavos).toBe(0);
    // Recusar tira do custo.
    const { itens } = await a.ok('controladoria', 'despesas.listar', { query: { osId: os.id } });
    await a.ok('controladoria', 'despesas.recusar', { params: { id: itens[0]!.id }, corpo: { motivo: 'fora da política' } });
    expect((await a.ok('controladoria', 'custos.obterEscopo', { params: { id: e1 } })).realizadoCentavos).toBe(333);
    await a.ok('planejamento', 'atendimentos.anexar', { params: { id: c.id }, corpo: { finalidade: 'via_assinada' }, arquivos: arquivoPdf });
    expect((await a.ok('planejamento', 'atendimentos.obter', { params: { id: c.id } })).assinaturaPendente).toBe(false);
  });
});
