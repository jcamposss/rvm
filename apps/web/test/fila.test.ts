import { type CampoAtendimento, type RegistroCampo, registroVazio } from '@rrvm/shared';
import { beforeEach, expect, test } from 'vitest';
import { ErroApi } from '../src/api.ts';
import { ArmazemMemoria, type Envio } from '../src/campo/armazem.ts';
import { FilaCampo, projetar, type Transporte } from '../src/campo/fila.ts';

const A = 'at-1';
const reg = (descricao: string | null): RegistroCampo => ({ ...registroVazio(), descricao });
const base = (p: Partial<CampoAtendimento> = {}): CampoAtendimento => ({
  id: A, os: { id: 'o', numero: 'OS-000001' }, cliente: { id: 'c', nome: 'Cliente Fictício' }, escopos: [], estado: 'encaminhado', responsavel: { id: 'p1', nome: 'Técnica' }, auxiliares: [], veiculo: null, dataInicio: '2026-12-23', dataFim: '2026-12-23', horaInicio: null, horaFim: null,
  inicioReal: null, terminoReal: null, assinaturaPendente: false, avisos: [], versao: 1, papel: 'responsavel', cidade: null, registro: reg(null), checklist: [], ocorrencias: [], pausas: [], fotos: [], assinaturas: [], dispensaCliente: null, revisao: 1, retratos: [],
  observacao: null, endereco: null, contato: null, equipamentosCliente: [], veiculos: [], detalhesEscopos: [], apontamentos: [], documentos: [], textoAceite: { versao: 1, texto: 'Aceite' }, ...p,
});
const erro = (status: number, codigo: 'versao_desatualizada' | 'regra_violada' | 'nao_autenticado', atual?: unknown) => new ErroApi(status, { codigo, mensagem: codigo, requisicaoId: '', ...(atual ? { atual } : {}) });

/** Servidor de mentira com o contrato que importa: versão otimista e idempotência por clientRequestId. */
let servidor: CampoAtendimento, vistos: Map<string, unknown>, log: string[], rede: boolean, perderResposta: boolean;
let armazem: ArmazemMemoria, fila: FilaCampo;
const transporte: Transporte = async (e, corpo) => {
  if (!rede) throw new TypeError('sem rede');
  const id = corpo.clientRequestId as string;
  if (vistos.has(id)) return vistos.get(id) as CampoAtendimento;
  if ('versao' in corpo && corpo.versao !== servidor.versao) throw erro(409, 'versao_desatualizada', structuredClone(servidor));
  log.push(e.tipo);
  let r: unknown;
  if (e.tipo === 'foto') { r = { id: e.corpo.id, finalidade: e.corpo.finalidade, url: '/api/anexos/x' }; servidor.fotos.push(r as never); } else {
    if (e.tipo === 'iniciar') servidor = { ...servidor, estado: 'em_andamento', inicioReal: corpo.em as string };
    if (e.tipo === 'registro') servidor = { ...servidor, registro: corpo.registro as RegistroCampo };
    if (e.tipo === 'concluir') servidor = { ...servidor, estado: 'concluido' };
    if (e.tipo !== 'assinar') servidor.versao++;
    r = structuredClone(servidor);
  }
  vistos.set(id, r);
  if (perderResposta) { perderResposta = false; throw new TypeError('resposta perdida'); }
  return r as CampoAtendimento;
};
const nova = () => new FilaCampo(armazem, transporte);
const digitar = async (t: string) => { await fila.salvarRascunho(A, reg(t)); await fila.enfileirarRegistro(A); };
beforeEach(async () => { servidor = base(); vistos = new Map(); log = []; rede = true; perderResposta = false; armazem = new ArmazemMemoria(); fila = nova(); await fila.usar('u1'); await fila.receber(structuredClone(servidor)); });

test('sem rede guarda tudo; ao voltar envia em ordem, com a versão recebida a cada passo', async () => {
  rede = false;
  await fila.enfileirar(A, 'iniciar', { em: 't0' }); await fila.processar();
  expect(fila.situacao).toBe('sem_rede');
  await digitar('Feito'); await fila.enfileirar(A, 'assinar', { papel: 'tecnico' }); await fila.enfileirar(A, 'concluir', { em: 't1' }); await fila.processar();
  expect(await fila.naoEnviados()).toBe(4);
  rede = true; await fila.processar();
  expect(log).toEqual(['iniciar', 'registro', 'assinar', 'concluir']);
  expect(await fila.naoEnviados()).toBe(0);
  expect((await fila.copia(A))!.dados.estado).toBe('concluido');
  expect(await fila.rascunho(A)).toBeUndefined();
});
test('resposta perdida: reenvia com o mesmo id e não duplica', async () => {
  perderResposta = true;
  await fila.enfileirar(A, 'iniciar', { em: 't0' }); await fila.processar();
  expect(fila.envios.length).toBe(1);
  await fila.processar();
  expect(log).toEqual(['iniciar']); expect(servidor.versao).toBe(2); expect(await fila.naoEnviados()).toBe(0);
});
test('registro que pode já ter chegado não é trocado por outro: sem conflito falso', async () => {
  await fila.enfileirar(A, 'iniciar', { em: 't0' }); await fila.processar();
  perderResposta = true; await digitar('um'); await fila.processar();
  await digitar('um dois'); await fila.processar(); await fila.processar();
  expect(servidor.registro.descricao).toBe('um dois'); expect(fila.envios).toEqual([]);
});
test('sem sinal de rede nem tenta, e só o último rascunho fica na fila', async () => {
  let sinal = true;
  fila = new FilaCampo(armazem, transporte, { temRede: () => sinal }); await fila.usar('u1');
  await fila.enfileirar(A, 'iniciar', { em: 't0' }); await fila.processar(); sinal = false;
  for (const t of ['a', 'ab', 'abc']) { await digitar(t); await fila.processar(); }
  expect(fila.envios.map((e) => [e.tipo, e.tentativas])).toEqual([['registro', 0]]);
  sinal = true; await fila.processar(); expect(servidor.registro.descricao).toBe('abc');
});
test('fechar o navegador não perde rascunho nem fila', async () => {
  await fila.enfileirar(A, 'iniciar', { em: 't0' }); await fila.processar(); rede = false;
  await fila.enfileirar(A, 'foto', { id: 'f1', finalidade: 'foto' }, { bytes: new Uint8Array([1, 2]).buffer, tipo: 'image/jpeg' });
  await fila.salvarRascunho(A, reg('no meio da frase')); // sem chegar a enfileirar
  fila = nova(); await fila.usar('u1');
  expect(fila.envios.map((e) => e.tipo)).toEqual(['foto', 'registro']); expect(fila.envios[0]!.arquivo!.bytes.byteLength).toBe(2);
  rede = true; await fila.processar(); expect(servidor.registro.descricao).toBe('no meio da frase'); expect(servidor.fotos).toHaveLength(1);
});
test('Planejamento mudou só a data: segue sozinho', async () => {
  servidor = { ...servidor, versao: 5, dataInicio: '2026-12-24' };
  await fila.enfileirar(A, 'iniciar', { em: 't0' }); await fila.processar();
  expect(servidor.estado).toBe('em_andamento'); expect(fila.envios).toEqual([]);
});
test('registro mudou no servidor: para, mostra as duas e obedece à escolha', async () => {
  await fila.enfileirar(A, 'iniciar', { em: 't0' }); await fila.processar();
  const outro = () => { servidor = { ...servidor, versao: servidor.versao + 1, registro: reg('do escritório') }; };
  outro(); await digitar('do campo'); await fila.processar();
  expect(fila.envios[0]!.problema?.tipo).toBe('conflito'); expect(servidor.registro.descricao).toBe('do escritório');
  await fila.resolverConflito(fila.envios[0]!.id, 'minha'); expect(servidor.registro.descricao).toBe('do campo');
  outro(); await digitar('do campo 2'); await fila.processar(); await fila.resolverConflito(fila.envios[0]!.id, 'servidor');
  expect((await fila.copia(A))!.dados.registro.descricao).toBe('do escritório'); expect(await fila.rascunho(A)).toBeUndefined(); expect(fila.envios).toEqual([]);
});
test('leitura nova não troca a base enquanto há algo por enviar', async () => {
  rede = false; await fila.enfileirar(A, 'iniciar', { em: 't0' }); await fila.processar();
  await fila.receber(base({ versao: 9 })); expect((await fila.copia(A))!.dados.versao).toBe(1);
});
test('recusado trava só aquele atendimento', async () => {
  const B = 'at-2'; await fila.receber(base({ id: B }));
  const f2 = new FilaCampo(armazem, async (e, c) => { if (e.atendimentoId === A) throw erro(422, 'regra_violada'); log.push(e.atendimentoId); void c; return base({ id: B, versao: 2 }); }); await f2.usar('u1');
  await f2.enfileirar(A, 'iniciar', {}); await f2.enfileirar(A, 'ocorrencia', {}); await f2.enfileirar(B, 'iniciar', {}); await f2.processar();
  expect(log).toEqual([B]); expect(f2.envios.map((e) => e.problema?.tipo)).toEqual(['recusado', undefined]);
});
test('sessão vencida guarda a fila; outra pessoa no aparelho não vê nem envia', async () => {
  let vencida = true;
  const f2 = new FilaCampo(armazem, async (e, c) => { if (vencida) throw erro(401, 'nao_autenticado'); return transporte(e, c); }); await f2.usar('u1');
  await f2.enfileirar(A, 'iniciar', { em: 't0' }); await f2.processar(); expect(f2.situacao).toBe('sem_sessao');
  await f2.limparCopias(); await f2.usar('u2'); expect(f2.envios).toEqual([]); expect(await f2.copia(A)).toBeUndefined();
  vencida = false; await f2.usar('u1'); await f2.processar(); expect(servidor.estado).toBe('em_andamento');
});
test('foto apagada antes de sair do aparelho nunca é enviada', async () => {
  rede = false; fila = new FilaCampo(armazem, transporte, { temRede: () => false }); await fila.usar('u1');
  await fila.enfileirar(A, 'foto', { id: 'f1' }); await fila.enfileirar(A, 'removerFoto', { anexoId: 'f1' }); expect(fila.envios).toEqual([]);
});
test('a tela mostra o que está na fila e invalida a assinatura quando algo muda depois', () => {
  const e = (tipo: Envio['tipo'], corpo: Record<string, unknown>, n: number): Envio => ({ id: `e${n}`, ordem: n, usuarioId: 'u1', atendimentoId: A, tipo, corpo, criadoEm: '', tentativas: 0 });
  const envios = [e('iniciar', { em: 't0' }, 1), e('registro', { registro: reg('x') }, 2), e('assinar', { papel: 'tecnico', nome: 'T', imagemPng: 'data:', emAparelho: 't1' }, 3)];
  const ver = (l: Envio[], r: RegistroCampo | null) => projetar(base(), l, r, 'T', () => 'blob:1');
  expect(ver(envios, reg('x'))).toMatchObject({ estado: 'em_andamento', inicioReal: 't0', assinaturas: [{ valida: true }] });
  expect(ver(envios, reg('y')).assinaturas[0]!.valida).toBe(false);
  expect(ver([...envios, e('foto', { id: 'f', finalidade: 'foto' }, 4)], reg('x')).assinaturas[0]!.valida).toBe(false);
  expect(ver([...envios, e('foto', { id: 'f', finalidade: 'comprovante' }, 4)], reg('x')).assinaturas[0]!.valida).toBe(true);
  expect(ver([{ ...e('iniciar', {}, 1), problema: { tipo: 'recusado', mensagem: '' } }], null).estado).toBe('encaminhado');
});

test('ao sair, o que está sendo digitado conta como não enviado e não se perde', async () => {
  await fila.enfileirar(A, 'iniciar', { em: '2026-12-23T10:00:00.000Z' });
  await fila.processar();
  rede = false;
  const parar = fila.aoDescarregar(() => fila.salvarRascunho(A, reg('digitado agora')));
  expect(await fila.naoEnviados()).toBe(1);
  parar();
  await fila.limparCopias();
  rede = true;
  fila = nova();
  await fila.usar('u1');
  await fila.processar();
  expect(servidor.registro.descricao).toBe('digitado agora');
});
