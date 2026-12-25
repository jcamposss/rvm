import { ROTULO_PERFIL, type ResultadoBusca } from '@rrvm/shared';
import { type ReactNode, Suspense, useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useFila, useLigarFila } from '../campo/uso.ts';
import { useApi } from '../nucleo/consulta.ts';
import { aplicarTema, type Tema, useAtrasado } from '../nucleo/filtros.ts';
import { atalhosDe, menuDe } from '../nucleo/menu.ts';
import { soCampo, useAcesso, useSessao } from '../nucleo/sessao.tsx';
import { juntar, plural } from '../nucleo/util.ts';
import { Botao, BotaoIcone, Carregando } from './basicos.tsx';
import { Dialogo, useDialogos } from './dialogos.tsx';
import { Icone } from './icones.tsx';

function Menu({ aoIr }: { aoIr?: () => void }) {
  const s = useSessao();
  const { pathname } = useLocation();
  return (
    <div className="grid gap-4">
      {menuDe(s.perfis, !!s.profissionalId).map((g) => (
        <div key={g.grupo ?? 'inicio'}>
          {g.grupo && <p className="px-3 pb-1 text-[0.8125rem] text-tinta2">{g.grupo}</p>}
          <ul>{g.itens.map((i) => (
            <li key={i.para}><NavLink to={i.para} end={i.para === '/'} onClick={aoIr} className={({ isActive }) => juntar('flex min-h-11 items-center gap-3 border-l-4 px-3 lg:min-h-9', isActive || (i.tambem && pathname.startsWith(i.tambem)) ? 'border-verde-cheio bg-realce font-bold' : 'border-transparent hover:bg-realce')}><Icone nome={i.icone} tam={19} className="text-elo" />{i.texto}</NavLink></li>
          ))}</ul>
        </div>
      ))}
    </div>
  );
}

const DESTINO: Record<ResultadoBusca[number]['tipo'], [string, string]> = {
  cliente: ['/clientes/', 'Cliente'], proposta: ['/propostas/', 'Proposta'], os: ['/os/', 'OS'], escopo: ['/escopos/', 'Escopo'], atendimento: ['/atendimentos/', 'Atendimento'], nota: ['/notas/', 'Nota'],
};
function Busca({ campo }: { campo: boolean }) {
  const [texto, setTexto] = useState('');
  const [aberto, setAberto] = useState(false);
  const [i, setI] = useState(0);
  const q = useAtrasado(texto.trim(), 250);
  const r = useApi('busca', { query: { q } }, { ativo: q.length >= 2 });
  const ir = useNavigate();
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === '/' && !(e.target as HTMLElement).closest('input,textarea,select,dialog')) { e.preventDefault(); ref.current?.focus(); } };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);
  const itens = q.length >= 2 ? (r.data ?? []) : [];
  const abrir = (x: ResultadoBusca[number]) => { setTexto(''); setAberto(false); ref.current?.blur(); void ir((x.tipo === 'atendimento' && campo ? '/campo/' : DESTINO[x.tipo][0]) + x.id); };
  return (
    <div className="relative min-w-0 flex-1 lg:max-w-xl" role="search">
      <label htmlFor={id} className="sr-only">Buscar no sistema</label>
      <Icone nome="busca" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-tinta2" />
      <input id={id} ref={ref} type="search" role="combobox" aria-expanded={aberto && q.length >= 2} aria-controls={`${id}l`} aria-activedescendant={itens[i] ? `${id}-${i}` : undefined} autoComplete="off" value={texto} className="controle pl-10" placeholder="Código, OS, cliente ou nota"
        onChange={(e) => { setTexto(e.target.value); setAberto(true); setI(0); }} onFocus={() => setAberto(true)} onBlur={() => setTimeout(() => setAberto(false), 150)}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, itens.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); } else if (e.key === 'Enter' && itens[i]) abrir(itens[i]); else if (e.key === 'Escape') setAberto(false); }} />
      {aberto && q.length >= 2 && (
        <ul id={`${id}l`} role="listbox" aria-label="Resultados" className="absolute z-30 mt-1 max-h-[70dvh] w-full overflow-y-auto rounded-[4px] border border-controle bg-folha py-1 shadow-[0_10px_24px_-8px_rgb(0_0_0/0.4)] max-sm:fixed max-sm:inset-x-3 max-sm:w-auto">
          {r.isError ? <li className="px-3 py-3 text-vermelho">Não foi possível buscar agora.</li> : r.isPending ? <li className="px-3 py-3 text-tinta2">Buscando…</li> : itens.length === 0 ? <li className="px-3 py-3 text-tinta2">Nada encontrado para "{q}".</li>
            : itens.map((x, n) => <li key={x.tipo + x.id} id={`${id}-${n}`} role="option" aria-selected={n === i} onPointerDown={(e) => { e.preventDefault(); abrir(x); }} onPointerEnter={() => setI(n)} className={juntar('flex min-h-11 cursor-pointer items-baseline gap-3 px-3 py-2', n === i && 'bg-realce')}><span className="w-24 shrink-0 text-[0.8125rem] text-tinta2">{DESTINO[x.tipo][1]}</span><span className="min-w-0"><span className="font-semibold">{x.titulo}</span>{x.subtitulo && <span className="block text-[0.875rem] text-tinta2">{x.subtitulo}</span>}</span></li>)}
        </ul>
      )}
    </div>
  );
}
function Sino() {
  const n = useApi('notificacoes.listar', { query: { naoLidas: true, porPagina: 1 } }, { intervalo: 60_000 });
  const total = n.data?.naoLidas ?? 0;
  return <Link to="/notificacoes" aria-label={total ? `Avisos: ${plural(total, 'não lido', 'não lidos')}` : 'Avisos'} className="toque relative inline-grid place-content-center rounded-[4px] text-tinta2 hover:bg-realce hover:text-tinta"><Icone nome="sino" />{total > 0 && <span className="absolute top-0.5 right-0 min-w-5 rounded-full bg-vermelho-cheio px-1 text-center text-xs leading-5 font-bold text-white">{total > 99 ? '99+' : total}</span>}</Link>;
}
export function useSair() {
  const { sair } = useAcesso();
  const fila = useFila();
  const d = useDialogos();
  return async () => {
    const n = await fila.naoEnviados();
    if (n > 0 && !(await d.perguntar({ titulo: 'Há dados que ainda não foram enviados', perigo: true, acao: 'Sair mesmo assim', texto: `${plural(n, 'registro continua', 'registros continuam')} só neste aparelho. ${n === 1 ? 'Ele será enviado' : 'Eles serão enviados'} quando você entrar de novo, com internet, neste mesmo aparelho.` }))) return;
    try { await sair(); await fila.limparCopias(); } catch { d.avisar('Sem conexão. Para sair da conta é preciso internet.', 'erro'); }
  };
}
export function EscolherTema() {
  const [t, setT] = useState<Tema>(() => { try { return (localStorage.getItem('rrvm.tema') as Tema | null) ?? 'sistema'; } catch { return 'sistema'; } });
  return <div className="flex gap-1.5" role="group" aria-label="Tema">{([['claro', 'Claro'], ['escuro', 'Escuro'], ['sistema', 'Do aparelho']] as const).map(([v, r]) => <Botao key={v} aria-pressed={t === v} tom={t === v ? 'principal' : 'normal'} className="flex-1" onClick={() => { setT(v); aplicarTema(v); }}>{r}</Botao>)}</div>;
}
function Conta({ aberto, fechar, comMenu }: { aberto: boolean; fechar: () => void; comMenu: boolean }) {
  const s = useSessao();
  const sair = useSair();
  const ir = useNavigate();
  return (
    <Dialogo aberto={aberto} titulo={comMenu ? 'Menu' : 'Sua conta'} aoFechar={fechar}>
      {comMenu && <nav aria-label="Menu completo" className="-mx-2"><Menu aoIr={fechar} /></nav>}
      <div className={juntar('grid gap-3', comMenu && 'border-t border-linha pt-4')}>
        <div><p className="font-semibold">{s.nome}</p><p className="text-tinta2">{s.perfis.map((p) => ROTULO_PERFIL[p]).join(', ')}</p></div>
        <EscolherTema />
        <div className="flex gap-2 *:flex-1"><Botao onClick={() => { fechar(); void ir('/senha'); }}>Trocar senha</Botao><Botao icone="sair" onClick={() => { fechar(); void sair(); }}>Sair da conta</Botao></div>
      </div>
    </Dialogo>
  );
}
export const Logo = ({ className }: { className?: string }) => <img src="/logo-rrvm.webp" width={480} height={275} alt="RRVM Assessoria Técnica" className={juntar('h-auto', className)} />;

export function Moldura() {
  const s = useSessao();
  const { estado } = useAcesso();
  useLigarFila(estado.fase === 'dentro' && estado.expirou);
  const [conta, setConta] = useState<false | 'conta' | 'menu'>(false);
  const { pathname } = useLocation();
  const campo = soCampo(s.perfis);
  const atalhos = atalhosDe(s.perfis, !!s.profissionalId);
  /** No atendimento, a base da tela é da ação do momento (iniciar, pausar, concluir). */
  const emAtendimento = /^\/campo\/[^/]+/.test(pathname);
  const conteudo = useRef<HTMLElement>(null);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14.5rem_minmax(0,1fr)]">
      <a href="#conteudo" className="sr-only z-50 bg-folha p-3 focus:not-sr-only focus:fixed" onClick={(e) => { e.preventDefault(); conteudo.current?.focus(); }}>Ir para o conteúdo</a>
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-linha bg-folha lg:flex">
        <Link to="/" className="block shrink-0 border-b border-linha bg-white px-5 py-3" aria-label="RRVM, ir para o início"><Logo className="w-32" /></Link>
        <nav aria-label="Menu" className="py-3"><Menu /></nav>
      </aside>
      <div className="flex min-w-0 flex-col">
        <header data-topo className="sticky top-0 z-20 flex items-center gap-2 border-b border-linha bg-folha px-3 py-2 lg:px-8">
          <Link to="/" className="grid min-h-11 shrink-0 place-content-center rounded-[4px] bg-white px-1 lg:hidden" aria-label="RRVM, ir para o início"><Logo className="w-15" /></Link>
          <Busca campo={campo} />
          <div className="ml-auto flex shrink-0 items-center gap-1"><Sino /><button type="button" onClick={() => setConta('conta')} className="toque hidden items-center gap-2 rounded-[4px] px-2 font-semibold hover:bg-realce lg:flex"><Icone nome="usuario" />{s.nome.split(' ')[0]}</button>{(campo || emAtendimento) && <BotaoIcone className="lg:hidden" icone="usuario" rotulo="Sua conta" onClick={() => setConta(campo ? 'conta' : 'menu')} />}</div>
        </header>
        {estado.fase === 'dentro' && estado.semRede && !pathname.startsWith('/campo') && <p role="status" className="bg-amarelo-cheio px-4 py-2 text-center font-semibold text-[#14222f] lg:px-6">Sem internet. Só "Meus atendimentos" funciona agora. <Link className="underline" to="/campo">Abrir</Link></p>}
        <main id="conteudo" ref={conteudo} tabIndex={-1} className="mx-auto w-full max-w-[90rem] flex-1 px-4 pt-5 pb-28 outline-none lg:px-8 lg:pt-7 lg:pb-12"><Suspense fallback={<Carregando />}><Outlet /></Suspense></main>
      </div>
      {!emAtendimento && !campo && (
        <nav aria-label="Atalhos" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-linha bg-folha pb-[env(safe-area-inset-bottom)] lg:hidden">
          {atalhos.map((i) => <NavLink key={i.para} to={i.para} end={i.para === '/'} className={({ isActive }) => juntar('grid min-h-15 min-w-0 flex-1 place-content-center justify-items-center gap-0.5 border-t-[3px] px-1 text-[0.75rem]', isActive ? 'border-verde-cheio font-bold' : 'border-transparent text-tinta2')}><Icone nome={i.icone} /><span className="max-w-full truncate">{CURTO[i.para] ?? i.texto}</span></NavLink>)}
          <button type="button" onClick={() => setConta('menu')} className="grid min-h-15 flex-1 place-content-center justify-items-center gap-0.5 border-t-[3px] border-transparent text-[0.75rem] text-tinta2"><Icone nome="menu" />Menu</button>
        </nav>
      )}
      <Conta aberto={!!conta} comMenu={conta === 'menu'} fechar={() => setConta(false)} />
    </div>
  );
}
const CURTO: Record<string, string> = { '/planejamento': 'Planejar', '/os': 'OS', '/campo': 'Campo', '/suporte': 'Suporte', '/faturamento': 'Faturar' };
export const MolduraSimples = ({ children }: { children: ReactNode }) => (
  <main className="grid min-h-dvh max-lg:grid-rows-[auto_1fr] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
    <div className="grid content-center justify-items-center bg-white px-8 py-6 lg:justify-items-end lg:pr-20"><Logo className="w-36 lg:w-md" /></div>
    <div className="border-t-8 border-verde-cheio bg-folha px-6 py-8 lg:grid lg:content-center lg:border-t-0 lg:border-l-8 lg:px-20"><div className="mx-auto w-full max-w-sm lg:mx-0">{children}</div></div>
  </main>
);
