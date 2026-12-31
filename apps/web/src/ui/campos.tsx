import { cnpjValido, cpfCnpjValido, type Desconto, formatarCpfCnpj, formatarReais, lerReais, limparDocumento } from '@rrvm/shared';
import { createContext, type FormEvent, type ReactNode, useContext, useEffect, useId, useRef, useState } from 'react';
import type { Erros } from '../nucleo/consulta.ts';
import { useAtrasado } from '../nucleo/filtros.ts';
import { escreverDecimal, juntar, lerDecimal } from '../nucleo/util.ts';
import { Botao, BotaoIcone, Recado } from './basicos.tsx';
import { Icone } from './icones.tsx';

const ErrosCtx = createContext<{ erros: Erros; usados: Set<string> }>({ erros: {}, usados: new Set() });

/** Mostra cada erro no seu campo (pelo `nome`) e, no topo, os que não têm campo na tela. */
export function Formulario({ erros, aoEnviar, children, className }: { erros: Erros; aoEnviar: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [usados] = useState(() => new Set<string>());
  const [soltos, setSoltos] = useState<string[]>([]);
  const conteudo = JSON.stringify(erros); // compara por conteúdo: redesenhar o pai não pode roubar o foco de quem digita
  useEffect(() => {
    const lista = Object.entries(JSON.parse(conteudo) as Erros);
    setSoltos([...new Set(lista.filter(([k]) => !usados.has(k)).map(([, m]) => m))]);
    if (lista.length) (ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? ref.current)?.focus();
  }, [conteudo, usados]);
  return (
    <ErrosCtx value={{ erros, usados }}>
      <form ref={ref} tabIndex={-1} noValidate className={juntar('grid grid-cols-[minmax(0,1fr)] gap-6 outline-none', className)} onSubmit={(e: FormEvent) => { e.preventDefault(); e.stopPropagation(); aoEnviar(); }}>
        {soltos.length > 0 && <div role="alert"><Recado tom="vermelho" titulo="Corrija antes de salvar"><ul className="list-disc pl-5">{soltos.map((s) => <li key={s}>{s}</li>)}</ul></Recado></div>}
        {children}
      </form>
    </ErrosCtx>
  );
}
export function useErro(nome?: string): string | undefined {
  const { erros, usados } = useContext(ErrosCtx);
  useEffect(() => { if (!nome) return; usados.add(nome); return () => { usados.delete(nome); }; }, [nome, usados]);
  return nome ? erros[nome] : undefined;
}
type Base = { rotulo: string; nome?: string; ajuda?: ReactNode; obrigatorio?: boolean; desligado?: boolean; className?: string; /** Esconde o rótulo da vista (tabelas), mas não do leitor de tela. */ semRotulo?: boolean };
type PropsControle = { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string; 'aria-required'?: true; disabled?: boolean };

export function Campo({ rotulo, nome, ajuda, obrigatorio, desligado, className, semRotulo, erroLocal, children }: Base & { erroLocal?: string; children: (p: PropsControle) => ReactNode }) {
  const id = useId();
  const doForm = useErro(nome);
  const erro = erroLocal ?? doForm;
  const desc = [erro && `${id}e`, ajuda && `${id}a`].filter(Boolean).join(' ');
  return (
    <div className={juntar('min-w-0', className)}>
      <label htmlFor={id} className={semRotulo ? 'sr-only' : 'mb-1 block font-medium'}>{rotulo}{obrigatorio && <span className="text-vermelho" aria-hidden="true"> *</span>}</label>
      {children({ id, ...(erro ? { 'aria-invalid': true } : {}), ...(desc ? { 'aria-describedby': desc } : {}), ...(obrigatorio ? { 'aria-required': true } : {}), ...(desligado ? { disabled: true } : {}) })}
      {erro && <p id={`${id}e`} className="mt-1 text-[0.875rem] font-medium text-vermelho">{erro}</p>}
      {ajuda && <p id={`${id}a`} className="mt-1 text-[0.8125rem] text-tinta2">{ajuda}</p>}
    </div>
  );
}
type Txt = Base & { valor: string | null | undefined; aoMudar: (v: string) => void; tipo?: 'text' | 'email' | 'tel' | 'password' | 'date' | 'time' | 'month' | 'datetime-local'; linhas?: number; max?: number; autoComplete?: string; exemplo?: string; min?: string; maximo?: string; modo?: 'numeric'; foco?: boolean; /** Confere ao sair do campo e escreve com a pontuação. */ documento?: 'cpfCnpj' | 'cnpj' };
/** Erro que dá para ver sem o servidor. Vazio não é erro aqui: campo obrigatório só é cobrado ao salvar. */
export function erroAoSair(valor: string, tipo?: string, documento?: Txt['documento']): string | null {
  const v = valor.trim();
  if (!v) return null;
  if (tipo === 'email' && !/^\S+@\S+\.\S+$/.test(v)) return 'Escreva o e-mail completo, como nome@empresa.com.br';
  if (documento === 'cnpj' && !cnpjValido(limparDocumento(v))) return 'CNPJ inválido. Confira os números';
  if (documento === 'cpfCnpj' && !cpfCnpjValido(v)) return 'CPF ou CNPJ inválido. Confira os números';
  return null;
}
export function Texto({ valor, aoMudar, tipo = 'text', linhas, max, autoComplete, exemplo, min, maximo, modo, foco, documento, ...b }: Txt) {
  const [erro, setErro] = useState<string | null>(null);
  const confere = tipo === 'email' || !!documento;
  const mexeu = useRef(false);
  const sair = () => {
    const v = valor ?? '', e = erroAoSair(v, tipo, documento);
    setErro(e);
    // Só passar pelo campo não muda nada, para a tela não achar que há algo a salvar.
    if (documento && mexeu.current && v.trim() && !e && formatarCpfCnpj(limparDocumento(v)) !== v) aoMudar(formatarCpfCnpj(limparDocumento(v)));
  };
  return (
    <Campo {...b} erroLocal={erro ?? undefined}>{(p) => linhas
      ? <textarea {...p} rows={linhas} maxLength={max} value={valor ?? ''} placeholder={exemplo} onChange={(e) => aoMudar(e.target.value)} className="controle" />
      : <input {...p} type={tipo} maxLength={max} value={valor ?? ''} min={min} max={maximo} placeholder={exemplo} inputMode={modo} autoFocus={foco} autoComplete={autoComplete ?? 'off'} onChange={(e) => { mexeu.current = true; setErro(null); aoMudar(e.target.value); }} onBlur={confere ? sair : undefined} className="controle" />}
    </Campo>
  );
}
export function Selecao<T extends string>({ valor, opcoes, aoMudar, vazio, ...b }: Base & { valor: T | '' | null | undefined; opcoes: readonly (readonly [T, string])[]; aoMudar: (v: T) => void; /** Texto da opção vazia; sem ele, não há opção vazia depois de escolher. */ vazio?: string }) {
  return (
    <Campo {...b}>{(p) => (
      <select {...p} value={valor ?? ''} onChange={(e) => aoMudar(e.target.value as T)} className="controle pr-8">
        {(vazio != null || !valor) && <option value="" disabled={vazio == null}>{vazio ?? 'Escolha'}</option>}
        {opcoes.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    )}</Campo>
  );
}
/** Número pt-BR guardado como inteiro (centavos, milésimos, metros...). Vazio vira null. */
export function Numero({ valor, aoMudar, escala = 1, minimoCasas = 0, sufixo, prefixo, ...b }: Base & { valor: number | null | undefined; aoMudar: (v: number | null) => void; escala?: number; minimoCasas?: number; sufixo?: string; prefixo?: string }) {
  const ler = (t: string) => (escala === 100 && prefixo === 'R$' ? lerReais(t) : lerDecimal(t, escala));
  const [texto, setTexto] = useState(() => escreverDecimal(valor, escala, minimoCasas));
  const [ruim, setRuim] = useState(false);
  useEffect(() => { setTexto((t) => (ler(t) === (valor ?? null) ? t : escreverDecimal(valor, escala, minimoCasas))); }, [valor, escala, minimoCasas]);
  return (
    <Campo {...b} erroLocal={ruim ? 'Use só números, com vírgula para decimais' : undefined}>{(p) => (
      <div className="relative">
        {prefixo && <span className="pointer-events-none absolute inset-y-0 left-3 grid place-content-center text-tinta2">{prefixo}</span>}
        <input {...p} value={texto} inputMode={escala === 1 ? 'numeric' : 'decimal'} autoComplete="off" className={juntar('controle text-right', prefixo && 'pl-9', sufixo && (sufixo.length > 2 ? 'pr-14' : 'pr-9'))}
          onChange={(e) => { const t = e.target.value; setTexto(t); const n = ler(t); setRuim(false); aoMudar(n); }}
          onBlur={() => { const n = ler(texto); if (n == null && texto.trim()) setRuim(true); else { setRuim(false); setTexto(escreverDecimal(n, escala, minimoCasas)); } }} />
        {sufixo && <span className="pointer-events-none absolute inset-y-0 right-3 grid place-content-center text-tinta2">{sufixo}</span>}
      </div>
    )}</Campo>
  );
}
export const Dinheiro = (p: Base & { valor: number | null | undefined; aoMudar: (v: number | null) => void }) => <Numero {...p} escala={100} minimoCasas={2} prefixo="R$" />;

export function CampoDesconto({ rotulo, nome, valor, aoMudar, semRotulo }: { rotulo: string; nome?: string; valor: Desconto | null | undefined; aoMudar: (d: Desconto | null) => void; semRotulo?: boolean }) {
  const [tipo, setTipo] = useState<Desconto['tipo']>(valor?.tipo ?? 'percentual');
  const muda = (v: number | null, t = tipo) => aoMudar(v == null || v === 0 ? null : { tipo: t, valor: v });
  return (
    <div className="flex items-end gap-1.5">
      <Numero className="flex-1" rotulo={rotulo} nome={nome} semRotulo={semRotulo} valor={valor?.valor ?? null} escala={100} aoMudar={muda} />
      <select aria-label={`${rotulo}: em porcentagem ou em reais`} value={tipo} onChange={(e) => { const t = e.target.value as Desconto['tipo']; setTipo(t); muda(valor?.valor ?? null, t); }} className="controle w-[4.25rem] shrink-0 px-2"><option value="percentual">%</option><option value="valor">R$</option></select>
    </div>
  );
}
export function Marcar({ rotulo, valor, aoMudar, ajuda, desligado }: { rotulo: ReactNode; valor: boolean; aoMudar: (v: boolean) => void; ajuda?: string; desligado?: boolean }) {
  return (
    <label className="flex min-h-11 items-center gap-3 lg:min-h-9">
      <input type="checkbox" checked={valor} disabled={desligado} onChange={(e) => aoMudar(e.target.checked)} className="size-5 shrink-0 accent-marca" />
      <span className="min-w-0">{rotulo}{ajuda && <span className="block text-[0.8125rem] text-tinta2">{ajuda}</span>}</span>
    </label>
  );
}
export function GrupoMarcar<T extends string>({ rotulo, nome, opcoes, valor, aoMudar }: { rotulo: string; nome?: string; opcoes: readonly (readonly [T, string])[]; valor: readonly T[]; aoMudar: (v: T[]) => void }) {
  const erro = useErro(nome);
  return (
    <fieldset className="min-w-0"><legend className="mb-1 font-medium">{rotulo}</legend>
      <div className="flex flex-wrap gap-2">
        {opcoes.map(([v, t]) => { const on = valor.includes(v); return (
          <label key={v} className={juntar('inline-flex min-h-11 items-center gap-2 rounded-[4px] border px-3 lg:min-h-9', on ? 'border-marca bg-azul-bg font-semibold text-azul' : 'border-controle')}>
            <input type="checkbox" checked={on} onChange={() => aoMudar(on ? valor.filter((x) => x !== v) : [...valor, v])} className="size-4 accent-marca" />{t}
          </label>); })}
      </div>
      {erro && <p className="mt-1 font-medium text-vermelho">{erro}</p>}
    </fieldset>
  );
}

export type OpcaoBusca = { id: string; nome: string; sub?: string | null };
/** Busca com sugestões. Setas escolhem, Enter confirma, Esc fecha. */
export function BuscaOpcao({ valor, buscar, aoMudar, exemplo, ...b }: Base & { valor: OpcaoBusca | null; buscar: (q: string) => Promise<OpcaoBusca[]>; aoMudar: (v: OpcaoBusca | null) => void; exemplo?: string }) {
  const [texto, setTexto] = useState('');
  const [aberto, setAberto] = useState(false);
  const [itens, setItens] = useState<OpcaoBusca[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [i, setI] = useState(0);
  const q = useAtrasado(texto, 250);
  const fn = useRef(buscar); fn.current = buscar;
  const lista = useId();
  useEffect(() => {
    if (!aberto) return;
    let vale = true;
    fn.current(q).then((r) => { if (vale) { setItens(r); setI(0); setFalhou(false); } }, () => { if (vale) setFalhou(true); });
    return () => { vale = false; };
  }, [q, aberto]);
  const escolher = (o: OpcaoBusca) => { aoMudar(o); setTexto(''); setAberto(false); };
  if (valor) return (
    <Campo {...b}>{(p) => (
      <div className="flex gap-1.5"><output id={p.id} className="controle flex min-w-0 flex-1 items-center"><span className="truncate">{valor.nome}{valor.sub && <span className="text-tinta2"> ({valor.sub})</span>}</span></output>
        {!b.desligado && <Botao aria-label={`Trocar ${b.rotulo.toLowerCase()}`} onClick={() => { aoMudar(null); setTimeout(() => document.getElementById(p.id)?.focus()); }}>Trocar</Botao>}</div>
    )}</Campo>
  );
  return (
    <Campo {...b}>{(p) => (
      <div className="relative">
        <input {...p} role="combobox" aria-expanded={aberto} aria-controls={lista} aria-autocomplete="list" aria-activedescendant={aberto && itens?.[i] ? `${lista}-${i}` : undefined} autoComplete="off" value={texto} placeholder={exemplo ?? 'Digite para buscar'} className="controle"
          onChange={(e) => { setTexto(e.target.value); setAberto(true); }} onFocus={() => setAberto(true)} onBlur={() => setTimeout(() => setAberto(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setAberto(true); setI((x) => Math.min(x + 1, (itens?.length ?? 1) - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
            else if (e.key === 'Enter' && aberto && itens?.[i]) { e.preventDefault(); escolher(itens[i]); }
            else if (e.key === 'Escape' && aberto) { e.stopPropagation(); setAberto(false); }
          }} />
        {aberto && (
          <ul id={lista} role="listbox" aria-label={b.rotulo} className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-[4px] border border-controle bg-folha py-1 shadow-[0_10px_24px_-8px_rgb(0_0_0/0.4)]">
            {falhou ? <li className="px-3 py-2.5 text-vermelho">Não foi possível buscar agora.</li> : !itens ? <li className="px-3 py-2.5 text-tinta2">Buscando…</li> : itens.length === 0 ? <li className="px-3 py-2.5 text-tinta2">Nada encontrado{q ? ` para "${q}"` : ''}.</li>
              : itens.map((o, n) => <li key={o.id} id={`${lista}-${n}`} role="option" aria-selected={n === i} onPointerDown={(e) => { e.preventDefault(); escolher(o); }} onPointerEnter={() => setI(n)} className={juntar('min-h-11 cursor-pointer px-3 py-2', n === i && 'bg-realce')}><span className="block font-medium">{o.nome}</span>{o.sub && <span className="block text-[0.8125rem] text-tinta2">{o.sub}</span>}</li>)}
          </ul>
        )}
      </div>
    )}</Campo>
  );
}

/** Lista de textos curtos: digite e aperte Enter. Colar várias linhas cria vários itens. */
export function ListaTextos({ rotulo, itens, aoMudar, exemplo, nome, max = 200 }: { rotulo: string; itens: string[]; aoMudar: (v: string[]) => void; exemplo?: string; nome?: string; max?: number }) {
  const [novo, setNovo] = useState('');
  const somar = (t: string) => { const l = t.split('\n').map((x) => x.trim().slice(0, max)).filter((x) => x && !itens.includes(x)); if (l.length) aoMudar([...itens, ...l]); setNovo(''); };
  return (
    <Campo rotulo={rotulo} nome={nome}>{(p) => (
      <div>
        {itens.length > 0 && <ul className="mb-2 flex flex-wrap gap-1.5">{itens.map((t, i) => (
          <li key={t} className="inline-flex max-w-full items-center rounded-[4px] bg-realce pl-2.5"><span className="min-w-0 py-1">{t}</span><button type="button" aria-label={`Tirar ${t}`} className="grid size-11 shrink-0 place-content-center text-tinta2 hover:text-vermelho lg:size-8" onClick={() => aoMudar(itens.filter((_, n) => n !== i))}><Icone nome="fechar" tam={16} /></button></li>
        ))}</ul>}
        <div className="flex gap-1.5">
          <input {...p} value={novo} maxLength={max} placeholder={exemplo} autoComplete="off" className="controle" onChange={(e) => setNovo(e.target.value)}
            onPaste={(e) => { const t = e.clipboardData.getData('text'); if (t.includes('\n')) { e.preventDefault(); somar(t); } }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); somar(novo); } }} onBlur={() => novo.trim() && somar(novo)} />
          <Botao icone="mais" aria-label={`Incluir em ${rotulo}`} onClick={() => somar(novo)} />
        </div>
      </div>
    )}</Campo>
  );
}
/** Linhas repetidas de um formulário (contatos, itens, retenções...). */
export function Linhas<T>({ titulo, itens, aoMudar, novo, textoNovo, vazio, children, chave, mover }: { titulo?: string; itens: T[]; aoMudar: (v: T[]) => void; novo: () => T; textoNovo: string; vazio?: string; mover?: boolean; chave?: (t: T, i: number) => string; children: (t: T, muda: (p: Partial<T>) => void, i: number) => ReactNode }) {
  const trocar = (i: number, j: number) => { const n = [...itens]; [n[i], n[j]] = [n[j]!, n[i]!]; aoMudar(n); };
  return (
    <div className="grid gap-3">
      {titulo && <h3>{titulo}</h3>}
      {itens.length === 0 && vazio && <p className="text-tinta2">{vazio}</p>}
      {itens.map((t, i) => (
        <div key={chave?.(t, i) ?? i} className="flex items-start gap-1 border-t border-linha pt-3 first:border-0 first:pt-0 max-sm:flex-col">
          <div className="w-full min-w-0 flex-1">{children(t, (p) => aoMudar(itens.map((x, n) => (n === i ? { ...x, ...p } : x))), i)}</div>
          <div className="flex shrink-0 self-end sm:self-start">
            {mover && <BotaoIcone icone="cima" disabled={i === 0} rotulo={`Subir item ${i + 1}`} onClick={() => trocar(i, i - 1)} />}
            <BotaoIcone icone="lixo" rotulo={`Tirar item ${i + 1}`} onClick={() => aoMudar(itens.filter((_, n) => n !== i))} />
          </div>
        </div>
      ))}
      <div><Botao icone="mais" onClick={() => aoMudar([...itens, novo()])}>{textoNovo}</Botao></div>
    </div>
  );
}
export function CampoArquivo({ rotulo, tipos, maxMB, valor, aoMudar, nome, ajuda, obrigatorio }: { rotulo: string; tipos: string; maxMB: number; valor: File | null; aoMudar: (f: File | null) => void; nome?: string; ajuda?: string; obrigatorio?: boolean }) {
  const [erro, setErro] = useState<string>();
  return (
    <Campo rotulo={rotulo} nome={nome} ajuda={ajuda} obrigatorio={obrigatorio} erroLocal={erro}>{(p) => (
      <div className="flex flex-wrap items-center gap-2">
        <input {...p} type="file" accept={tipos} className="controle file:mr-3 file:rounded-[3px] file:border-0 file:bg-realce file:px-3 file:py-1 file:font-semibold file:text-tinta"
          onChange={(e) => { const f = e.target.files?.[0] ?? null; if (f && f.size > maxMB * 1048576) { setErro(`O arquivo passa de ${maxMB} MB`); aoMudar(null); } else { setErro(undefined); aoMudar(f); } }} />
        {valor && <span className="text-tinta2">{valor.name}</span>}
      </div>
    )}</Campo>
  );
}
/** Barra de salvar, presa embaixo no celular. */
export function BarraSalvar({ enviando, texto = 'Salvar', aoVoltar, children, desligado }: { enviando: boolean; texto?: string; aoVoltar?: () => void; children?: ReactNode; desligado?: boolean }) {
  return (
    <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-wrap items-center gap-2 border-t border-linha bg-fundo px-4 py-3 lg:static lg:mx-0 lg:px-0">
      <Botao type="submit" tom="principal" carregando={enviando} disabled={desligado} className="max-lg:flex-1">{texto}</Botao>
      {aoVoltar && <Botao onClick={aoVoltar} className="max-lg:flex-1">Cancelar</Botao>}{children}
    </div>
  );
}
export const Reais = ({ c, vazio = 'Não informado' }: { c: number | null | undefined; vazio?: string }) => (c == null ? <span className="font-normal whitespace-nowrap text-tinta2">{vazio}</span> : <span className="whitespace-nowrap">{formatarReais(c)}</span>);
