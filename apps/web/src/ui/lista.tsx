import type { NomeRota, Pagina as PaginaApi } from '@rrvm/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { useAtrasado, useMidia } from '../nucleo/filtros.ts';
import { juntar, plural } from '../nucleo/util.ts';
import { Botao, BotaoArquivo, BotaoIcone, Consulta, Vazio } from './basicos.tsx';
import { Icone } from './icones.tsx';

export type Coluna<T> = {
  titulo: string; ver: (t: T) => ReactNode; /** Nome da ordenação na API. */ ordem?: string; direita?: boolean;
  /** No celular: título do cartão, canto direito, linha com rótulo (padrão) ou fora. */ cartao?: 'titulo' | 'canto' | 'linha' | 'fora';
  /** Coluna que some em telas médias. */ larga?: boolean;
};
type Ordem = { ordenar: string; direcao: string; muda: (o: { ordenar: string; direcao: string }) => void };

/** Tabela no computador, cartões no celular. A primeira coluna leva ao registro. */
export function Lista<T>({ itens, colunas, chave, para, ordem, rotulo, acoes }: { itens: T[]; colunas: Coluna<T>[]; chave: (t: T) => string; para?: (t: T) => string | null; ordem?: Ordem; rotulo: string; acoes?: (t: T) => ReactNode }) {
  const tabela = useMidia('(min-width: 64rem)');
  const amplo = useMidia('(min-width: 80rem)');
  if (!tabela) return (
    <ul aria-label={rotulo} className="grid gap-2.5 sm:grid-cols-2">
      {itens.map((t) => {
        const titulo = colunas.find((c) => c.cartao === 'titulo') ?? colunas[0]!;
        const canto = colunas.find((c) => c.cartao === 'canto');
        const destino = para?.(t);
        return (
          <li key={chave(t)} className="relative min-w-0 rounded-[6px] border border-linha bg-folha p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
              <div className="min-w-0 text-[1.0625rem] font-semibold">{destino ? <Link to={destino} className="text-elo after:absolute after:inset-0 after:rounded-[6px]">{titulo.ver(t)}</Link> : titulo.ver(t)}</div>
              {canto && <div>{canto.ver(t)}</div>}
            </div>
            <dl className="mt-2 grid gap-1">
              {colunas.filter((c) => c !== titulo && c !== canto && c.cartao !== 'fora').map((c) => { const v = c.ver(t); return v == null || v === '' || v === false ? null : <div key={c.titulo} className="flex items-baseline justify-between gap-4"><dt className="shrink-0 text-[0.875rem] text-tinta2">{c.titulo}</dt><dd className="min-w-0 text-right">{v}</dd></div>; })}
            </dl>
            {acoes && <div className="relative mt-3 flex flex-wrap gap-2 empty:hidden">{acoes(t)}</div>}
          </li>
        );
      })}
    </ul>
  );
  const vistas = colunas.filter((c) => amplo || !c.larga);
  return (
    <div className="overflow-x-auto rounded-[6px] border border-linha bg-folha">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">{rotulo}</caption>
        <thead><tr className="border-b border-linha">{vistas.map((c) => { const ativa = ordem && c.ordem === ordem.ordenar; return (
          <th key={c.titulo} scope="col" aria-sort={ativa ? (ordem.direcao === 'asc' ? 'ascending' : 'descending') : undefined} className={juntar('px-3 py-1 align-bottom text-[0.8125rem] font-semibold text-tinta2 first:pl-4 last:pr-4', c.direita && 'text-right')}>
            {ordem && c.ordem ? <button type="button" className={juntar('inline-flex min-h-9 items-center gap-1 hover:text-tinta', ativa && 'text-tinta')} onClick={() => ordem.muda({ ordenar: c.ordem!, direcao: ativa && ordem.direcao === 'asc' ? 'desc' : 'asc' })}>{c.titulo}{ativa && <Icone nome={ordem.direcao === 'asc' ? 'cima' : 'baixo'} tam={14} />}</button> : <span className="inline-flex min-h-9 items-center">{c.titulo}</span>}
          </th>); })}{acoes && <th className="w-px px-3"><span className="sr-only">Ações</span></th>}</tr></thead>
        <tbody>{itens.map((t) => { const destino = para?.(t); return (
          <tr key={chave(t)} className="relative border-b border-linha last:border-0 hover:bg-realce/60">
            {vistas.map((c, i) => <td key={c.titulo} className={juntar('px-3 py-2.5 align-top first:pl-4 last:pr-4', c.direita && 'text-right')}>{i === 0 && destino ? <Link to={destino} className="font-semibold whitespace-nowrap text-elo after:absolute after:inset-0">{c.ver(t)}</Link> : c.ver(t)}</td>)}
            {acoes && <td className="relative px-3 py-1.5 pr-4"><div className="flex flex-wrap justify-end gap-1.5 whitespace-nowrap">{acoes(t)}</div></td>}
          </tr>); })}</tbody>
      </table>
    </div>
  );
}
export function Paginacao({ total, pagina, porPagina, irPara }: { total: number; pagina: number; porPagina: number; irPara: (p: number) => void }) {
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  if (paginas === 1) return null;
  return (
    <nav aria-label="Páginas" className="flex items-center justify-between gap-3">
      <p className="text-tinta2">{(pagina - 1) * porPagina + 1} a {Math.min(total, pagina * porPagina)} de {total.toLocaleString('pt-BR')}</p>
      <div className="flex items-center gap-1"><BotaoIcone icone="voltar" rotulo="Página anterior" disabled={pagina <= 1} onClick={() => irPara(pagina - 1)} /><span className="px-1">{pagina} de {paginas}</span><BotaoIcone icone="avancar" rotulo="Próxima página" disabled={pagina >= paginas} onClick={() => irPara(pagina + 1)} /></div>
    </nav>
  );
}
type PropsPaginada<T> = { q: UseQueryResult<PaginaApi<T>, Error>; irPara: (p: number) => void; vazio: ReactNode; filtrando?: boolean; limpar?: () => void; children: (itens: T[]) => ReactNode };
export function ListaPaginada<T>({ q, irPara, vazio, filtrando, limpar, children }: PropsPaginada<T>) {
  return <Consulta q={q} linhas={8}>{(d) => d.itens.length === 0
    ? (filtrando ? <Vazio titulo="Nada com estes filtros" acao={limpar && <Botao onClick={limpar}>Limpar filtros</Botao>}>Mude a busca ou tire algum filtro.</Vazio> : vazio)
    : <div className={juntar('grid grid-cols-[minmax(0,1fr)] gap-3', q.isPlaceholderData && 'opacity-60')} aria-busy={q.isPlaceholderData}>{children(d.itens)}<Paginacao total={d.total} pagina={d.pagina} porPagina={d.porPagina} irPara={irPara} /></div>}</Consulta>;
}

/** Busca sempre à vista; os demais filtros abrem por botão no celular. */
export function Filtros({ q, aoBuscar, exemplo, ativos = 0, limpar, children, total, nomes, csv, recolhido }: { /** Muitos filtros: ficam atrás do botão também no computador. */ recolhido?: boolean; q?: string; aoBuscar?: (q: string) => void; exemplo?: string; ativos?: number; limpar?: () => void; children?: ReactNode; total?: number; nomes?: [string, string]; csv?: { rota: NomeRota; query?: Record<string, unknown>; params?: Record<string, string> } }) {
  const [texto, setTexto] = useState(q ?? '');
  const [aberto, setAberto] = useState(false);
  const atrasado = useAtrasado(texto, 350);
  const id = useId();
  useEffect(() => { if (atrasado === texto && atrasado !== (q ?? '')) aoBuscar?.(atrasado); }, [atrasado]);
  useEffect(() => { setTexto((t) => (t.trim() === (q ?? '') ? t : (q ?? ''))); }, [q]);
  return (
    <div className="grid gap-3" data-nao-imprimir>
      <div className="flex flex-wrap items-center gap-2">
        {aoBuscar && <div className="relative min-w-0 flex-1 basis-60 lg:max-w-md"><label htmlFor={id} className="sr-only">Buscar</label><Icone nome="busca" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-tinta2" /><input id={id} type="search" value={texto} maxLength={100} onChange={(e) => setTexto(e.target.value)} placeholder={exemplo} className="controle pl-10" /></div>}
        {children && <Botao icone="filtro" className={recolhido ? '' : 'lg:hidden'} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>Filtros{ativos > 0 && ` (${ativos})`}</Botao>}
        {(ativos > 0 || !!q) && limpar && <Botao tom="discreto" onClick={limpar}>Limpar</Botao>}
        <div className="ml-auto flex items-center gap-3">{total != null && nomes && <p className="text-tinta2" role="status">{plural(total, ...nomes)}</p>}{csv && <BotaoArquivo rota={csv.rota} params={csv.params} query={csv.query} tom="discreto">Planilha<span className="sr-only"> em CSV com estes filtros</span></BotaoArquivo>}</div>
      </div>
      {children && <div className={juntar('grid grid-cols-2 items-end gap-2.5 sm:grid-cols-3 lg:flex lg:flex-wrap lg:*:w-44', !aberto && (recolhido ? 'hidden lg:hidden' : 'max-lg:hidden'))}>{children}</div>}
    </div>
  );
}
