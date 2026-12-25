import { type CampoAtendimento, rotas, type RegistroCampo } from '@rrvm/shared';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { api, ErroApi } from '../api.ts';
import { useSessao } from '../nucleo/sessao.tsx';
import { ArmazemIndexedDB, ArmazemMemoria, type Envio, type TipoEnvio } from './armazem.ts';
import { FilaCampo, projetar, type Transporte } from './fila.ts';

const ROTA = {
  iniciar: 'campo.iniciar', pausar: 'campo.pausar', retomar: 'campo.retomar', naoRealizado: 'campo.naoRealizado', registro: 'campo.salvarRegistro', foto: 'campo.enviarFoto', removerFoto: 'campo.removerFoto',
  ocorrencia: 'campo.registrarOcorrencia', apontamento: 'campo.salvarApontamento', assinar: 'campo.assinar', dispensar: 'campo.dispensarAssinatura', concluir: 'campo.concluir',
} as const satisfies Record<TipoEnvio, keyof typeof rotas>;
const transporte: Transporte = (e, corpo) => {
  const chamar = api as (n: string, p: unknown) => Promise<never>;
  if (e.tipo === 'removerFoto') return chamar(ROTA.removerFoto, { params: { id: e.atendimentoId, anexoId: e.corpo.anexoId } });
  return chamar(ROTA[e.tipo], { params: { id: e.atendimentoId }, corpo, ...(e.arquivo ? { arquivos: { arquivo: new File([e.arquivo.bytes], 'foto.jpg', { type: e.arquivo.tipo }) } } : {}) });
};
const canal = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('rrvm-campo');
export const fila = new FilaCampo(typeof indexedDB === 'undefined' ? new ArmazemMemoria() : new ArmazemIndexedDB(), transporte, { repetirSozinha: true, temRede: () => navigator.onLine, aoMudar: () => canal?.postMessage(1) });
if (canal) canal.onmessage = () => void fila.recarregar();
// Uma aba por vez envia; as outras esperam a vez e releem a fila.
const enviarSozinha = fila.processar.bind(fila);
fila.processar = () => (navigator.locks ? navigator.locks.request('rrvm-campo-envio', () => enviarSozinha()).then(() => undefined) : enviarSozinha());
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void fila.processar());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void fila.processar(); });
}

export const useFila = () => fila;
export function useEnvios(atendimentoId?: string) {
  const revisao = useSyncExternalStore(fila.assinar, () => fila.revisao);
  return useMemo(() => ({ revisao, situacao: fila.situacao, envios: atendimentoId ? fila.envios.filter((e) => e.atendimentoId === atendimentoId) : fila.envios }), [revisao, atendimentoId]);
}
/** Liga a fila à pessoa logada e volta a enviar quando ela entra de novo. Usado uma vez, na moldura. */
export function useLigarFila(expirou: boolean) { const { id } = useSessao(); useEffect(() => { if (!expirou) void fila.usar(id); }, [id, expirou]); }

const urls = new Map<string, string>();
const urlDe = (e: Envio) => { const k = String(e.corpo.id); if (!urls.has(k) && e.arquivo) urls.set(k, URL.createObjectURL(new Blob([e.arquivo.bytes], { type: e.arquivo.tipo }))); return urls.get(k) ?? ''; };

export type EstadoEnvio = 'enviado' | 'aparelho' | 'enviando' | 'atencao';
export function useAtendimentoCampo(id: string) {
  const sessao = useSessao();
  const { envios, situacao, revisao } = useEnvios(id);
  const [base, setBase] = useState<CampoAtendimento | null>(null);
  const [rascunho, setRascunho] = useState<RegistroCampo | null>(null);
  const [erro, setErro] = useState<unknown>(null);
  const [carregado, setCarregado] = useState(false);
  const [gravando, setGravando] = useState(false);
  const digitando = useRef<{ registro: RegistroCampo; gravar: ReturnType<typeof setTimeout>; enviar: ReturnType<typeof setTimeout> } | null>(null);

  const buscar = useCallback(async () => {
    try { await fila.receber(await api('campo.obter', { params: { id } })); setErro(null); } catch (e) { setErro(e); } finally { setCarregado(true); }
  }, [id]);
  useEffect(() => { void buscar(); }, [buscar]);
  useEffect(() => {
    let vale = true;
    void (async () => { const [c, r] = [await fila.copia(id), await fila.rascunho(id)]; if (!vale) return; setBase(c?.dados ?? null); if (!digitando.current) setRascunho(r?.registro ?? null); })();
    return () => { vale = false; };
  }, [id, revisao]);

  /** Grava e põe na fila agora. Chamar antes de assinar, concluir ou sair da tela. */
  const descarregar = useCallback(async () => {
    const d = digitando.current;
    if (d) { clearTimeout(d.gravar); clearTimeout(d.enviar); await fila.salvarRascunho(id, d.registro);
      // Se a pessoa digitou enquanto gravava, o texto novo tem os próprios relógios: não pode ser esquecido aqui.
      if (digitando.current === d) { digitando.current = null; setGravando(false); } }
    await fila.enfileirarRegistro(id);
  }, [id]);
  useEffect(() => fila.aoDescarregar(descarregar), [descarregar]);
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'hidden') void descarregar(); };
    document.addEventListener('visibilitychange', f);
    window.addEventListener('pagehide', f);
    return () => { document.removeEventListener('visibilitychange', f); window.removeEventListener('pagehide', f); void descarregar(); };
  }, [descarregar]);

  const atual = useMemo(() => (base ? projetar(base, envios, rascunho, sessao.nome, urlDe) : null), [base, envios, rascunho, sessao.nome]);
  const ref = useRef(atual); ref.current = atual;
  const mudar = useCallback((p: Partial<RegistroCampo> | ((r: RegistroCampo) => Partial<RegistroCampo>)) => {
    const antes = digitando.current?.registro ?? ref.current!.registro;
    const registro = { ...antes, ...(typeof p === 'function' ? p(antes) : p) };
    if (digitando.current) { clearTimeout(digitando.current.gravar); clearTimeout(digitando.current.enviar); }
    digitando.current = { registro, gravar: setTimeout(() => void fila.salvarRascunho(id, registro).then(() => setGravando(false)), 250), enviar: setTimeout(() => void descarregar(), 3500) };
    setRascunho(registro); setGravando(true);
  }, [id, descarregar]);
  const agir = useCallback(async (tipo: TipoEnvio, corpo: Record<string, unknown>, arquivo?: Envio['arquivo']) => { await descarregar(); await fila.enfileirar(id, tipo, corpo, arquivo); }, [id, descarregar]);

  const problema = envios.find((e) => e.problema);
  const estadoEnvio: EstadoEnvio = problema ? 'atencao' : situacao === 'enviando' && envios.length ? 'enviando' : envios.length || rascunho || gravando ? 'aparelho' : 'enviado';
  return { atual, erro, carregado, buscar, mudar, agir, descarregar, envios, problema, situacao, estadoEnvio, foraDaEquipe: erro instanceof ErroApi && erro.status === 404 };
}
