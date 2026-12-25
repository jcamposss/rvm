import { type CodigoErro, type RespostaErro, STATUS_ERRO } from '@rrvm/shared';

type Extras = Omit<RespostaErro['erro'], 'codigo' | 'mensagem' | 'requisicaoId'>;
/** Lance em qualquer ponto; o app converte para o formato do contrato. */
export class ErroApi extends Error {
  constructor(readonly codigo: CodigoErro, mensagem: string, readonly extras: Extras = {}) { super(mensagem); }
  get status(): number { return STATUS_ERRO[this.codigo]; }
}
export const naoEncontrado = () => new ErroApi('nao_encontrado', 'Registro não encontrado.');
