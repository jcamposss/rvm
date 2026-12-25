import { type Agenda as DadosAgenda, type AtendimentoLista, type Data, hojeSP, mesDe, somarDias, somarMeses, ultimoDia } from '@rrvm/shared';
import { Link } from 'react-router';
import { useApi } from '../nucleo/consulta.ts';
import { useFiltros, useMidia } from '../nucleo/filtros.ts';
import { TOM_ATENDIMENTO } from '../nucleo/rotulos.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { diaMes, formatarDiaCurto, formatarDiaLongo, formatarMes, inicioSemana, juntar, plural } from '../nucleo/util.ts';
import { Alternar, Botao, BotaoIcone, BotaoLink, Cabecalho, CAIXA, Consulta, Pagina, Vazio } from '../ui/basicos.tsx';
import { Selecao } from '../ui/campos.tsx';
import { CartaoAtendimento } from '../ui/dominio.tsx';
import { Icone } from '../ui/icones.tsx';

const dias = (de: Data, n: number) => Array.from({ length: n }, (_, i) => somarDias(de, i));
const noDia = (itens: AtendimentoLista[], d: Data) => itens.filter((a) => a.dataInicio <= d && a.dataFim >= d).sort((a, b) => (a.horaInicio ?? '').localeCompare(b.horaInicio ?? ''));

export function Agenda() {
  const pode = usePode();
  const largo = useMidia('(min-width: 64rem)');
  const hoje = hojeSP();
  const { f, muda } = useFiltros({ visao: 'semana', dia: hoje, profissionalId: '', veiculoId: '' });
  const mes = f.visao === 'mes';
  const de = mes ? inicioSemana(`${mesDe(f.dia)}-01`) : inicioSemana(f.dia);
  const nDias = mes ? (somarDias(de, 35) <= ultimoDia(mesDe(f.dia)) ? 42 : 35) : 7;
  const lista = dias(de, nDias);
  const q = useApi('agenda', { query: { de, ate: lista.at(-1)!, profissionalId: f.profissionalId || undefined, veiculoId: f.veiculoId || undefined } }, { manter: true, intervalo: 120_000 });
  const mover = (n: number) => muda({ dia: mes ? `${somarMeses(mesDe(f.dia), n)}-01` : somarDias(de, n * 7) });
  const titulo = mes ? formatarMes(mesDe(f.dia)) : `${diaMes(de)} a ${diaMes(lista[6])}`;
  return (
    <Pagina>
      <Cabecalho titulo="Agenda" acoes={<><Alternar rotulo="Período" atual={mes ? 'mes' : 'semana'} aoMudar={(visao) => muda({ visao })} opcoes={[['semana', 'Semana'], ['mes', 'Mês']]} />{pode('agenda:alterar') && <BotaoLink para="/atendimentos/novo" tom="principal" icone="mais">Agendar visita</BotaoLink>}</>} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-1"><BotaoIcone icone="voltar" rotulo={mes ? 'Mês anterior' : 'Semana anterior'} onClick={() => mover(-1)} /><p className="condensado min-w-36 text-center text-xl font-bold" aria-live="polite">{titulo}</p><BotaoIcone icone="avancar" rotulo={mes ? 'Próximo mês' : 'Próxima semana'} onClick={() => mover(1)} /><Botao onClick={() => muda({ dia: hoje })} disabled={lista.includes(hoje) && (!mes || mesDe(f.dia) === mesDe(hoje))}>Hoje</Botao></div>
        <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:*:w-48"><Selecao rotulo="Profissional" semRotulo vazio="Toda a equipe" valor={f.profissionalId} opcoes={(q.data?.profissionais ?? []).map((p) => [p.id, p.nome] as const)} aoMudar={(profissionalId) => muda({ profissionalId })} /><Selecao rotulo="Veículo" semRotulo vazio="Todos os veículos" valor={f.veiculoId} opcoes={(q.data?.veiculos ?? []).map((v) => [v.id, v.nome] as const)} aoMudar={(veiculoId) => muda({ veiculoId })} /></div>
      </div>
      <Consulta q={q} linhas={7}>{(d) => (!largo ? <PorDia d={d} lista={mes ? lista.filter((x) => mesDe(x) === mesDe(f.dia)) : lista} hoje={hoje} /> : mes ? <Mes d={d} lista={lista} mes={mesDe(f.dia)} hoje={hoje} abrir={(dia) => muda({ dia, visao: 'semana' })} /> : <Semana d={d} lista={lista} hoje={hoje} so={f.profissionalId} />)}</Consulta>
    </Pagina>
  );
}
function Bloco({ a, curto }: { a: AtendimentoLista; curto?: boolean }) {
  const conflito = a.avisos.some((x) => x.codigo === 'conflito_agenda');
  return (
    <Link to={`/atendimentos/${a.id}`} title={`${a.cliente.nome}, ${a.escopos.map((e) => e.codigo).join(', ')}, ${a.responsavel.nome}${conflito ? '. Conflito de agenda' : ''}`} className={juntar('block min-w-0 rounded-[3px] border-l-4 px-1.5 py-1 leading-tight hover:brightness-95', CAIXA[conflito ? 'vermelho' : TOM_ATENDIMENTO[a.estado]])}>
      <span className={juntar('text-[0.8125rem] font-semibold', curto ? 'block truncate' : 'line-clamp-3')}>{conflito && <Icone nome="alerta" tam={13} className="mr-1 inline align-[-2px]" />}{a.horaInicio && `${a.horaInicio} `}{a.cliente.nome}</span>
      {!curto && <span className="block truncate text-[0.8125rem]">{a.escopos.map((e) => e.codigo).join(', ')}</span>}
    </Link>
  );
}
/** Uma linha por profissional: mostra quem está livre e quem está sobrecarregado. */
function Semana({ d, lista, hoje, so }: { d: DadosAgenda; lista: Data[]; hoje: Data; so: string }) {
  const pode = usePode();
  const pessoas = d.profissionais.filter((p) => !so || p.id === so);
  if (!pessoas.length) return <Vazio titulo="Nenhum profissional cadastrado">Cadastre a equipe em "Equipe e veículos".</Vazio>;
  return (
    <table className="w-full table-fixed border-collapse rounded-[6px] bg-folha"><caption className="sr-only">Agenda da semana por profissional</caption>
      <thead><tr><th className="w-40 border border-linha p-2 text-left font-semibold">Equipe</th>{lista.map((x) => <th key={x} scope="col" aria-current={x === hoje ? 'date' : undefined} className={juntar('border border-linha p-2 text-left font-semibold', x === hoje ? 'bg-marca text-white' : [5, 6].includes(lista.indexOf(x)) && 'text-tinta2')}>{formatarDiaCurto(x)}</th>)}</tr></thead>
      <tbody>{pessoas.map((p) => { const meus = d.itens.filter((a) => a.responsavel.id === p.id || a.auxiliares.some((x) => x.id === p.id)); return (
        <tr key={p.id}><th scope="row" className="border border-linha p-2 text-left align-top font-medium">{p.nome}<span className="block text-[0.8125rem] font-normal text-tinta2">{meus.length ? plural(meus.length, 'visita', 'visitas') : 'Livre'}</span></th>
          {lista.map((x) => <td key={x} className={juntar('group relative h-16 border border-linha p-1 align-top', x === hoje && 'bg-azul-bg/50')}><div className="grid gap-1">{noDia(meus, x).map((a) => <Bloco key={a.id} a={a} />)}</div>
            {pode('agenda:alterar') && x >= hoje && !noDia(meus, x).length && <Link to={`/atendimentos/novo?responsavel=${p.id}&dia=${x}`} aria-label={`Agendar ${p.nome} em ${formatarDiaCurto(x)}`} className="absolute inset-0 grid place-content-center text-elo opacity-0 group-hover:opacity-100 focus-visible:opacity-100"><Icone nome="mais" /></Link>}</td>)}</tr>); })}</tbody></table>
  );
}
function Mes({ d, lista, mes, hoje, abrir }: { d: DadosAgenda; lista: Data[]; mes: string; hoje: Data; abrir: (d: Data) => void }) {
  return (
    <div className="grid grid-cols-7 border-t border-l border-linha bg-folha">
      {['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'].map((x) => <p key={x} className="border-r border-b border-linha px-2 py-1.5 font-semibold text-tinta2">{x}</p>)}
      {lista.map((x) => { const l = noDia(d.itens, x); return (
        <div key={x} className={juntar('min-h-28 min-w-0 border-r border-b border-linha p-1.5', mesDe(x) !== mes && 'bg-fundo')}>
          <button type="button" onClick={() => abrir(x)} aria-label={`${formatarDiaLongo(x)}, ${plural(l.length, 'visita', 'visitas')}`} aria-current={x === hoje ? 'date' : undefined} className={juntar('mb-1 grid size-7 place-content-center rounded-[3px] font-semibold', x === hoje ? 'bg-marca text-white' : mesDe(x) !== mes ? 'text-tinta2' : 'hover:bg-realce')}>{Number(x.slice(8))}</button>
          <div className="grid gap-1">{l.slice(0, 3).map((a) => <Bloco key={a.id} a={a} curto />)}{l.length > 3 && <button type="button" onClick={() => abrir(x)} className="px-1.5 text-left text-[0.8125rem] font-semibold text-elo hover:underline">Mais {l.length - 3}</button>}</div>
        </div>); })}
    </div>
  );
}
function PorDia({ d, lista, hoje }: { d: DadosAgenda; lista: Data[]; hoje: Data }) {
  const cheios = lista.map((x) => [x, noDia(d.itens, x)] as const).filter(([x, l]) => l.length || x === hoje);
  if (!cheios.some(([, l]) => l.length)) return <Vazio titulo="Nenhuma visita neste período" />;
  return <div className="grid gap-6">{cheios.map(([x, l]) => <section key={x} aria-label={formatarDiaLongo(x)}><h2 className={juntar('mb-2 border-b-4 pb-1', x === hoje ? 'border-verde-cheio' : 'border-linha')}>{x === hoje ? `Hoje, ${formatarDiaLongo(x).toLowerCase()}` : formatarDiaLongo(x)}</h2>{l.length ? <div className="grid gap-2.5 sm:grid-cols-2">{l.map((a) => <CartaoAtendimento key={a.id} a={a} para={`/atendimentos/${a.id}`} />)}</div> : <p className="text-tinta2">Nenhuma visita hoje.</p>}</section>)}</div>;
}
