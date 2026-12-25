/** CSV para Excel em português: UTF-8 com BOM, ';', CRLF. Neutraliza fórmulas (=, +, -, @, também em largura cheia ou depois de espaço) em texto; número negativo pronto, como "-5,00%", fica como está. */
export function paraCsv(cabecalho: string[], linhas: (string | number | null | undefined)[][]): string {
  const celula = (v: string | number | null | undefined): string => {
    if (v == null) return '';
    if (typeof v === 'number') return String(v).replace('.', ',');
    const t = /^[\s\0]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(v) && !/^-\d[\d.,]*%?$/.test(v) ? `'${v}` : v;
    return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return '\ufeff' + [cabecalho, ...linhas].map((l) => l.map(celula).join(';')).join('\r\n') + '\r\n';
}
