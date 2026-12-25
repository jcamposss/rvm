/** Do Excel para linhas limpas. O código ERP é a única ligação entre os mapas; o nº da linha serve só para a pessoa achar no arquivo. */
import { type Data, type MapaImportacao, type Material, normalizarCodigo, normalizarTexto } from '@rrvm/shared';
import { erroDaCelula, lerData, lerInteiro, lerMaterial, lerTexto, type Lido, parearNotas, type NotaMapa, separarNomes, separarOs, vazia } from './limpeza.ts';
import { type Aba, type Celula, ErroPlanilha, lerPlanilha, LIMITES } from './xlsx.ts';

export type Problema = { campo: string | null; mensagem: string };
/** Tudo opcional: cada mapa traz a sua parte. */
export type DadosMapa = {
  cliente?: string | null; servico?: string | null; tipo?: 'SPOT' | 'CONTRATO' | null; cancelado?: boolean; dataEnvioEscopo?: Data | null; diasPlanejados?: number | null; previsto?: number | null; observacao?: string | null;
  material?: Material | null; tecnicos?: string[]; dataPlanejada?: Data | null; inicio?: Data | null; termino?: Data | null; executado?: number | null; osPapel?: string[]; dataLiberacao?: Data | null;
  responsavel?: string | null; inicioRevisao?: Data | null; terminoRevisao?: Data | null; envioControladoria?: Data | null; envioCliente?: Data | null; notas?: NotaMapa[]; devolucaoSuporte?: Data | null;
};
export type LinhaMapa = { mapa: MapaImportacao; linha: number; codigo: string | null; dados: DadosMapa; problemas: Problema[] };

export const ROTULO_MAPA: Record<MapaImportacao, string> = { comercial: 'Comercial', planejamento: 'Planejamento', suporte: 'Suporte ao Cliente', controladoria: 'Controladoria' };
/** Título da coluna sem acento e pontuação; "^" = começa com. */
const COLUNAS: Record<MapaImportacao, Record<string, string[]>> = {
  comercial: { erp: ['erp'], cliente: ['clientes', 'cliente'], servico: ['servico'], tipo: ['tipo'], envio: ['data de envio do escopo'], dias: ['dias planejados', 'dias planejado'], previsto: ['^total rel cert'], obs: ['observacao', 'observacao comercial'] },
  planejamento: { erp: ['erp', 'tipo'], // no mapa rev. 05 o ERP está sob o título "Tipo"
    cliente: ['cliente', 'clientes'], servico: ['servico'], envio: ['data de envio do escopo'], dias: ['dias planejados', 'dias planejado'], previsto: ['^total rel cert'], obsComercial: ['observacao comercial'], material: ['material'], tecnico: ['^tecnico'],
    planejada: ['data planejada'], inicio: ['inicio do trabalho'], termino: ['termino do trabalho'], executado: ['^quant rel cert'], os: ['ordem de servico'], liberacao: ['data liberacao', 'data de liberacao'], obs: ['observacao planejamento'] },
  suporte: { erp: ['erp'], cliente: ['cliente', 'clientes'], responsavel: ['responsavel'], inicioRevisao: ['inicio da revisao'], terminoRevisao: ['termino da revisao'], envioControladoria: ['envio a controladoria'], envioCliente: ['envio ao cliente'], obs: ['^observacao suporte'] },
  controladoria: { erp: ['erp'], cliente: ['cliente', 'clientes'], envioControladoria: ['envio a controladoria'], emissao: ['emissao da nota'], nf: ['n nota fiscal', 'no nota fiscal', 'numero nota fiscal', 'numero da nota fiscal'], envioSuporte: ['^envio ao suporte'], obs: ['observacao', 'observacao controladoria'] },
};
const OBRIGATORIAS: Record<MapaImportacao, string[]> = { comercial: ['erp', 'cliente', 'servico'], planejamento: ['erp', 'inicio', 'termino', 'executado'], suporte: ['erp', 'envioCliente'], controladoria: ['erp', 'nf', 'emissao'] };
/** Colunas digitadas à mão. As outras são cópias por fórmula: sozinhas, não fazem uma linha existir. */
const DIGITADAS: Record<MapaImportacao, string[]> = {
  comercial: ['cliente', 'servico'], planejamento: ['material', 'tecnico', 'planejada', 'inicio', 'termino', 'executado', 'os', 'liberacao', 'obs'],
  suporte: ['responsavel', 'inicioRevisao', 'terminoRevisao', 'envioControladoria', 'envioCliente', 'obs'], controladoria: ['emissao', 'nf', 'envioSuporte', 'obs'],
};
const titulo = (c: Celula | undefined) => (typeof c === 'string' ? normalizarTexto(c.replace(/[°º]/g, ' ')).replace(/[^a-z0-9]+/g, ' ').trim() : '');

function acharCabecalho(aba: Aba, mapa: MapaImportacao): { linha: number; col: Record<string, number>; faltam: string[] } | null {
  let melhor: { linha: number; col: Record<string, number>; faltam: string[] } | null = null;
  for (const [n, celulas] of aba.linhas) {
    if (n > 30) break;
    const titulos = Array.from({ length: Math.min(celulas.length, LIMITES.colunas) }, (_, i) => titulo(celulas[i]));
    const col: Record<string, number> = {};
    for (const [campo, nomes] of Object.entries(COLUNAS[mapa])) for (const nome of nomes) {
      const i = titulos.findIndex((t) => t && (nome[0] === '^' ? t.startsWith(nome.slice(1)) : t === nome));
      if (i >= 0) { col[campo] = i; break; }
    }
    const faltam = OBRIGATORIAS[mapa].filter((c) => col[c] === undefined);
    if (Object.keys(col).length >= 3 && (!melhor || faltam.length < melhor.faltam.length)) melhor = { linha: n, col, faltam };
  }
  return melhor;
}

export function lerMapa(mapa: MapaImportacao, arquivo: Buffer, hoje: Data): LinhaMapa[] {
  let cab: ReturnType<typeof acharCabecalho> = null;
  let parcial: ReturnType<typeof acharCabecalho> = null;
  const aba = lerPlanilha(arquivo, (a) => { cab = acharCabecalho(a, mapa); if (cab && cab.faltam.length) { parcial ??= cab; cab = null; } return cab != null; });
  if (!aba || !cab) {
    const faltam = (parcial as ReturnType<typeof acharCabecalho>)?.faltam.map((f) => COLUNAS[mapa][f]![0]!.replace('^', '')).join(', ');
    throw new ErroPlanilha(`O arquivo do mapa ${ROTULO_MAPA[mapa]} não tem o formato esperado${faltam ? ` (faltam as colunas: ${faltam})` : ''}. Confira se escolheu o arquivo certo.`);
  }
  const { linha: inicio, col } = cab as { linha: number; col: Record<string, number> };
  const linhas: LinhaMapa[] = [];
  for (const [n, celulas] of aba.linhas) {
    if (n <= inicio) continue;
    const c = (campo: string): Celula | undefined => (col[campo] === undefined ? undefined : celulas[col[campo]!]);
    const digitou = DIGITADAS[mapa].some((x) => !vazia(c(x)) && !erroDaCelula(c(x)));
    const erp = lerTexto(c('erp'));
    if (!erp.valor && !digitou) continue; // linha de modelo, só com fórmulas
    const problemas: Problema[] = [];
    const usar = <T>(campo: string, rotulo: string, r: Lido<T>): T | null => { if (r.aviso) problemas.push({ campo, mensagem: `${rotulo}: ${r.aviso}` }); return r.valor; };
    const txt = (campo: string, rotulo: string) => usar(campo, rotulo, lerTexto(c(campo)));
    const data = (campo: string, rotulo: string, real = true) => usar(campo, rotulo, lerData(c(campo), { data1904: aba.data1904, real: real ? hoje : undefined }));
    const codigo = erp.valor ? normalizarCodigo(erp.valor).slice(0, 40) : null;
    if (!codigo) problemas.push({ campo: 'erp', mensagem: 'Linha preenchida sem código ERP: não dá para saber de qual escopo é' });
    const dados: DadosMapa = {};
    if (mapa === 'comercial' || mapa === 'planejamento') {
      const tipo = mapa === 'comercial' ? txt('tipo', 'Tipo')?.toUpperCase() ?? null : null;
      const obs = txt(mapa === 'comercial' ? 'obs' : 'obsComercial', 'Observação');
      Object.assign(dados, {
        cliente: txt('cliente', 'Cliente')?.slice(0, 200) ?? null, servico: txt('servico', 'Serviço'), cancelado: tipo === 'CANCELADO' || normalizarTexto(obs ?? '') === 'cancelado',
        dataEnvioEscopo: data('envio', 'Data de envio do escopo'), diasPlanejados: usar('dias', 'Dias planejados', lerInteiro(c('dias'))), previsto: usar('previsto', 'Total previsto', lerInteiro(c('previsto'))),
      } satisfies DadosMapa);
      if (mapa === 'comercial') {
        dados.tipo = tipo === 'SPOT' || tipo === 'CONTRATO' ? tipo : null;
        dados.observacao = obs;
        if (tipo && tipo !== 'CANCELADO' && !dados.tipo) problemas.push({ campo: 'tipo', mensagem: `Tipo desconhecido ("${tipo.slice(0, 40)}")` });
      }
    }
    if (mapa === 'planejamento') {
      const tecnico = txt('tecnico', 'Técnico'), os = txt('os', 'Ordem de serviço');
      Object.assign(dados, {
        material: usar('material', 'Material', lerMaterial(c('material'))), tecnicos: (tecnico && usar('tecnico', 'Técnico', separarNomes(tecnico))) || [], dataPlanejada: data('planejada', 'Data planejada', false), inicio: data('inicio', 'Início', false),
        termino: data('termino', 'Término'), executado: usar('executado', 'Quantidade executada', lerInteiro(c('executado'))), osPapel: (os && usar('os', 'Ordem de serviço', separarOs(os))) || [], dataLiberacao: data('liberacao', 'Data de liberação'), observacao: txt('obs', 'Observação'),
      } satisfies DadosMapa);
      if (dados.termino && dados.inicio && dados.termino < dados.inicio) { problemas.push({ campo: 'termino', mensagem: 'Término antes do início: término deixado vazio' }); dados.termino = null; }
    }
    if (mapa === 'suporte') {
      const resp = txt('responsavel', 'Responsável');
      Object.assign(dados, { responsavel: resp && /\p{L}{2}/u.test(resp) ? resp.slice(0, 120) : null, inicioRevisao: data('inicioRevisao', 'Início da revisão'), terminoRevisao: data('terminoRevisao', 'Término da revisão'), envioControladoria: data('envioControladoria', 'Envio à Controladoria'), envioCliente: data('envioCliente', 'Envio ao cliente'), observacao: txt('obs', 'Observação') } satisfies DadosMapa);
      if (dados.terminoRevisao && dados.inicioRevisao && dados.terminoRevisao < dados.inicioRevisao) { problemas.push({ campo: 'terminoRevisao', mensagem: 'Término da revisão antes do início: deixado vazio' }); dados.terminoRevisao = null; }
    }
    if (mapa === 'controladoria') {
      const { notas, avisos } = parearNotas(c('nf'), c('emissao'), hoje, aba.data1904);
      for (const a of avisos) problemas.push({ campo: 'nota', mensagem: `Nota fiscal: ${a}` });
      Object.assign(dados, { envioControladoria: data('envioControladoria', 'Envio à Controladoria'), notas, devolucaoSuporte: data('envioSuporte', 'Envio ao Suporte'), observacao: txt('obs', 'Observação') } satisfies DadosMapa);
    }
    linhas.push({ mapa, linha: n, codigo, dados, problemas });
  }
  return linhas;
}
