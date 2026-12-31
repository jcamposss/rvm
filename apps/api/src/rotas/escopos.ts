import {
  formatarData, hojeSP, ROTULO_GRUPO_SERVICO, ROTULO_MATERIAL, ROTULO_STATUS, ROTULO_STATUS_SUPORTE, ROTULO_TIPO_PROPOSTA, somaDocumentos,
} from '@rrvm/shared';
import { and, eq, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { Manipuladores } from '../http/registrar.ts';
import { auditar, emIds, exigirConfirmacoes, exigirVersao, isoOuNull, mudancas, notificar, reaisCsv, regra, responderCsv, semPermissao, simNao, tem, transacao, transicaoInvalida, TUDO } from '../nucleo/comum.ts';
import { D } from '../nucleo/documentos.ts';
import {
  alteracoes, cancelarEscopos, colunasPrevisto, contarEscopos, copiarModelo, E, exigirAtivo, gravarEscopo, historiar, historicoEscopo, lerEscopo, lerLinhaEscopo, listarEscopos, proximoCodigo, semDocumentoPrevisto, previstoDe, sincronizarChecklists, travarEscopo,
} from '../nucleo/escopos.ts';
import { conferirEquipamentos, lerEquipamentos, naOrdem } from '../nucleo/equipamentos.ts';
import { alocadosDe, lerFaturamento } from '../nucleo/notas.ts';
import { lerOs, linhaTempo, listarOs, O } from '../nucleo/os.ts';
import { conferirContatoEndereco } from '../nucleo/propostas.ts';
import { faturamento, nomeEquipamento } from '@rrvm/shared';

export const escopos = {
  'os.listar': ({ db, query }) => listarOs(db, query, query),
  'os.csv': async (c) => responderCsv(c, 'os', 'ordens-de-servico', (await listarOs(c.db, c.query, TUDO)).itens, [
    ['OS', (i) => i.numero], ['Código base', (i) => i.codigoBase], ['Cliente', (i) => i.cliente.nome], ['Proposta', (i) => i.proposta?.numero], ['Tipo', (i) => ROTULO_TIPO_PROPOSTA[i.tipo]], ['Criada em', (i) => formatarData(hojeSP(new Date(i.criadoEm)))], ['Escopos', (i) => i.escopos], ['Finalizados', (i) => i.escoposFinalizados], ['Assinatura pendente', (i) => simNao(i.assinaturaPendente)],
  ]),
  'os.obter': (c) => lerOs(c.db, c, c.params.id),
  'os.atualizar': (c) => transacao(c.db, async (tx) => {
    const [o] = await tx.select().from(O).where(eq(O.id, c.params.id)).for('update');
    if (!o) throw naoEncontrado();
    const { versao, ...d } = c.corpo;
    await exigirVersao(o.versao, versao, () => lerOs(tx, c, o.id));
    await conferirContatoEndereco(tx, o.clienteId, d);
    await tx.update(O).set({ ...d, versao: versao + 1 }).where(eq(O.id, o.id));
    const m = mudancas(o, d);
    if (m) await auditar(tx, c, { acao: 'alterar', entidade: 'os', entidadeId: o.id, resumo: 'Alterou contato, endereço ou observação da OS', ...m });
    return lerOs(tx, c, o.id);
  }),
  'os.linhaTempo': (c) => linhaTempo(c.db, c, c.params.id),
  'os.criarEscopo': (c) => transacao(c.db, async (tx) => {
    if (c.corpo.valorCentavos != null && !tem(c, 'escopo_valor:alterar')) throw semPermissao('Seu perfil não define valor.');
    const [o] = await tx.select().from(O).where(eq(O.id, c.params.id)).for('update');
    if (!o) throw naoEncontrado();
    if (o.propostaId && (await tx.select({ e: t.propostas.estado }).from(t.propostas).where(eq(t.propostas.id, o.propostaId)))[0]?.e === 'cancelada') throw transicaoInvalida('A proposta desta OS foi cancelada.');
    const [s] = await tx.select().from(t.servicos).where(eq(t.servicos.id, c.corpo.servicoId));
    if (!s?.ativo) throw regra('Serviço não encontrado ou inativo.', 'servicoId');
    const hoje = hojeSP();
    const ano = Number(hoje.slice(0, 4));
    const { indice, codigo } = await proximoCodigo(tx, o, ano);
    const [n] = await tx.insert(E).values({
      ...copiarModelo(s, { quantidadeMilesimos: 1000, previsto: c.corpo.previsto, diasPlanejados: c.corpo.diasPlanejados }), osId: o.id, codigo, ano, indice, descricao: c.corpo.descricao, motivoAvulso: c.corpo.motivo, dataEnvioEscopo: hoje, valorCentavos: c.corpo.valorCentavos,
    }).returning({ id: E.id });
    await auditar(tx, c, { acao: 'criar', entidade: 'escopo', entidadeId: n!.id, resumo: `Criou o escopo avulso ${codigo}`, motivo: c.corpo.motivo, depois: { codigo, servico: s.nome, valorCentavos: c.corpo.valorCentavos ?? undefined } });
    return lerEscopo(tx, c, n!.id);
  }),

  'escopos.listar': (c) => listarEscopos(c.db, c, c.query, c.query),
  'escopos.contagem': ({ db, query }) => contarEscopos(db, query),
  'escopos.csv': async (c) => {
    const { itens } = await listarEscopos(c.db, c, c.query, TUDO);
    return responderCsv(c, 'escopo', 'escopos', itens, [
      ['Código', (i) => i.codigo], ['Ano', (i) => i.ano], ['OS', (i) => i.os.numero], ['OS de papel', (i) => i.osPapel.join('/')], ['Cliente', (i) => i.cliente.nome], ['Serviço', (i) => i.servico.nome], ['Grupo', (i) => ROTULO_GRUPO_SERVICO[i.grupo]], ['Tipo', (i) => ROTULO_TIPO_PROPOSTA[i.tipo]],
      ['Status', (i) => ROTULO_STATUS[i.status]], ['Suporte', (i) => (i.statusSuporte ? ROTULO_STATUS_SUPORTE[i.statusSuporte] : '')], ['Atrasado', (i) => simNao(i.atrasado)], ['Material', (i) => ROTULO_MATERIAL[i.material]], ['Técnicos', (i) => i.tecnicos.join(', ')], ['Envio do escopo', (i) => formatarData(i.dataEnvioEscopo)],
      ['Data planejada', (i) => formatarData(i.dataPlanejada)], ['Início', (i) => formatarData(i.inicio)], ['Término', (i) => formatarData(i.termino)], ['Dias planejados', (i) => i.diasPlanejados], ['Dias trabalhados', (i) => i.diasTrabalhados], ['Previsto', (i) => i.previsto], ['Executado', (i) => i.executado], ['Liberado', (i) => i.liberado],
      ['Liberação técnica', (i) => formatarData(i.dataLiberacao)], ['Envio ao cliente', (i) => formatarData(i.envioCliente)], ['Envio à Controladoria', (i) => formatarData(i.envioControladoria)], ...(tem(c, 'escopo_valor:ler') ? [['Valor (R$)', (i: (typeof itens)[number]) => reaisCsv(i.valorCentavos)] as [string, (i: (typeof itens)[number]) => number | null]] : []),
    ]);
  },
  'escopos.obter': (c) => lerEscopo(c.db, c, c.params.id),
  'escopos.historico': (c) => historicoEscopo(c.db, c, c.params.id),
  'escopos.atualizar': (c) => transacao(c.db, async (tx) => {
    const { versao, motivo, previsto, equipamentoIds, ...d } = c.corpo;
    const e = await travarEscopo(tx, c, c.params.id, versao);
    exigirAtivo(e);
    if (d.exigeCampo && e.conclusaoAdministrativa) throw regra('Este escopo teve conclusão administrativa. Desfaça a liberação antes de exigir campo.', 'exigeCampo');
    const clienteId = async () => (await tx.select({ id: O.clienteId }).from(O).where(eq(O.id, e.osId)))[0]!.id;
    const escolhidos = equipamentoIds && (await conferirEquipamentos(tx, await clienteId(), equipamentoIds, e.equipamentoIds, 'equipamentoIds'));
    const dados = { ...d, ...(previsto && colunasPrevisto(previsto)), ...(escolhidos && { equipamentoIds: escolhidos }) };
    const nomes = await lerEquipamentos(tx, [...e.equipamentoIds, ...(escolhidos ?? [])]);
    const comTexto = (ids: string[]) => naOrdem(nomes, ids).map((x) => ({ id: x.id, texto: nomeEquipamento(x) }));
    const mudou = alteracoes({ ...e, equipamentos: comTexto(e.equipamentoIds) }, { ...dados, ...(escolhidos && { equipamentos: comTexto(escolhidos) }) });
    if (mudou.length) {
      await gravarEscopo(tx, e, dados);
      await historiar(tx, c, e.id, mudou, motivo);
      if (dados.atividades && mudou.some((m) => m.campo === 'atividades')) await sincronizarChecklists(tx, { id: e.id, atividades: dados.atividades });
      await auditar(tx, c, { acao: 'alterar', entidade: 'escopo', entidadeId: e.id, resumo: `Alterou o escopo ${e.codigo}: ${mudou.map((m) => m.rotulo.toLowerCase()).join(', ')}`, motivo, ...mudancas(e, dados) });
    }
    return lerEscopo(tx, c, e.id);
  }),
  'escopos.alterarValor': (c) => transacao(c.db, async (tx) => {
    const { versao, motivo, valorCentavos } = c.corpo;
    const e = await travarEscopo(tx, c, c.params.id, versao);
    exigirAtivo(e);
    const faturado = ((await alocadosDe(tx, [e.id])).get(e.id) ?? []).reduce((s, n) => s + (n.valorCentavos ?? 0), 0);
    if (valorCentavos < faturado) throw regra('O valor não pode ficar abaixo do que já foi faturado.', 'valorCentavos');
    if (valorCentavos !== e.valorCentavos) {
      await gravarEscopo(tx, e, { valorCentavos });
      await historiar(tx, c, e.id, alteracoes(e, { valorCentavos }), motivo);
      await auditar(tx, c, { acao: 'alterar', entidade: 'escopo', entidadeId: e.id, resumo: `Alterou o valor do escopo ${e.codigo}`, motivo, antes: { valorCentavos: e.valorCentavos }, depois: { valorCentavos } });
    }
    return lerEscopo(tx, c, e.id);
  }),
  'escopos.planejar': (c) => transacao(c.db, async (tx) => {
    const { versao, osPapel, ...d } = c.corpo;
    const e = await travarEscopo(tx, c, c.params.id, versao);
    exigirAtivo(e);
    const papelAtual = (await tx.select({ n: t.escopoOsPapel.numero }).from(t.escopoOsPapel).where(eq(t.escopoOsPapel.escopoId, e.id)).orderBy(t.escopoOsPapel.numero)).map((p) => p.n);
    const papel = osPapel && [...new Set(osPapel)].sort();
    const antes = { ...e, osPapel: papelAtual };
    const depois = { ...d, ...(papel && { osPapel: papel }) };
    const mudou = alteracoes(antes, depois);
    if (mudou.length) {
      await gravarEscopo(tx, e, d);
      if (papel) {
        await tx.delete(t.escopoOsPapel).where(eq(t.escopoOsPapel.escopoId, e.id));
        if (papel.length) await tx.insert(t.escopoOsPapel).values(papel.map((numero) => ({ escopoId: e.id, numero })));
      }
      await historiar(tx, c, e.id, mudou);
      await auditar(tx, c, { acao: 'alterar', entidade: 'escopo', entidadeId: e.id, resumo: `Planejou o escopo ${e.codigo}: ${mudou.map((m) => m.rotulo.toLowerCase()).join(', ')}`, ...mudancas(antes, depois) });
    }
    return lerEscopo(tx, c, e.id);
  }),
  'escopos.cancelar': (c) => transacao(c.db, async (tx) => {
    const e = await travarEscopo(tx, c, c.params.id, c.corpo.versao);
    exigirAtivo(e);
    await cancelarEscopos(tx, c, [e.id], c.corpo.motivo);
    await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Cancelou o escopo ${e.codigo}`, motivo: c.corpo.motivo });
    return lerEscopo(tx, c, e.id);
  }),
  'escopos.reativar': (c) => transacao(c.db, async (tx) => {
    const e = await travarEscopo(tx, c, c.params.id, c.corpo.versao);
    if (!e.canceladoEm) throw transicaoInvalida('Este escopo não está cancelado.');
    const [p] = await tx.select({ estado: t.propostas.estado }).from(t.propostas).innerJoin(O, eq(O.propostaId, t.propostas.id)).where(eq(O.id, e.osId));
    if (p?.estado === 'cancelada') throw regra('A proposta foi cancelada; o escopo não pode voltar.');
    await gravarEscopo(tx, e, { canceladoEm: null, canceladoMotivo: null, canceladoPor: null });
    await historiar(tx, c, e.id, alteracoes({ cancelado: true }, { cancelado: false }), c.corpo.motivo);
    await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Reativou o escopo ${e.codigo}`, motivo: c.corpo.motivo });
    return lerEscopo(tx, c, e.id);
  }),
  'escopos.liberarTecnicamente': (c) => transacao(c.db, async (tx) => {
    const { corpo } = c;
    const e = await travarEscopo(tx, c, c.params.id, corpo.versao);
    exigirAtivo(e);
    const { calc } = await lerLinhaEscopo(tx, e.id);
    const liberar = async (ids: string[], data: string) => {
      if (ids.length) await tx.update(D).set({ estado: 'aguardando_revisao', liberacaoTecnicaEm: sql`coalesce(${D.liberacaoTecnicaEm}, ${data}::date)`, versao: sql`${D.versao} + 1` }).where(emIds(D.id, ids));
    };
    const elaborando = await tx.select({ id: D.id }).from(D).where(and(eq(D.escopoId, e.id), eq(D.estado, 'em_elaboracao'))).orderBy(D.id).for('update');
    let qtd = elaborando.length;
    if (corpo.tipo === 'parcial') {
      if (corpo.documentoIds.some((id) => !elaborando.some((d) => d.id === id))) throw regra('Escolha só documentos deste escopo que estejam em elaboração.', 'documentoIds');
      await liberar(corpo.documentoIds, hojeSP());
      qtd = corpo.documentoIds.length;
      await gravarEscopo(tx, e, {});
      await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Liberação técnica parcial do escopo ${e.codigo} (${qtd} documento(s))`, motivo: corpo.motivo, depois: { documentos: corpo.documentoIds } });
    } else {
      if (e.dataLiberacao) throw transicaoInvalida('Este escopo já teve liberação técnica total.');
      if (!calc.termino) throw regra('Conclua todos os atendimentos antes da liberação total.');
      if (corpo.data < calc.termino) throw regra(`A liberação não pode ser antes do término (${formatarData(calc.termino)}).`, 'data');
      if (calc.previsto == null) throw regra('Informe a quantidade prevista de documentos.', 'previsto');
      if (calc.executado == null || calc.executado < calc.previsto) throw regra('Foi executado menos que o previsto. Agende nova visita ou revise o previsto com motivo.');
      if (calc.executado > calc.previsto && (corpo.motivo?.length ?? 0) < 5) throw regra('Foi executado mais que o previsto. Explique para liberar.', 'motivo');
      await liberar(elaborando.map((d) => d.id), corpo.data);
      await gravarEscopo(tx, e, { dataLiberacao: corpo.data });
      await historiar(tx, c, e.id, alteracoes(e, { dataLiberacao: corpo.data }), corpo.motivo);
      await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Liberação técnica total do escopo ${e.codigo}`, motivo: corpo.motivo, depois: { dataLiberacao: corpo.data, documentos: elaborando.map((d) => d.id) } });
    }
    if (qtd) await notificar(tx, c, { perfis: ['suporte'] }, { tipo: 'documentos_para_revisao', titulo: `${qtd} documento(s) para revisar: ${e.codigo}`, link: `/escopos/${e.id}` });
    return lerEscopo(tx, c, e.id);
  }),
  'escopos.desfazerLiberacao': (c) => transacao(c.db, async (tx) => {
    const e = await travarEscopo(tx, c, c.params.id, c.corpo.versao);
    exigirAtivo(e);
    if (e.envioControladoria) throw regra('O escopo já foi enviado à Controladoria. Desfaça o envio antes.');
    const docs = await tx.select({ id: D.id }).from(D).where(and(eq(D.escopoId, e.id), eq(D.estado, 'aguardando_revisao'), sql`not exists (select 1 from documento_pendencias p where p.documento_id = ${D.id})`)).for('update');
    if (!e.dataLiberacao && !docs.length) throw transicaoInvalida('Não há liberação técnica para desfazer.');
    // A liberação foi um engano: a data não conta nos indicadores 6 e 7.
    if (docs.length) await tx.update(D).set({ estado: 'em_elaboracao', liberacaoTecnicaEm: null, versao: sql`${D.versao} + 1` }).where(emIds(D.id, docs.map((d) => d.id)));
    const dados = { dataLiberacao: null, conclusaoAdministrativa: null };
    await gravarEscopo(tx, e, dados);
    await historiar(tx, c, e.id, alteracoes(e, dados), c.corpo.motivo);
    await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Desfez a liberação técnica do escopo ${e.codigo}`, motivo: c.corpo.motivo, antes: { dataLiberacao: e.dataLiberacao }, depois: { dataLiberacao: null, documentos: docs.map((d) => d.id) } });
    return lerEscopo(tx, c, e.id);
  }),
  'escopos.concluirAdministrativo': (c) => transacao(c.db, async (tx) => {
    const { versao, data, observacao } = c.corpo;
    const e = await travarEscopo(tx, c, c.params.id, versao);
    exigirAtivo(e);
    if (e.exigeCampo) throw regra('Este escopo exige campo. Agende um atendimento.');
    if (e.dataLiberacao || e.conclusaoAdministrativa) throw transicaoInvalida('Este escopo já foi concluído.');
    if ((await tx.select({ id: t.atendimentos.id }).from(t.atendimentos).innerJoin(t.atendimentoEscopos, eq(t.atendimentoEscopos.atendimentoId, t.atendimentos.id)).where(and(eq(t.atendimentoEscopos.escopoId, e.id), notInArray(t.atendimentos.estado, ['cancelado', 'nao_realizado']))).limit(1)).length) throw regra('Este escopo tem atendimento. Conclua ou cancele o atendimento.');
    if (!semDocumentoPrevisto(previstoDe(e))) throw regra(somaDocumentos(previstoDe(e)) == null ? 'Informe o previsto (zero) antes de concluir.' : 'Há documentos previstos. A conclusão administrativa é só para previsto zero.', 'previsto');
    if (e.dataEnvioEscopo && data < e.dataEnvioEscopo) throw regra(`A data não pode ser antes do envio do escopo (${formatarData(e.dataEnvioEscopo)}).`, 'data');
    const dados = { conclusaoAdministrativa: data, dataLiberacao: data, envioControladoria: data };
    await gravarEscopo(tx, e, dados);
    await historiar(tx, c, e.id, alteracoes(e, dados), observacao);
    await notificar(tx, c, { perfis: ['controladoria'] }, { tipo: 'escopo_para_faturar', titulo: `Escopo para faturar: ${e.codigo}`, link: '/faturamento' });
    await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Conclusão administrativa do escopo ${e.codigo}`, motivo: observacao, depois: dados });
    return lerEscopo(tx, c, e.id);
  }),
  'escopos.enviarControladoria': (c) => transacao(c.db, async (tx) => {
    const { versao, data, observacao } = c.corpo;
    const e = await travarEscopo(tx, c, c.params.id, versao);
    exigirAtivo(e);
    if (e.envioControladoria && !e.devolucaoSuporte) throw transicaoInvalida('Este escopo já está na Controladoria.');
    const { calc } = await lerLinhaEscopo(tx, e.id);
    if (!calc.primeiraLiberacao) throw regra('Falta a liberação técnica, parcial ou total.');
    const minima = e.devolucaoSuporte ?? calc.primeiraLiberacao;
    if (data < minima) throw regra(`A data não pode ser antes de ${formatarData(minima)}.`, 'data');
    const conf = exigirConfirmacoes(c.corpo, calc.statusSuporte === 'pendencia' ? [{ codigo: 'envio_com_pendencia', mensagem: 'O Suporte ainda tem documentos pendentes. O faturamento será parcial.', exigeMotivo: true, itens: [{ id: e.id, texto: `${e.codigo}: previsto ${calc.previsto}, liberado ${calc.liberado}` }] }] : []);
    const dados = { envioControladoria: data, devolucaoSuporte: null };
    await gravarEscopo(tx, e, dados);
    const motivo = [conf.motivo, observacao].filter(Boolean).join(' · ') || null;
    await historiar(tx, c, e.id, alteracoes(e, dados), motivo);
    await notificar(tx, c, { perfis: ['controladoria'] }, { tipo: 'escopo_para_faturar', titulo: `Escopo para faturar: ${e.codigo}`, link: '/faturamento' });
    await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Enviou o escopo ${e.codigo} à Controladoria`, motivo, antes: { envioControladoria: e.envioControladoria, devolucaoSuporte: e.devolucaoSuporte }, depois: { ...dados, confirmacoes: conf.confirmacoes } });
    return lerEscopo(tx, c, e.id);
  }),
  'escopos.desfazerEnvioControladoria': (c) => transacao(c.db, async (tx) => {
    const e = await travarEscopo(tx, c, c.params.id, c.corpo.versao);
    exigirAtivo(e);
    if (!e.envioControladoria) throw transicaoInvalida('Este escopo não foi enviado à Controladoria.');
    if ((await alocadosDe(tx, [e.id])).size) throw regra('Há nota válida neste escopo. Cancele a nota antes.');
    const dados = { envioControladoria: null, devolucaoSuporte: null };
    await gravarEscopo(tx, e, { ...dados, encerramentoFaturamentoEm: null, encerramentoFaturamentoMotivo: null, encerramentoFaturamentoPor: null });
    await historiar(tx, c, e.id, alteracoes(e, dados), c.corpo.motivo);
    await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Desfez o envio do escopo ${e.codigo} à Controladoria`, motivo: c.corpo.motivo, antes: { envioControladoria: e.envioControladoria }, depois: dados });
    return lerEscopo(tx, c, e.id);
  }),
  'escopos.enviarCliente': (c) => transacao(c.db, async (tx) => {
    const { documentoIds, data } = c.corpo;
    const e = await travarEscopo(tx, c, c.params.id);
    exigirAtivo(e);
    const docs = await tx.select().from(D).where(and(eq(D.escopoId, e.id), emIds(D.id, documentoIds))).orderBy(D.id).for('update');
    if (docs.length !== documentoIds.length) throw regra('Escolha só documentos deste escopo.', 'documentoIds');
    if (docs.some((d) => d.estado !== 'liberado')) throw transicaoInvalida('Só documento liberado pelo Suporte pode ser marcado como enviado.');
    if (docs.some((d) => data < (d.terminoRevisao ?? d.liberadoEm!))) throw regra('O envio não pode ser antes da liberação do documento.', 'data');
    await tx.update(D).set({ estado: 'enviado', enviadoClienteEm: data, versao: sql`${D.versao} + 1` }).where(emIds(D.id, documentoIds));
    await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Registrou o envio de ${docs.length} documento(s) do escopo ${e.codigo} ao cliente`, depois: { data, documentos: documentoIds } });
    return lerEscopo(tx, c, e.id);
  }),
  'escopos.devolverSuporte': (c) => transacao(c.db, async (tx) => {
    const { versao, data, observacao } = c.corpo;
    const e = await travarParaFaturar(tx, c, c.params.id, versao);
    if (e.devolucaoSuporte) throw transicaoInvalida('Este escopo já foi devolvido ao Suporte.');
    if (data < e.envioControladoria!) throw regra(`A devolução não pode ser antes do envio (${formatarData(e.envioControladoria)}).`, 'data');
    await gravarEscopo(tx, e, { devolucaoSuporte: data });
    await historiar(tx, c, e.id, alteracoes(e, { devolucaoSuporte: data }), observacao);
    await notificar(tx, c, { perfis: ['suporte'] }, { tipo: 'escopo_devolvido', titulo: `Escopo devolvido: ${e.codigo}`, texto: observacao, link: `/escopos/${e.id}` });
    await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Devolveu o escopo ${e.codigo} ao Suporte`, motivo: observacao, depois: { devolucaoSuporte: data } });
    return lerFaturamento(tx, e.id);
  }),
  'escopos.encerrarFaturamento': (c) => transacao(c.db, async (tx) => {
    const e = await travarParaFaturar(tx, c, c.params.id, c.corpo.versao);
    const f = faturamento(e.valorCentavos, ((await alocadosDe(tx, [e.id])).get(e.id) ?? []).map((n) => n.valorCentavos), e.encerramentoFaturamentoEm != null);
    if (f.situacao !== 'a_faturar' && f.situacao !== 'parcial') throw transicaoInvalida(f.situacao === 'valor_nao_informado' ? 'Informe o valor do escopo e das notas antes de encerrar.' : 'Não há saldo aberto para encerrar.');
    await gravarEscopo(tx, e, { encerramentoFaturamentoEm: new Date(), encerramentoFaturamentoMotivo: c.corpo.motivo, encerramentoFaturamentoPor: c.usuario.id });
    await historiar(tx, c, e.id, alteracoes({ faturamentoEncerrado: false }, { faturamentoEncerrado: true }), c.corpo.motivo);
    await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Encerrou o faturamento do escopo ${e.codigo} com saldo`, motivo: c.corpo.motivo, depois: { saldoCentavos: f.saldoCentavos } });
    return lerFaturamento(tx, e.id);
  }),
  'escopos.reabrirFaturamento': (c) => transacao(c.db, async (tx) => {
    const e = await travarParaFaturar(tx, c, c.params.id, c.corpo.versao);
    if (!e.encerramentoFaturamentoEm) throw transicaoInvalida('O faturamento deste escopo não está encerrado.');
    await gravarEscopo(tx, e, { encerramentoFaturamentoEm: null, encerramentoFaturamentoMotivo: null, encerramentoFaturamentoPor: null });
    await historiar(tx, c, e.id, alteracoes({ faturamentoEncerrado: true }, { faturamentoEncerrado: false }), c.corpo.motivo);
    await auditar(tx, c, { acao: 'transicao', entidade: 'escopo', entidadeId: e.id, resumo: `Reabriu o faturamento do escopo ${e.codigo}`, motivo: c.corpo.motivo, antes: { encerradoEm: isoOuNull(e.encerramentoFaturamentoEm) } });
    return lerFaturamento(tx, e.id);
  }),
} satisfies Manipuladores;

/** Rotas da Controladoria respondem FaturamentoLista, inclusive em conflito de versão. */
async function travarParaFaturar(tx: Db, c: Parameters<typeof travarEscopo>[1], id: string, versao: number) {
  const e = await travarEscopo(tx, c, id);
  await exigirVersao(e.versao, versao, () => lerFaturamento(tx, id));
  exigirAtivo(e);
  if (!e.envioControladoria) throw transicaoInvalida('Este escopo ainda não foi enviado à Controladoria.');
  return e;
}
