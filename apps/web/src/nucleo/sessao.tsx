import { type Perfil, type Permissao, pode, type Sessao } from '@rrvm/shared';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ErroApi, SESSAO_PERDIDA } from '../api.ts';

type Estado = { fase: 'carregando' } | { fase: 'fora' } | { fase: 'dentro'; sessao: Sessao; /** Abriu sem internet, com a última sessão conhecida. */ semRede: boolean; /** A sessão terminou no meio do uso: a tela fica montada, com o que foi digitado, e pede a senha por cima. */ expirou: boolean } | { fase: 'sem_servidor' };
type Contexto = { estado: Estado; entrar: (s: Sessao) => void; sair: () => Promise<void>; recarregar: () => Promise<void> };
const Ctx = createContext<Contexto | null>(null);
const CHAVE = 'rrvm.sessao';

const lembrada = (): Sessao | null => { try { return JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as Sessao | null; } catch { return null; } };
const lembrar = (s: Sessao | null) => { try { if (s) localStorage.setItem(CHAVE, JSON.stringify(s)); else localStorage.removeItem(CHAVE); } catch { /* sem armazenamento: só perde o uso offline */ } };

export function ProvedorSessao({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ fase: 'carregando' });
  const consultas = useQueryClient();
  const recarregar = useCallback(async () => {
    try {
      const sessao = await api('auth.eu');
      lembrar(sessao);
      setEstado({ fase: 'dentro', sessao, semRede: false, expirou: false });
    } catch (e) {
      // Quem já está usando não perde a tela por uma falha: um formulário aberto pode ter muito trabalho dentro.
      if (e instanceof ErroApi) setEstado((a) => (a.fase === 'dentro' ? { ...a, expirou: a.expirou || e.status === 401 } : { fase: e.status === 401 ? 'fora' : 'sem_servidor' }));
      else setEstado((a) => { const s = a.fase === 'dentro' ? a.sessao : lembrada(); return s ? { fase: 'dentro', sessao: s, semRede: true, expirou: a.fase === 'dentro' && a.expirou } : { fase: 'sem_servidor' }; });
    }
  }, []);
  useEffect(() => { void recarregar(); }, [recarregar]);
  useEffect(() => {
    const perdeu = () => setEstado((a) => (a.fase === 'dentro' ? { ...a, expirou: true } : a));
    const voltou = () => { if (lembrada()) void recarregar(); };
    window.addEventListener(SESSAO_PERDIDA, perdeu);
    window.addEventListener('online', voltou);
    return () => { window.removeEventListener(SESSAO_PERDIDA, perdeu); window.removeEventListener('online', voltou); };
  }, [recarregar]);
  const valor = useMemo<Contexto>(() => ({
    estado, recarregar,
    entrar: (sessao) => {
      const mesma = estado.fase === 'dentro' && estado.sessao.id === sessao.id;
      lembrar(sessao);
      setEstado({ fase: 'dentro', sessao, semRede: false, expirou: false });
      // A mesma pessoa continua na mesma tela; outra pessoa não pode ver nada da anterior.
      if (mesma) void consultas.invalidateQueries(); else consultas.clear();
    },
    sair: async () => {
      try { await api('auth.sair'); } catch (e) { if (!(e instanceof ErroApi && e.status === 401)) throw e; /* já não havia sessão */ }
      lembrar(null); consultas.clear(); setEstado({ fase: 'fora' });
    },
  }), [estado, recarregar, consultas]);
  return <Ctx value={valor}>{children}</Ctx>;
}
export const useAcesso = () => useContext(Ctx)!;
export function useSessao(): Sessao {
  const { estado } = useAcesso();
  if (estado.fase !== 'dentro') throw new Error('Tela usada sem sessão');
  return estado.sessao;
}
export function usePode() {
  const { perfis } = useSessao();
  return useCallback((p: Permissao | readonly Permissao[]) => (typeof p === 'string' ? pode(perfis, p) : p.some((x) => pode(perfis, x))), [perfis]);
}
/** Só atua em campo: sem os menus de escritório. */
export const soCampo = (perfis: readonly Perfil[]) => perfis.every((p) => p === 'tecnico');
