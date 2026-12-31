import { type Data, hojeSP, type PedidoConfirmacao } from '@rrvm/shared';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { iguais, juntar } from '../nucleo/util.ts';
import { diferencas } from '../nucleo/rotulos.ts';
import { Botao, BotaoIcone, Recado } from './basicos.tsx';
import { Icone } from './icones.tsx';

/** Janela nativa: prende o foco, fecha com Esc. No celular sobe da base, ao alcance do polegar. */
export function Dialogo({ aberto, titulo, aoFechar, children, largo, rodape, semFechar }: { aberto: boolean; titulo: string; aoFechar: () => void; children: ReactNode; largo?: boolean; rodape?: ReactNode; /** Só sai resolvendo o que ela pede. */ semFechar?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (aberto && d && !d.open) d.showModal();
    return () => d?.close();
  }, [aberto]);
  if (!aberto) return null;
  return (
    <dialog ref={ref} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); if (e.target === e.currentTarget) aoFechar(); }}
      className={juntar('m-0 mt-auto max-h-[92dvh] w-full max-w-none flex-col overflow-hidden rounded-t-[10px] border border-linha bg-folha p-0 text-tinta open:flex open:animate-[subir_0.18s_ease-out] sm:m-auto sm:rounded-[6px]', largo ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
      <div className="flex items-start justify-between gap-3 border-b border-linha py-2 pr-2 pl-5"><h2 id={id} className="py-2">{titulo}</h2>{!semFechar && <BotaoIcone icone="fechar" rotulo="Fechar" onClick={aoFechar} />}</div>
      <div className="grid gap-4 overflow-y-auto px-5 py-4">{children}</div>
      {rodape && <div className="flex flex-wrap-reverse justify-end gap-2 border-t border-linha px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:*:flex-1">{rodape}</div>}
    </dialog>
  );
}

export type Pergunta = {
  titulo: string; texto?: ReactNode; acao: string; perigo?: boolean;
  motivo?: 'obrigatorio' | 'opcional'; rotuloMotivo?: string;
  data?: { rotulo: string; min?: Data | null; max?: Data; padrao?: Data };
};
export type Resposta = { motivo: string | null; data: Data };
type Dialogos = {
  avisar: (texto: string, tom?: 'certo' | 'erro') => void;
  perguntar: (p: Pergunta) => Promise<Resposta | null>;
  confirmarPedido: (mensagem: string, c: PedidoConfirmacao[]) => Promise<{ motivo: string } | null>;
  resolverConflito: (minha: Record<string, unknown>, atual: Record<string, unknown>) => Promise<'minha' | 'atual' | null>;
};
const Ctx = createContext<Dialogos | null>(null);
export const useDialogos = () => useContext(Ctx)!;

type Aberto = { id: number; no: (fechar: (v: unknown) => void) => ReactNode; resolver: (v: unknown) => void };
export function ProvedorDialogos({ children }: { children: ReactNode }) {
  const [abertos, setAbertos] = useState<Aberto[]>([]);
  const [avisos, setAvisos] = useState<{ id: number; texto: string; tom: 'certo' | 'erro' }[]>([]);
  const cont = useRef(0);
  const abrir = useCallback(<T,>(no: Aberto['no']) => new Promise<T>((ok) => {
    const id = ++cont.current;
    setAbertos((l) => [...l, { id, no, resolver: (v) => { setAbertos((x) => x.filter((a) => a.id !== id)); ok(v as T); } }]);
  }), []);
  const tirar = (id: number) => setAvisos((l) => l.filter((a) => a.id !== id));
  const valor = useMemo<Dialogos>(() => ({
    avisar: (texto, tom = 'certo') => {
      const id = ++cont.current;
      setAvisos((l) => [...l.filter((a) => a.texto !== texto).slice(-2), { id, texto, tom }]);
      setTimeout(() => tirar(id), tom === 'erro' ? 9000 : 4500);
    },
    perguntar: (p) => abrir<Resposta | null>((fechar) => <DialogoPergunta p={p} fechar={fechar} />),
    confirmarPedido: (m, c) => abrir<{ motivo: string } | null>((fechar) => <DialogoConfirmacao mensagem={m} pedidos={c} fechar={fechar} />),
    resolverConflito: (minha, atual) => abrir<'minha' | 'atual' | null>((fechar) => <DialogoConflito minha={minha} atual={atual} fechar={fechar} />),
  }), [abrir]);
  return (
    <Ctx value={valor}>
      {children}
      {abertos.map((a) => <div key={a.id}>{a.no(a.resolver)}</div>)}
      <Avisos itens={avisos} tirar={tirar} />
    </Ctx>
  );
}
function Avisos({ itens, tirar }: { itens: { id: number; texto: string; tom: 'certo' | 'erro' }[]; tirar: (id: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  // "popover" põe o aviso por cima de qualquer diálogo aberto.
  useEffect(() => { const d = ref.current; if (!d?.showPopover) return; if (d.matches(':popover-open')) d.hidePopover(); if (itens.length) d.showPopover(); }, [itens]);
  return (
    <div ref={ref} popover="manual" role="status" aria-live="polite" className="inset-x-0 top-auto bottom-20 m-0 mx-auto w-[min(30rem,calc(100vw-1.5rem))] gap-2 border-0 bg-transparent p-0 open:grid lg:right-6 lg:bottom-6 lg:left-auto lg:mr-0">
      {itens.map((a) => (
        <div key={a.id} className={juntar('flex items-center gap-2.5 rounded-[4px] py-1 pr-1 pl-3.5 font-medium text-white', a.tom === 'erro' ? 'bg-[#8c1f18]' : 'bg-[#14222f] outline outline-[#4a5b6b]')}>
          <Icone nome={a.tom === 'erro' ? 'alerta' : 'certo'} className={a.tom === 'erro' ? '' : 'text-[#a3d777]'} /><span className="flex-1 py-1.5">{a.texto}</span>
          <button type="button" aria-label="Fechar aviso" className="grid size-11 place-content-center" onClick={() => tirar(a.id)}><Icone nome="fechar" tam={18} /></button>
        </div>
      ))}
    </div>
  );
}
function CampoMotivo({ rotulo, valor, mudar, erro, opcional }: { rotulo: string; valor: string; mudar: (v: string) => void; erro: boolean; opcional?: boolean }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">{rotulo}{opcional && <span className="font-normal text-tinta2"> (opcional)</span>}</label>
      <textarea id={id} rows={3} maxLength={500} value={valor} onChange={(e) => mudar(e.target.value)} className="controle" aria-invalid={erro} aria-describedby={erro ? `${id}e` : undefined} />
      {erro && <p id={`${id}e`} className="mt-1 text-vermelho">Escreva pelo menos 5 letras. O motivo fica no histórico.</p>}
    </div>
  );
}
function DialogoPergunta({ p, fechar }: { p: Pergunta; fechar: (v: Resposta | null) => void }) {
  const [motivo, setMotivo] = useState('');
  const [data, setData] = useState(p.data?.padrao ?? hojeSP());
  const [tentou, setTentou] = useState(false);
  const id = useId();
  const motivoRuim = p.motivo === 'obrigatorio' ? motivo.trim().length < 5 : false;
  const max = p.data?.max ?? hojeSP();
  const dataRuim = !!p.data && (!data || data > max || (!!p.data.min && data < p.data.min));
  const ok = () => { setTentou(true); if (!motivoRuim && !dataRuim) fechar({ motivo: motivo.trim() || null, data }); };
  return (
    <Dialogo aberto titulo={p.titulo} aoFechar={() => fechar(null)} rodape={<><Botao onClick={() => fechar(null)}>Voltar</Botao><Botao tom={p.perigo ? 'perigo' : 'principal'} onClick={ok}>{p.acao}</Botao></>}>
      {p.texto && <div className="text-pretty">{p.texto}</div>}
      {p.data && <div><label htmlFor={id} className="mb-1 block font-medium">{p.data.rotulo}</label><input id={id} type="date" value={data} min={p.data.min ?? undefined} max={max} onChange={(e) => setData(e.target.value)} className="controle max-w-52" aria-invalid={tentou && dataRuim} />{tentou && dataRuim && <p className="mt-1 text-vermelho">Escolha uma data permitida{p.data.min ? ', não antes do término do serviço' : ''} e que não seja futura.</p>}</div>}
      {p.motivo && <CampoMotivo rotulo={p.rotuloMotivo ?? 'Motivo'} valor={motivo} mudar={setMotivo} erro={tentou && motivoRuim} opcional={p.motivo === 'opcional'} />}
    </Dialogo>
  );
}
function DialogoConfirmacao({ mensagem, pedidos, fechar }: { mensagem: string; pedidos: PedidoConfirmacao[]; fechar: (v: { motivo: string } | null) => void }) {
  const [motivo, setMotivo] = useState('');
  const [tentou, setTentou] = useState(false);
  const exige = pedidos.some((p) => p.exigeMotivo);
  const ruim = exige && motivo.trim().length < 5;
  return (
    <Dialogo aberto titulo="Confira antes de continuar" aoFechar={() => fechar(null)} rodape={<><Botao onClick={() => fechar(null)}>Voltar e ajustar</Botao><Botao tom="principal" onClick={() => { setTentou(true); if (!ruim) fechar({ motivo: motivo.trim() }); }}>Continuar mesmo assim</Botao></>}>
      {pedidos.length > 1 && <p>{mensagem}</p>}
      {pedidos.map((p) => <Recado key={p.codigo} tom="amarelo" titulo={p.mensagem}>{p.itens.length > 0 && <ul className="mt-1 list-disc pl-5">{p.itens.map((i) => <li key={i.id}>{i.texto}</li>)}</ul>}</Recado>)}
      {exige && <CampoMotivo rotulo="Por que continuar?" valor={motivo} mudar={setMotivo} erro={tentou && ruim} />}
    </Dialogo>
  );
}
function DialogoConflito({ minha, atual, fechar }: { minha: Record<string, unknown>; atual: Record<string, unknown>; fechar: (v: 'minha' | 'atual' | null) => void }) {
  const d = diferencas(minha, atual, iguais);
  return (
    <Dialogo aberto largo titulo="Outra pessoa alterou este registro" aoFechar={() => fechar(null)}
      rodape={<><Botao onClick={() => fechar('atual')}>Ficar com a versão gravada</Botao><Botao tom="principal" onClick={() => fechar('minha')}>Gravar a minha versão</Botao></>}>
      <p>Enquanto você editava, o registro mudou no sistema. Nada seu foi gravado ainda.</p>
      {d.length > 0 && <TabelaDiferencas linhas={d} />}
      <p className="text-tinta2">Se gravar a sua versão, ela substitui a que está no sistema. A anterior continua no histórico.</p>
    </Dialogo>
  );
}
export function TabelaDiferencas({ linhas }: { linhas: { rotulo: string; minha: string; atual: string }[] }) {
  return (
    <div className="grid gap-2">
      {linhas.map((l) => (
        <div key={l.rotulo} className="grid gap-x-4 gap-y-1 border-t border-linha pt-2 sm:grid-cols-[9rem_1fr_1fr]">
          <p className="font-semibold">{l.rotulo}</p>
          <p className="min-w-0"><span className="block text-[0.8125rem] text-tinta2">Gravada no sistema</span>{l.atual || 'Vazio'}</p>
          <p className="min-w-0"><span className="block text-[0.8125rem] text-tinta2">A sua</span>{l.minha || 'Vazio'}</p>
        </div>
      ))}
    </div>
  );
}
