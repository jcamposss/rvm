import type { Aviso, NomeRota } from '@rrvm/shared';
import { montarUrl } from '@rrvm/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ErroApi } from '../api.ts';
import { DEMORA_MS, mensagemDe } from '../nucleo/consulta.ts';
import { useTitulo } from '../nucleo/filtros.ts';
import { juntar } from '../nucleo/util.ts';
import { useDialogos } from './dialogos.tsx';
import { Icone, type NomeIcone } from './icones.tsx';

export type TomBotao = 'principal' | 'normal' | 'discreto' | 'perigo';
const BOTAO: Record<TomBotao, string> = {
  principal: 'bg-marca text-white hover:bg-marca-forte border-transparent',
  normal: 'bg-folha text-tinta border-controle hover:bg-realce',
  discreto: 'bg-transparent text-elo border-transparent hover:bg-realce',
  perigo: 'bg-vermelho-cheio text-white border-transparent hover:brightness-90',
};
const classeBotao = (tom: TomBotao, extra?: string) =>
  juntar('toque inline-flex items-center justify-center gap-2 rounded-[4px] border px-3.5 py-1.5 text-center font-semibold leading-tight no-underline transition-[color,background-color,border-color,scale] duration-100 not-disabled:active:scale-[0.97] disabled:opacity-55', BOTAO[tom], extra);
type PropsBotao = { tom?: TomBotao; icone?: NomeIcone; carregando?: boolean; className?: string; children?: ReactNode };

export function Botao({ tom = 'normal', icone, carregando, className, children, disabled, type = 'button', ...r }: PropsBotao & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type={type} className={classeBotao(tom, className)} disabled={disabled || carregando} aria-busy={carregando || undefined} {...r}>
      {carregando ? <Girando /> : icone && <Icone nome={icone} tam={18} />}{children}
    </button>
  );
}
export function BotaoLink({ para, tom = 'normal', icone, className, children }: PropsBotao & { para: string }) {
  return <Link to={para} className={classeBotao(tom, className)}>{icone && <Icone nome={icone} tam={18} />}{children}</Link>;
}
export function BotaoIcone({ icone, rotulo, className, ...r }: { icone: NomeIcone; rotulo: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" aria-label={rotulo} title={rotulo} className={juntar('toque inline-grid shrink-0 place-content-center rounded-[4px] text-tinta2 hover:bg-realce hover:text-tinta disabled:opacity-40', className)} {...r}><Icone nome={icone} /></button>;
}
/** Abre CSV, PDF ou anexo pelo próprio navegador, com a sessão. */
export function BotaoArquivo({ rota, params, query, children, tom = 'normal', icone = 'baixar' }: { rota: NomeRota; params?: Record<string, string>; query?: Record<string, unknown>; children: ReactNode; tom?: TomBotao; icone?: NomeIcone }) {
  const { avisar } = useDialogos();
  // PDF e planilha são montados na hora; anexo já está pronto e abre logo.
  const aviso = /\.csv$/.test(rota) ? 'Preparando a planilha. O download começa em instantes.' : /pdf$/i.test(rota) ? 'Montando o PDF. Ele abre em outra aba em instantes.' : null;
  return <a href={montarUrl(rota, params, query)} target="_blank" rel="noopener" onClick={() => aviso && avisar(aviso)} className={classeBotao(tom)}><Icone nome={icone} tam={18} />{children}</a>;
}
const Girando = () => <span className="size-4 animate-[girar_0.8s_linear_infinite] rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />;

export type Tom = 'neutro' | 'azul' | 'verde' | 'amarelo' | 'vermelho';
const TOM: Record<Tom, string> = {
  neutro: 'bg-realce text-tinta', azul: 'bg-azul-bg text-azul', verde: 'bg-verde-bg text-verde', amarelo: 'bg-amarelo-bg text-amarelo', vermelho: 'bg-vermelho-bg text-vermelho',
};
export function Selo({ tom = 'neutro', children, icone }: { tom?: Tom; children: ReactNode; icone?: NomeIcone }) {
  return <span className={juntar('inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-[3px] px-2 py-0.5 text-[0.8125rem] font-semibold leading-snug', TOM[tom])}>{icone && <Icone nome={icone} tam={14} />}{children}</span>;
}
export const CAIXA: Record<Tom, string> = {
  neutro: 'border-controle bg-realce', azul: 'border-marca bg-azul-bg', verde: 'border-verde-cheio bg-verde-bg', amarelo: 'border-amarelo-cheio bg-amarelo-bg', vermelho: 'border-vermelho-cheio bg-vermelho-bg',
};
export function Recado({ tom = 'azul', titulo, children, acao }: { tom?: Tom; titulo?: string; children?: ReactNode; acao?: ReactNode }) {
  return (
    <div className={juntar('flex flex-wrap items-center gap-x-4 gap-y-2 border-l-4 px-3.5 py-2.5', CAIXA[tom])}>
      <div className="min-w-0 flex-1 basis-60">{titulo && <p className="font-semibold">{titulo}</p>}{children}</div>{acao}
    </div>
  );
}
export function ListaAvisos({ avisos }: { avisos: Aviso[] }) {
  if (!avisos.length) return null;
  return <Recado tom="amarelo" titulo={avisos.length > 1 ? `${avisos.length} pontos de atenção` : undefined}><ul className={avisos.length > 1 ? 'list-disc pl-5' : ''}>{avisos.map((a) => <li key={a.codigo + a.mensagem}>{a.mensagem}</li>)}</ul></Recado>;
}

/** Título da tela. `voltar` só quando a tela tem uma lista de origem. */
export function Cabecalho({ titulo, sub, acoes, voltar, selo }: { titulo: string; sub?: ReactNode; acoes?: ReactNode; voltar?: { para: string; texto: string }; selo?: ReactNode }) {
  useTitulo(titulo);
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {voltar && <Link to={voltar.para} className="mb-1 -ml-1 inline-flex min-h-11 items-center gap-1 pr-2 font-semibold text-elo hover:underline lg:min-h-8"><Icone nome="voltar" tam={18} />{voltar.texto}</Link>}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5"><h1>{titulo}</h1>{selo}</div>
        {sub && <div className="mt-1 text-tinta2">{sub}</div>}
      </div>
      {acoes && <div className="flex flex-wrap gap-2" data-nao-imprimir>{acoes}</div>}
    </div>
  );
}
export function Secao({ titulo, acoes, children, sub, semFolha }: { titulo?: string; sub?: ReactNode; acoes?: ReactNode; children: ReactNode; semFolha?: boolean }) {
  const id = useId();
  return (
    <section aria-labelledby={titulo ? id : undefined} className="min-w-0">
      {titulo && <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><div><h2 id={id}>{titulo}</h2>{sub && <p className="text-tinta2">{sub}</p>}</div>{acoes && <div className="flex flex-wrap gap-2">{acoes}</div>}</div>}
      {semFolha ? children : <div className="rounded-[6px] border border-linha bg-folha p-4 lg:p-5">{children}</div>}
    </section>
  );
}
export function Dados({ itens, colunas = 3 }: { itens: [string, ReactNode][]; colunas?: 1 | 2 | 3 | 4 }) {
  const grade = { 1: '', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-2 xl:grid-cols-3', 4: 'grid-cols-2 lg:grid-cols-4' }[colunas];
  return (
    <dl className={juntar('grid gap-x-6 gap-y-3.5', grade)}>
      {itens.map(([r, v]) => <div key={r} className="min-w-0"><dt className="text-[0.8125rem] text-tinta2">{r}</dt><dd className="whitespace-pre-line font-medium">{v == null || v === '' || v === false ? <span className="font-normal text-tinta2">Não informado</span> : v}</dd></div>)}
    </dl>
  );
}

export function Carregando({ linhas = 5 }: { linhas?: number }) {
  const [demora, setDemora] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDemora(true), DEMORA_MS); return () => clearTimeout(t); }, []);
  return (
    <div role="status" aria-label="Carregando" className="grid gap-2.5">
      {Array.from({ length: linhas }, (_, i) => <div key={i} className="h-12 animate-[carregar_1.4s_ease-in-out_infinite] rounded-[4px] bg-realce" style={{ animationDelay: `${i * 90}ms` }} />)}
      {demora && <p className="text-tinta2">Está demorando mais que o normal. Pode ser a conexão; continuamos tentando.</p>}
    </div>
  );
}
export function Vazio({ titulo, children, acao }: { titulo: string; children?: ReactNode; acao?: ReactNode }) {
  return <div className="rounded-[6px] border border-dashed border-controle px-5 py-8 text-center"><p className="font-semibold">{titulo}</p>{children && <p className="mx-auto mt-1 max-w-prose text-tinta2">{children}</p>}{acao && <div className="mt-4 flex justify-center">{acao}</div>}</div>;
}
export function Falha({ erro, tentar }: { erro: unknown; tentar?: () => void }) {
  const s = erro instanceof ErroApi ? erro.status : 0;
  const titulo = s === 404 ? 'Não encontramos este registro' : s === 403 ? 'Seu perfil não abre esta tela' : s === 501 ? 'Esta parte ainda não está disponível' : erro instanceof TypeError ? 'Sem conexão com o servidor' : 'Não foi possível carregar';
  const texto = s === 404 ? 'O endereço pode estar errado ou o registro pertence a outra equipe.' : s === 403 ? 'Se você precisa deste acesso, fale com o administrador do sistema.' : erro instanceof TypeError ? 'Confira a internet e tente de novo.' : mensagemDe(erro);
  return (
    <div role="alert" className="rounded-[6px] border border-linha bg-folha px-5 py-8 text-center">
      <p className="font-semibold">{titulo}</p><p className="mx-auto mt-1 max-w-prose text-tinta2">{texto}</p>
      {tentar && s !== 404 && s !== 403 && <Botao className="mt-4" onClick={tentar}>Tentar de novo</Botao>}
    </div>
  );
}
export const SemAcesso = () => <Falha erro={new ErroApi(403, { codigo: 'sem_permissao', mensagem: '', requisicaoId: '' })} />;
/** Carregando, erro e conteúdo de uma leitura, sempre do mesmo jeito. */
export function Consulta<T>({ q, children, linhas }: { q: UseQueryResult<T, Error>; children: (d: T) => ReactNode; linhas?: number }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.isError) return <Falha erro={q.error} tentar={() => void q.refetch()} />;
  return <Carregando linhas={linhas} />;
}

export function Abas<T extends string>({ abas, atual, aoMudar, rotulo }: { abas: { id: T; texto: string; conta?: number }[]; atual: T; aoMudar: (id: T) => void; rotulo: string }) {
  const lista = useRef<HTMLDivElement>(null);
  const tecla = (e: React.KeyboardEvent) => {
    const passo = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const i = (abas.findIndex((a) => a.id === atual) + passo + abas.length) % abas.length;
    aoMudar(abas[i]!.id);
    lista.current?.querySelectorAll('button')[i]?.focus();
  };
  return (
    <div ref={lista} role="tablist" aria-label={rotulo} onKeyDown={tecla} className="flex flex-wrap gap-x-1 border-b border-linha" data-nao-imprimir>
      {abas.map((a) => (
        <button key={a.id} type="button" role="tab" aria-selected={a.id === atual} tabIndex={a.id === atual ? 0 : -1} onClick={() => aoMudar(a.id)}
          className={juntar('min-h-11 border-b-[3px] px-3 font-semibold', a.id === atual ? 'border-marca text-tinta' : 'border-transparent text-tinta2 hover:text-tinta')}>
          {a.texto}{a.conta != null && <span className="ml-1.5 font-normal text-tinta2">{a.conta}</span>}
        </button>
      ))}
    </div>
  );
}
/** Escolha entre 2 ou 3 formas de ver a mesma coisa. */
export function Alternar<T extends string>({ opcoes, atual, aoMudar, rotulo }: { opcoes: [T, string][]; atual: T; aoMudar: (v: T) => void; rotulo: string }) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex rounded-[4px] border border-controle bg-folha lg:p-0.5">
      {opcoes.map(([v, t]) => <button key={v} type="button" aria-pressed={v === atual} onClick={() => aoMudar(v)} className={juntar('min-h-11 rounded-[3px] px-3.5 font-semibold lg:min-h-8', v === atual ? 'bg-marca text-white' : 'text-tinta2 hover:text-tinta')}>{t}</button>)}
    </div>
  );
}
export const Pagina = ({ children, estreita }: { children: ReactNode; estreita?: boolean }) => <div className={juntar('grid grid-cols-[minmax(0,1fr)] gap-6', estreita && 'max-w-4xl')}>{children}</div>;
export const Elo = ({ para, children }: { para: string; children: ReactNode }) => <Link to={para} className="font-semibold text-elo hover:underline max-lg:py-3">{children}</Link>;
