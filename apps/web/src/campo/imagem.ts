/** Lado maior até `max`, sem ampliar. */
export function ajustar(largura: number, altura: number, max: number): { largura: number; altura: number } {
  const f = Math.min(1, max / Math.max(largura, altura));
  return { largura: Math.max(1, Math.round(largura * f)), altura: Math.max(1, Math.round(altura * f)) };
}
/** Reduz e regrava em JPEG. Regravar também tira localização e demais dados embutidos na foto. */
export async function reduzirFoto(arquivo: Blob, max = 1920, qualidade = 0.8): Promise<{ bytes: ArrayBuffer; tipo: string }> {
  const img = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }).catch(() => { throw new Error('Não foi possível abrir esta foto. Use JPEG, PNG ou WebP.'); });
  const { largura, altura } = ajustar(img.width, img.height, max);
  const c = document.createElement('canvas');
  c.width = largura; c.height = altura;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, largura, altura);
  x.drawImage(img, 0, 0, largura, altura);
  img.close();
  const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', qualidade));
  if (!b) throw new Error('Não foi possível preparar a foto. Tente de novo.');
  return { bytes: await b.arrayBuffer(), tipo: 'image/jpeg' };
}
