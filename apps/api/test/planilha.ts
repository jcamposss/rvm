import { crc32, deflateRawSync } from 'node:zlib';

/** Gera .xlsx para teste. Datas como texto 'AAAA-MM-DD' viram número de série; { erro } vira célula de erro. */
export type Valor = string | number | null | { erro: string };
export function zip(arquivos: Record<string, string | Buffer>, tamanhoFalso?: number): Buffer {
  const partes: Buffer[] = [], central: Buffer[] = [];
  let pos = 0;
  for (const [nome, c] of Object.entries(arquivos)) {
    const bruto = Buffer.from(c as string), comp = deflateRawSync(bruto), n = Buffer.from(nome);
    const comum = Buffer.alloc(26);
    comum.writeUInt16LE(20); comum.writeUInt16LE(8, 4); comum.writeUInt32LE(crc32(bruto), 10); comum.writeUInt32LE(comp.length, 14); comum.writeUInt32LE(tamanhoFalso ?? bruto.length, 18); comum.writeUInt16LE(n.length, 22);
    const local = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), comum, n, comp]);
    const resto = Buffer.alloc(14);
    resto.writeUInt32LE(pos, 10);
    central.push(Buffer.concat([Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), comum, resto, n]));
    partes.push(local); pos += local.length;
  }
  const dir = Buffer.concat(central), fim = Buffer.alloc(22);
  fim.set([0x50, 0x4b, 5, 6]); fim.writeUInt16LE(central.length, 8); fim.writeUInt16LE(central.length, 10); fim.writeUInt32LE(dir.length, 12); fim.writeUInt32LE(pos, 16);
  return Buffer.concat([...partes, dir, fim]);
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const col = (i: number): string => (i >= 26 ? col(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
export const serie = (d: string) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse('1899-12-30T00:00:00Z')) / 86_400_000);
export function planilha(linhas: Valor[][], xmlExtra = ''): Buffer {
  const textos: string[] = [];
  const celula = (v: Valor, r: string) => {
    if (v == null) return `<c r="${r}" s="1"/>`;
    if (typeof v === 'object') return `<c r="${r}" t="e"><f>X!A1</f><v>${v.erro}</v></c>`;
    if (typeof v === 'number') return `<c r="${r}"><v>${v}</v></c>`;
    if (/^\d{4}-\d\d-\d\d$/.test(v)) return `<c r="${r}" s="2"><v>${serie(v)}</v></c>`;
    return `<c r="${r}" t="s"><v>${textos.push(v) - 1}</v></c>`;
  };
  const corpo = linhas.map((l, i) => `<row r="${i + 1}">${l.map((v, j) => celula(v, `${col(j)}${i + 1}`)).join('')}</row>`).join('');
  return zip({
    'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns:r="r"><workbookPr/><sheets><sheet name="Oculta" sheetId="1" state="hidden" r:id="rId1"/><sheet name="Mapa" sheetId="2" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<worksheet><sheetData/></worksheet>', 'xl/worksheets/sheet2.xml': `<?xml version="1.0"?>${xmlExtra}<worksheet><sheetData>${corpo}</sheetData></worksheet>`,
    'xl/sharedStrings.xml': `<sst>${textos.map((t, i) => (i % 2 ? `<si><t xml:space="preserve">${esc(t)}</t></si>` : `<si><r><t>${esc(t.slice(0, 2))}</t></r><r><t xml:space="preserve">${esc(t.slice(2))}</t></r></si>`)).join('')}</sst>`,
  });
}
const topo = [[null, null, null, 'MAPA DE TESTE'], ['Mapa']] as Valor[][];
export const mapaComercial = (l: Valor[][]) => planilha([...topo, ['Clientes', 'Data de envio do Escopo', 'Tipo', 'Dias Planejados', 'Serviço', 'ERP', 'Total  Rel. / Certificados Escopo', 'Status planejamento', 'N° Nota Fiscal', 'Observação'], ...l]);
/** ERP fica sob o título "Tipo", como no mapa original. */
export const mapaPlanejamento = (l: Valor[][]) => planilha([...topo, ['Cliente', 'Data de envio do Escopo', 'Serviço', 'Tipo', 'Total  Rel. / Certificados Escopo', 'Observação - Comercial', 'Status', 'Material', 'Técnico Executante', 'Data Planejada', 'Início do Trabalho', 'Término do Trabalho', 'Quant. Rel. / Cert. Executados', 'Ordem de Serviço', 'Data Liberação ', 'Observação - Planejamento'], ...l]);
export const mapaSuporte = (l: Valor[][]) => planilha([...topo, [null, 'Cliente', 'ERP', 'Quant. Rel. / Cert. Liberados', 'Responsável', 'Início da Revisão', 'Término da Revisão', 'Envio à Controladoria', 'Envio ao Cliente', 'Observação - Suporte ao Cliente'], ...l]);
export const mapaControladoria = (l: Valor[][]) => planilha([...topo, [null, 'Cliente', 'ERP', 'Envio à Controladoria', 'Emissão da Nota', 'N° Nota Fiscal', 'Envio ao Suporte ao Cliente', 'Observação'], ...l]);
