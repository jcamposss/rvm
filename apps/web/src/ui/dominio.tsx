import {
  type AtendimentoLista, type Data, diasEntre, type DadosNr13, type EscopoLista, type EstadoAtendimento, type EstadoDocumento, type EstadoProposta, type Faixa, formatarData, hojeSP, type Quantidades,
  ROTULO_ESTADO_ATENDIMENTO, ROTULO_ESTADO_DOCUMENTO, ROTULO_ESTADO_PROPOSTA, ROTULO_FAIXA, ROTULO_STATUS, ROTULO_STATUS_SUPORTE, ROTULO_TIPO_NR13, type Status, type StatusSuporte,
} from '@rrvm/shared';
import { Link } from 'react-router';
import { DICA_STATUS, TOM_ATENDIMENTO, TOM_DOCUMENTO, TOM_PROPOSTA, TOM_STATUS, TOM_SUPORTE } from '../nucleo/rotulos.ts';
import { diaMes, juntar, relativo } from '../nucleo/util.ts';
import { Selo } from './basicos.tsx';
import { Numero } from './campos.tsx';

export const SeloStatus = ({ status, atrasado }: { status: Status; atrasado?: boolean }) => <span className="inline-flex flex-wrap gap-1" title={DICA_STATUS[status]}><Selo tom={TOM_STATUS[status]}>{ROTULO_STATUS[status]}</Selo>{atrasado && <Selo tom="vermelho" icone="relogio">Atrasado</Selo>}</span>;
export const SeloProposta = ({ estado, vencida }: { estado: EstadoProposta; vencida?: boolean }) => <span className="inline-flex flex-wrap gap-1"><Selo tom={TOM_PROPOSTA[estado]}>{ROTULO_ESTADO_PROPOSTA[estado]}</Selo>{vencida && <Selo tom="vermelho">Vencida</Selo>}</span>;
export const SeloAtendimento = ({ estado }: { estado: EstadoAtendimento }) => <Selo tom={TOM_ATENDIMENTO[estado]}>{ROTULO_ESTADO_ATENDIMENTO[estado]}</Selo>;
export const SeloDocumento = ({ estado }: { estado: EstadoDocumento }) => <Selo tom={TOM_DOCUMENTO[estado]}>{ROTULO_ESTADO_DOCUMENTO[estado]}</Selo>;
export const SeloSuporte = ({ status }: { status: StatusSuporte | null }) => (status ? <Selo tom={TOM_SUPORTE[status]}>{ROTULO_STATUS_SUPORTE[status]}</Selo> : <span className="text-tinta2">Ainda não começou</span>);

const LETRA: Record<Faixa, string> = { A: 'bg-[#366a0e] text-white', B: 'bg-[#386799] text-white', C: 'bg-[#f4c92e] text-[#14222f]', D: 'bg-[#b9322a] text-white' };
/** Letra e cor juntas: a cor nunca é a única pista. */
export function LetraFaixa({ faixa, grande }: { faixa: Faixa | null; grande?: boolean }) {
  return <span title={faixa ? ROTULO_FAIXA[faixa] : 'Sem dados'} className={juntar('condensado inline-grid shrink-0 place-content-center rounded-[4px] font-bold', grande ? 'size-14 text-[2rem]' : 'size-8 text-lg', faixa ? LETRA[faixa] : 'border border-dashed border-controle text-tinta2')}><span aria-hidden="true">{faixa ?? '–'}</span><span className="sr-only">{faixa ? `Faixa ${faixa}, ${ROTULO_FAIXA[faixa]}` : 'Sem dados'}</span></span>;
}

type DatasLinha = Pick<EscopoLista, 'dataEnvioEscopo' | 'dataPlanejada' | 'inicio' | 'termino' | 'dataLiberacao' | 'envioCliente' | 'envioControladoria' | 'exigeCampo' | 'status'>;
/**
 * Linha do escopo: um duto com seis conexões, uma por passagem entre áreas. É o que as quatro planilhas mostravam separado.
 * Cheio = já passou por ali. A primeira vazia, em amarelo, é onde o trabalho está parado hoje.
 */
export function LinhaEscopo({ e, compacta }: { e: DatasLinha; compacta?: boolean }) {
  const hoje = hojeSP();
  const inicio = e.inicio && e.inicio <= hoje ? e.inicio : null;
  const etapas: { nome: string; data: Data | null; previsto?: Data | null }[] = [
    { nome: 'Aprovado', data: e.dataEnvioEscopo },
    { nome: 'Começou', data: inicio, previsto: e.dataPlanejada ?? e.inicio },
    { nome: 'Terminou', data: e.termino },
    { nome: 'Entregue ao Suporte', data: e.dataLiberacao },
    { nome: 'Enviado ao cliente', data: e.envioCliente },
    { nome: 'Na Controladoria', data: e.envioControladoria },
  ];
  const atual = e.status === 'cancelado' ? -1 : etapas.findIndex((x) => !x.data);
  const cor = (i: number) => (etapas[i]!.data ? (atual === -1 && e.status !== 'cancelado' ? 'bg-verde-cheio' : 'bg-marca-forte') : i === atual ? 'bg-amarelo-cheio' : 'bg-linha');
  if (compacta) {
    const feitas = etapas.filter((x) => x.data).length;
    return <span role="img" aria-label={`${feitas} de 6 etapas. ${atual >= 0 ? `Falta: ${etapas[atual]!.nome.toLowerCase()}` : ''}`} title={etapas.map((x) => `${x.nome}: ${x.data ? formatarData(x.data) : 'falta'}`).join('\n')} className="inline-flex h-4 items-center gap-[2px]">{etapas.map((x, i) => <span key={x.nome} className={juntar('h-2 w-4', cor(i), i === 0 && 'rounded-l-[3px]', i === 5 && 'rounded-r-[3px]')} />)}</span>;
  }
  return (
    <ol className="grid gap-0 sm:grid-cols-6" aria-label="Andamento do escopo">
      {etapas.map((x, i) => {
        const ant = etapas.slice(0, i).findLast((y) => y.data)?.data;
        const dias = x.data && ant ? diasEntre(ant, x.data) : null;
        return (
          <li key={x.nome} aria-current={i === atual ? 'step' : undefined} className="relative flex gap-3 pb-4 last:pb-0 sm:block sm:pb-0">
            <span aria-hidden="true" className={juntar('absolute max-sm:top-1 max-sm:bottom-0 max-sm:left-[5px] max-sm:w-2 sm:relative sm:block sm:h-3', cor(i), i === 0 && 'sm:rounded-l-[4px]', i === 5 && 'sm:rounded-r-[4px]')} />
            <span aria-hidden="true" className={juntar('relative mt-0.5 h-3 w-[18px] shrink-0 rounded-[2px] outline-2 outline-folha sm:absolute sm:-top-1 sm:right-0 sm:mt-0 sm:h-5 sm:w-2', cor(i))} />
            <div className="min-w-0 sm:mt-3 sm:pr-3">
              <p className={juntar('leading-tight', i === atual ? 'font-bold' : 'font-medium', !x.data && i !== atual && 'text-tinta2')}>{x.nome}</p>
              <p className="text-[0.875rem] text-tinta2">{x.data ? <>{formatarData(x.data)}{dias != null && dias > 0 && <span className="whitespace-nowrap">, {dias} {dias === 1 ? 'dia' : 'dias'} depois</span>}</> : x.previsto ? `Previsto para ${diaMes(x.previsto)}` : i === atual ? 'É o próximo passo' : i === 1 && !e.exigeCampo ? 'Sem visita em campo' : ''}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

const TIPOS_Q = [['relatorio', 'Relatórios'], ['certificado', 'Certificados'], ['laudo', 'Laudos'], ['art', 'ARTs']] as const;
export function CamposQuantidades({ rotulo, valor, aoMudar, nome, semArt }: { rotulo: string; nome?: string; valor: Partial<Quantidades>; aoMudar: (q: Quantidades) => void; semArt?: boolean }) {
  return (
    <fieldset className="min-w-0"><legend className="mb-1 font-medium">{rotulo}</legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {TIPOS_Q.filter(([k]) => !semArt || k !== 'art').map(([k, t]) => <Numero key={k} rotulo={t} nome={nome ? `${nome}.${k}` : undefined} valor={valor[k]} aoMudar={(v) => aoMudar({ relatorio: null, certificado: null, laudo: null, art: null, ...valor, [k]: v })} />)}
      </div>
    </fieldset>
  );
}
/** Previsto, executado e liberado lado a lado, por tipo. */
export function QuadroQuantidades({ previsto, executado, liberado }: { previsto: Quantidades; executado: Quantidades; liberado: Quantidades }) {
  const n = (v: number | null) => (v == null ? <span className="font-normal text-tinta2" title="Não informado">–</span> : v.toLocaleString('pt-BR'));
  return (
    <table className="w-full text-right"><caption className="sr-only">Documentos previstos, executados e liberados</caption>
      <thead><tr className="text-[0.8125rem] text-tinta2"><th className="pb-1.5 text-left font-medium"><span className="sr-only">Tipo</span></th>{['Previsto', 'Executado', 'Liberado'].map((t) => <th key={t} className="pb-1.5 font-medium">{t}</th>)}</tr></thead>
      <tbody>{TIPOS_Q.map(([k, t]) => <tr key={k} className="border-t border-linha"><th className="py-1.5 text-left font-normal">{t}</th>{[previsto, executado, liberado].map((q, i) => <td key={i} className="py-1.5 font-semibold">{n(q[k])}</td>)}</tr>)}</tbody>
    </table>
  );
}
/** "2 relatórios, 1 ART". Zeros só aparecem quando tudo é zero. */
export const textoQuantidades = (q: Quantidades) => {
  const informados = TIPOS_Q.filter(([k]) => q[k] != null);
  const l = informados.filter(([k]) => q[k]! > 0).map(([k, t]) => { const nome = k === 'art' ? t : t.toLowerCase(); return `${q[k]} ${q[k] === 1 ? nome.replace(/s$/, '') : nome}`; });
  return l.join(', ') || (informados.length ? 'nenhum documento' : '');
};

export const periodoAtendimento = (a: Pick<AtendimentoLista, 'dataInicio' | 'dataFim' | 'horaInicio' | 'horaFim'>) =>
  (a.dataInicio === a.dataFim ? relativo(a.dataInicio) : `${diaMes(a.dataInicio)} a ${diaMes(a.dataFim)}`) + (a.horaInicio ? `, ${a.horaInicio}${a.horaFim ? ` às ${a.horaFim}` : ''}` : '');
export function CartaoAtendimento({ a, para, extra }: { a: AtendimentoLista; para: string; extra?: string }) {
  return (
    <div className="relative rounded-[6px] border border-linha bg-folha p-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2"><Link to={para} className="text-[1.0625rem] font-semibold text-elo after:absolute after:inset-0 after:rounded-[6px]">{a.cliente.nome}</Link><span className="flex flex-wrap gap-1"><SeloAtendimento estado={a.estado} />{a.avisos.some((x) => x.codigo === 'conflito_agenda') && <Selo tom="vermelho" icone="alerta">Conflito</Selo>}</span></div>
      <p className="mt-1">{a.escopos.map((e) => e.servico).filter((s, i, l) => l.indexOf(s) === i).join(', ')}</p>
      <p className="text-tinta2">{periodoAtendimento(a)}. {a.responsavel.nome}{a.auxiliares.length > 0 && ` e mais ${a.auxiliares.length}`}{extra && `. ${extra}`}</p>
    </div>
  );
}
export function textoNr13(n: DadosNr13) {
  return [ROTULO_TIPO_NR13[n.tipo], n.categoria && `categoria ${n.categoria}`, n.pmta && `PMTA ${n.pmta}`, n.ano && `ano ${n.ano}`].filter(Boolean).join(', ');
}
