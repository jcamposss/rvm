import { crc32, deflateSync } from 'node:zlib';

/** PNG RGB a partir de uma função de cor por ponto. */
export function png(l: number, a: number, cor: (x: number, y: number) => [number, number, number]): Buffer {
  const bruto = Buffer.alloc((l * 3 + 1) * a);
  for (let y = 0; y < a; y++) for (let x = 0; x < l; x++) bruto.set(cor(x, y), y * (l * 3 + 1) + 1 + x * 3);
  const bloco = (tipo: string, dados: Buffer) => {
    const corpo = Buffer.concat([Buffer.from(tipo), dados]);
    const r = Buffer.alloc(corpo.length + 8);
    r.writeUInt32BE(dados.length); corpo.copy(r, 4); r.writeUInt32BE(crc32(corpo), corpo.length + 4);
    return r;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(l); ihdr.writeUInt32BE(a, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloco('IHDR', ihdr), bloco('IDAT', deflateSync(bruto)), bloco('IEND', Buffer.alloc(0))]);
}
/** Rabisco em forma de assinatura. */
export function rabisco(semente: number): Buffer {
  const y0 = Array.from({ length: 300 }, (_, x) => 45 + 22 * Math.sin(x / (9 + (semente % 5))) * Math.cos(x / (31 + (semente % 7))) + 6 * Math.sin(x / 3));
  return png(300, 90, (x, y) => (x > 20 && x < 280 && Math.abs(y - y0[x]!) < 2.2 ? [20, 30, 70] : [255, 255, 255]));
}
export const fotoExemplo = (semente: number): Buffer => png(320, 240, (x, y) => {
  const t = (x + y * 2 + semente * 40) % 80 < 40;
  return y > 200 ? [56, 103, 153] : t ? [205, 210, 215] : [188, 195, 202];
});
/** PDF de uma página com texto simples (sem acento, para não depender de fonte embutida). */
export function pdfExemplo(linhas: string[]): Buffer {
  const texto = linhas.map((l) => l.normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^\x20-\x7e]/g, '-').replace(/[()\\]/g, '\\$&'));
  const conteudo = `BT /F1 14 Tf 60 780 Td 22 TL ${texto.map((l) => `(${l}) Tj T*`).join(' ')} ET`;
  const objetos = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${conteudo.length} >>\nstream\n${conteudo}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let s = '%PDF-1.4\n';
  const pos = objetos.map((o, i) => { const p = s.length; s += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = s.length;
  s += `xref\n0 6\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(s, 'latin1');
}
