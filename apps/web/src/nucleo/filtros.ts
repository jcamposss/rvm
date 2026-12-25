import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

/** Filtros guardados no endereço: voltar, recarregar e compartilhar o link mantêm a lista. */
export function useFiltros<T extends Record<string, string>>(padrao: T) {
  const [busca, setBusca] = useSearchParams();
  const [fixo] = useState(padrao);
  const f = useMemo(() => Object.fromEntries(Object.entries(fixo).map(([k, v]) => [k, busca.get(k) ?? v])) as T, [busca, fixo]);
  const pagina = Number(busca.get('pagina')) || 1;
  const muda = useCallback((novo: Partial<T>, manterPagina = false) => setBusca((b) => {
    const n = new URLSearchParams(b);
    for (const [k, v] of Object.entries(novo)) if (!v && !fixo[k]) n.delete(k); else if (v === fixo[k]) n.delete(k); else n.set(k, v ?? '');
    if (!manterPagina) n.delete('pagina');
    return n;
  }, { replace: true }), [setBusca, fixo]);
  const irPara = useCallback((p: number) => { setBusca((b) => { const n = new URLSearchParams(b); if (p > 1) n.set('pagina', String(p)); else n.delete('pagina'); return n; }); window.scrollTo({ top: 0 }); }, [setBusca]);
  const limpar = useCallback(() => muda(fixo), [muda, fixo]);
  const ativos = Object.keys(fixo).filter((k) => !['ordenar', 'direcao', 'q', 'visao'].includes(k) && f[k] !== fixo[k]).length;
  return { f, pagina, muda, irPara, limpar, ativos };
}
export function useAtrasado<T>(valor: T, ms = 300): T {
  const [v, setV] = useState(valor);
  useEffect(() => { const t = setTimeout(() => setV(valor), ms); return () => clearTimeout(t); }, [valor, ms]);
  return v;
}
export function useMidia(consulta: string): boolean {
  const [ok, setOk] = useState(() => matchMedia(consulta).matches);
  useEffect(() => {
    const m = matchMedia(consulta);
    const f = () => setOk(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [consulta]);
  return ok;
}
export function useTitulo(titulo: string) {
  useEffect(() => { document.title = titulo ? `${titulo} | RRVM` : 'Sistema RRVM'; }, [titulo]);
}
export type Tema = 'claro' | 'escuro' | 'sistema';
export function aplicarTema(t: Tema) {
  try { if (t === 'sistema') localStorage.removeItem('rrvm.tema'); else localStorage.setItem('rrvm.tema', t); } catch { /* vale só até recarregar */ }
  document.documentElement.dataset.tema = t === 'sistema' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro') : t;
}
