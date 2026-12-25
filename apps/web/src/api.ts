import { type EntradaCorpo, type EntradaQuery, montarUrl, type NomeRota, type ParamsDe, type RespostaErro, rotas, type SaidaDe } from '@rrvm/shared';

export class ErroApi extends Error {
  constructor(readonly status: number, readonly erro: RespostaErro['erro']) { super(erro.mensagem); }
}
type Parte<K extends string, V> = [V] extends [undefined] ? { [P in K]?: undefined } : Record<never, never> extends V ? { [P in K]?: V } : { [P in K]: V };
export type Pedido<N extends NomeRota> = Parte<'params', ParamsDe<N>> & Parte<'query', EntradaQuery<N>> & Parte<'corpo', EntradaCorpo<N>> & { arquivos?: Record<string, Blob>; signal?: AbortSignal };
export type Args<N extends NomeRota> = Record<never, never> extends Pedido<N> ? [pedido?: Pedido<N>] : [pedido: Pedido<N>];

/** Disparado quando o servidor diz que não há sessão; a tela volta ao login sem perder o endereço. */
export const SESSAO_PERDIDA = 'rrvm:sessao-perdida';

/** Ex.: api('escopos.obter', { params: { id } }). Falha de rede → TypeError; erro da API → ErroApi. */
export async function api<N extends NomeRota>(nome: N, ...args: Args<N>): Promise<SaidaDe<N>> {
  const p = (args[0] ?? {}) as { params?: Record<string, string>; query?: Record<string, unknown>; corpo?: unknown; arquivos?: Record<string, Blob>; signal?: AbortSignal };
  const init: RequestInit = { method: rotas[nome].metodo, credentials: 'same-origin' };
  if (p.signal) init.signal = p.signal;
  if (p.arquivos) {
    const f = new FormData();
    if (p.corpo !== undefined) f.append('dados', JSON.stringify(p.corpo)); // sempre antes dos arquivos
    for (const [campo, arquivo] of Object.entries(p.arquivos)) f.append(campo, arquivo);
    init.body = f;
  } else if (p.corpo !== undefined) {
    init.body = JSON.stringify(p.corpo);
    init.headers = { 'content-type': 'application/json' };
  }
  const r = await fetch(montarUrl(nome, p.params, p.query), init);
  if (r.ok) return (await r.json()) as SaidaDe<N>;
  const corpo = (await r.json().catch(() => null)) as RespostaErro | null;
  // Sem corpo de erro da API: foi o proxy ou o servidor que caiu.
  if (!corpo?.erro && r.status >= 502) throw new TypeError('Servidor fora do ar');
  const erro = corpo?.erro ?? { codigo: 'interno', mensagem: 'O servidor não respondeu como esperado. Tente de novo em instantes.', requisicaoId: '' };
  if (r.status === 401 && nome !== 'auth.entrar') window.dispatchEvent(new Event(SESSAO_PERDIDA));
  throw new ErroApi(r.status, erro);
}
