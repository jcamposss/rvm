import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/** scrypt$N$r$p$sal$hash (base64url). Os parâmetros ficam no texto: dá para aumentar o custo sem invalidar senhas. */
const N = 2 ** 15, R = 8, P = 3, TAMANHO = 32;
const derivar = (senha: string, sal: Buffer, n: number, r: number, p: number) => new Promise<Buffer>((ok, falha) =>
  scrypt(senha.normalize('NFKC'), sal, TAMANHO, { N: n, r, p, maxmem: 256 * n * r }, (e, chave) => (e ? falha(e) : ok(chave))));

export async function gerarHashSenha(senha: string): Promise<string> {
  const sal = randomBytes(16);
  return ['scrypt', N, R, P, sal.toString('base64url'), (await derivar(senha, sal, N, R, P)).toString('base64url')].join('$');
}
/** Falso também para hash em outro formato (ex.: SENHA_INUTILIZAVEL). */
export async function conferirSenha(senha: string, guardado: string): Promise<boolean> {
  const [algoritmo, n, r, p, sal, hash] = guardado.split('$');
  if (algoritmo !== 'scrypt' || !sal || !hash) return false;
  const esperado = Buffer.from(hash, 'base64url');
  const obtido = await derivar(senha, Buffer.from(sal, 'base64url'), Number(n), Number(r), Number(p));
  return esperado.length === obtido.length && timingSafeEqual(esperado, obtido);
}
/** Hash que nenhuma senha confere, com o mesmo custo dos verdadeiros: gasta o mesmo tempo quando a conta não existe ou não tem senha. */
export const HASH_FALSO = ['scrypt', N, R, P, randomBytes(16).toString('base64url'), randomBytes(TAMANHO).toString('base64url')].join('$');
/** Para cadastro sem acesso, como responsável importado de planilha. */
export const SENHA_INUTILIZAVEL = 'sem-senha';
