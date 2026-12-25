/** Junta as linhas dos quatro mapas pelo código e decide o que será gravado. Sem banco: tudo aqui é testável. */
import { type Data, diasEntre, type EstadoAtendimento, type EstadoDocumento, type GrupoServico, type MapaImportacao, type Material, normalizarTexto, type TipoProposta } from '@rrvm/shared';
import { sha256 } from '../db/conteudo-assinado.ts';
import { analisarCodigo, type NotaMapa } from './limpeza.ts';
import type { DadosMapa, LinhaMapa } from './mapas.ts';

export type ServicoRef = { id: string; nome: string; grupo: GrupoServico; exigeCampo: boolean; exigeArt: boolean };
export type PlanoEscopo = {
  codigo: string; base: string; indice: number; mesReferencia: string | null; cliente: string; servicoId: string; tipo: TipoProposta; cancelado: boolean; dataEnvioEscopo: Data | null; diasPlanejados: number | null; previsto: number | null;
  material: Material; osPapel: string[]; observacao: string | null; observacaoPlanejamento: string | null; dataLiberacao: Data | null; envioControladoria: Data | null; devolucaoSuporte: Data | null;
  atendimento: { estado: Extract<EstadoAtendimento, 'agendado' | 'em_andamento' | 'concluido'>; dataInicio: Data; dataFim: Data; inicio: Data | null; termino: Data | null; executado: number | null; tecnicos: string[] } | null;
  documento: { estado: EstadoDocumento; quantidade: number; tecnica: Data | null; inicioRevisao: Data | null; liberado: Data | null; enviado: Data | null; responsavel: string | null } | null;
  notas: NotaMapa[];
};
export type Resultado = {
  planos: Map<string, PlanoEscopo & { hash: string }>;
  /** Códigos que não serão gravados. */ revisar: Set<string>;
  /** Avisos nascidos do cruzamento; vão para a primeira linha do mapa indicado. */ avisos: { codigo: string; mapa: MapaImportacao; campo: string | null; mensagem: string }[];
};

export function planejar(linhas: LinhaMapa[], servicos: Map<string, ServicoRef>, ano: number, hoje: Data): Resultado {
  const porCodigo = new Map<string, Partial<Record<MapaImportacao, LinhaMapa[]>>>();
  for (const l of linhas) if (l.codigo) {
    const g = porCodigo.get(l.codigo) ?? {};
    (g[l.mapa] ??= []).push(l);
    porCodigo.set(l.codigo, g);
  }
  const r: Resultado = { planos: new Map(), revisar: new Set(), avisos: [] };
  // A mesma nota aparece em várias linhas; uma data válida em qualquer uma serve para todas.
  const datasNota = new Map<string, Map<Data, number>>(), clienteNota = new Map<string, string>();
  for (const l of linhas) for (const n of l.dados.notas ?? []) if (n.data) { const d = datasNota.get(n.numero) ?? new Map(); d.set(n.data, (d.get(n.data) ?? 0) + 1); datasNota.set(n.numero, d); }

  for (const [codigo, g] of porCodigo) {
    const aviso = (mapa: MapaImportacao, campo: string | null, mensagem: string) => r.avisos.push({ codigo, mapa, campo, mensagem });
    const primeiro = (Object.keys(g) as MapaImportacao[])[0]!;
    const repetido = (Object.entries(g) as [MapaImportacao, LinhaMapa[]][]).find(([, l]) => l.length > 1);
    if (repetido) { r.revisar.add(codigo); aviso(repetido[0], 'erp', `Código repetido no mapa (linhas ${repetido[1].map((l) => l.linha).join(', ')}): nada deste código será gravado`); continue; }
    const d = (m: MapaImportacao): DadosMapa => g[m]?.[0]?.dados ?? {};
    const [co, pl, su, fi] = [d('comercial'), d('planejamento'), d('suporte'), d('controladoria')];
    const cliente = co.cliente ?? pl.cliente, nomeServico = co.servico ?? pl.servico;
    if (!cliente || !nomeServico) { r.revisar.add(codigo); aviso(primeiro, 'erp', 'Código sem cliente e serviço no mapa Comercial nem no Planejamento'); continue; }
    const servico = servicos.get(normalizarTexto(nomeServico));
    if (!servico) { r.revisar.add(codigo); aviso(g.comercial ? 'comercial' : primeiro, 'servico', `Serviço fora do catálogo ("${nomeServico.slice(0, 60)}")`); continue; }
    const { base, indice, mes } = analisarCodigo(codigo, ano);
    const cancelado = !!(co.cancelado || pl.cancelado);
    const tipo: TipoProposta = co.tipo ?? (mes ? 'CONTRATO' : 'SPOT');
    const previsto = co.previsto ?? pl.previsto ?? null;
    const notasObs: string[] = [];

    // Atendimento
    let atendimento: PlanoEscopo['atendimento'] = null;
    let executado = pl.executado ?? null;
    let inicio = pl.inicio && pl.inicio <= hoje ? pl.inicio : null;
    const termino = pl.termino ?? null;
    if (termino && !inicio) { inicio = termino; aviso('planejamento', 'inicio', 'Término sem início: a data do término foi usada nos dois'); }
    if (termino && previsto === 0 && executado == null) { executado = 0; aviso('planejamento', 'executado', 'Executado vazio com previsto 0: gravado como 0'); }
    const planejada = pl.dataPlanejada ?? pl.inicio ?? null;
    const dataInicio = planejada ?? inicio;
    if (dataInicio && (inicio || !cancelado)) {
      const estado = termino ? 'concluido' : inicio ? 'em_andamento' : 'agendado';
      if (inicio && !pl.tecnicos?.length) aviso('planejamento', 'tecnico', 'Atendimento sem técnico: gravado como "Não informado (importação)"');
      atendimento = { estado, dataInicio, dataFim: termino && termino > dataInicio ? termino : dataInicio, inicio, termino, executado, tecnicos: pl.tecnicos ?? [] };
      if (estado === 'em_andamento' && (executado != null || pl.dataLiberacao)) aviso('planejamento', 'termino', 'Tem executado ou liberação, mas não tem término: fica em andamento até alguém concluir');
    } else if (executado != null) {
      aviso('planejamento', 'inicio', `Executado ${executado} sem início nem término: a quantidade foi para a observação`);
      notasObs.push(`Mapa: executado ${executado}, sem datas de início e término.`);
    }

    // Documento em lote
    let documento: PlanoEscopo['documento'] = null;
    if (executado && !cancelado) {
      const envio = su.envioCliente ?? null;
      const outras = [su.inicioRevisao, su.terminoRevisao, envio, su.envioControladoria].filter((x) => x != null).sort();
      const tecnica = pl.dataLiberacao ?? outras[0] ?? null;
      if (!pl.dataLiberacao && tecnica) aviso('suporte', 'dataLiberacao', 'Suporte trabalhou no documento sem data de liberação: usada a primeira data do Suporte só no documento');
      const estado: EstadoDocumento = envio ? 'enviado' : !tecnica ? 'em_elaboracao' : su.inicioRevisao ? 'em_revisao' : 'aguardando_revisao';
      if (!envio && su.terminoRevisao) aviso('suporte', 'envioCliente', 'Revisão terminada sem envio ao cliente: o documento fica em revisão');
      documento = { estado, quantidade: executado, tecnica, inicioRevisao: su.inicioRevisao ?? null, liberado: envio ? (su.terminoRevisao && su.terminoRevisao <= envio ? su.terminoRevisao : envio) : null, enviado: envio, responsavel: su.responsavel ?? null };
      if (documento.liberado && documento.inicioRevisao && documento.liberado < documento.inicioRevisao) documento.inicioRevisao = null;
    } else if (su.envioCliente && !cancelado) aviso('suporte', 'envioCliente', 'Envio ao cliente sem quantidade executada: nenhum documento criado');

    // Notas
    const notas: NotaMapa[] = [];
    for (const n of fi.notas ?? []) {
      const datas = [...(datasNota.get(n.numero) ?? [])].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
      const dono = clienteNota.get(n.numero) ?? cliente;
      if (normalizarTexto(dono) !== normalizarTexto(cliente)) { aviso('controladoria', 'nota', `Nota ${n.numero} já está com outro cliente neste mapa: não foi ligada a este escopo`); notasObs.push(`Mapa: nota ${n.numero} aparece também em outro cliente; conferir.`); continue; }
      if (!datas.length) { aviso('controladoria', 'nota', `Nota ${n.numero} sem data de emissão válida: não foi criada, o número ficou na observação`); notasObs.push(`Mapa: nota ${n.numero} sem data de emissão válida; registrar na Controladoria.`); continue; }
      if (datas.length > 1) aviso('controladoria', 'nota', `Nota ${n.numero} tem datas diferentes no mapa: usada ${datas[0]![0].split('-').reverse().join('/')}`);
      clienteNota.set(n.numero, cliente);
      notas.push({ numero: n.numero, data: datas[0]![0] });
    }
    const envioControladoria = su.envioControladoria ?? fi.envioControladoria ?? null;
    if (su.envioControladoria && fi.envioControladoria && diasEntre(su.envioControladoria, fi.envioControladoria) !== 0) aviso('controladoria', 'envioControladoria', 'Data de envio diferente da do Suporte: usada a do Suporte');
    const obs = [co.observacao && normalizarTexto(co.observacao) !== 'cancelado' ? `Comercial: ${co.observacao}` : null, su.observacao && `Suporte: ${su.observacao}`, fi.observacao && `Controladoria: ${fi.observacao}`, ...notasObs].filter((x) => x).join('\n');
    const plano: PlanoEscopo = {
      codigo, base, indice, mesReferencia: mes, cliente, servicoId: servico.id, tipo, cancelado, dataEnvioEscopo: co.dataEnvioEscopo ?? pl.dataEnvioEscopo ?? null, diasPlanejados: co.diasPlanejados ?? pl.diasPlanejados ?? null, previsto,
      material: pl.material ?? 'nao_aplicavel', osPapel: pl.osPapel ?? [], observacao: obs.slice(0, 2000) || null, observacaoPlanejamento: pl.observacao?.slice(0, 2000) ?? null, dataLiberacao: pl.dataLiberacao ?? null, envioControladoria, devolucaoSuporte: fi.devolucaoSuporte ?? null,
      atendimento, documento, notas,
    };
    r.planos.set(codigo, { ...plano, hash: sha256(JSON.stringify(plano)) });
  }
  return r;
}
