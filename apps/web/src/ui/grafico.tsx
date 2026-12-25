import { descreverLimite, type Faixa, type Faixas, ROTULO_FAIXA } from '@rrvm/shared';
import { useEffect, useRef, useState } from 'react';
import { formatarPeriodo } from '../nucleo/util.ts';

export type Ponto = { periodo: string; valor: number | null; faixa: Faixa | null; parcial: boolean };
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const curto = (p: string) => (p.length === 4 ? p : p[5] === 'T' || p[5] === 'S' ? `${p[6]}º ${p[5] === 'T' ? 'tri' : 'sem'} ${p.slice(2, 4)}` : `${MESES[Number(p.slice(5)) - 1]} ${p.slice(2, 4)}`);
/** Teto arredondado: 1, 2, 2,5 ou 5 × potência de dez, dividido em quatro. */
export function escalaBonita(max: number): { topo: number; marcas: number[] } {
  if (max <= 0) return { topo: 4, marcas: [0, 1, 2, 3, 4] };
  const bruto = max / 4, pot = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].find((m) => m * pot >= bruto - 1e-9)! * pot;
  return { topo: passo * 4, marcas: [0, 1, 2, 3, 4].map((i) => i * passo) };
}
/** Uma coluna por período. A letra da faixa fica embaixo; a linha tracejada é o limite da faixa A de hoje. */
export function GraficoHistorico({ pontos, faixas, texto }: { pontos: Ponto[]; faixas: Faixas; texto: (v: number) => string }) {
  const caixa = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [i, setI] = useState<number | null>(null);
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(260, e!.contentRect.width))); if (caixa.current) o.observe(caixa.current); return () => o.disconnect(); }, []);
  const H = 260, esq = 44, base = H - 54, topoY = 26;
  const { topo, marcas } = escalaBonita(Math.max(faixas.a.valor, ...pontos.map((p) => p.valor ?? 0)));
  const y = (v: number) => base - (v / topo) * (base - topoY);
  const vaga = (w - esq - 14) / Math.max(1, pontos.length);
  const larg = Math.min(24, vaga * 0.6);
  const pula = Math.ceil(46 / vaga);
  const p = i == null ? null : pontos[i];
  const ultimo = pontos.findLastIndex((x) => x.valor != null);
  return (
    <div ref={caixa} className="relative" onPointerLeave={() => setI(null)}>
      <svg width={w} height={H} role="img" aria-label="Histórico por período. Os mesmos números estão na tabela abaixo." className="block max-w-full">
        {marcas.map((m) => <g key={m}><line x1={esq} x2={w} y1={y(m)} y2={y(m)} stroke="var(--linha)" /><text x={esq - 8} y={y(m) + 4} textAnchor="end" fontSize="12" fill="var(--tinta2)">{m.toLocaleString('pt-BR')}</text></g>)}
        {pontos.map((x, n) => { const cx = esq + vaga * (n + 0.5); return (
          <g key={x.periodo} tabIndex={0} role="graphics-symbol" aria-label={`${formatarPeriodo(x.periodo)}: ${x.valor == null ? 'sem dados' : `${texto(x.valor)}, faixa ${x.faixa}`}`} onPointerEnter={() => setI(n)} onFocus={() => setI(n)} onBlur={() => setI(null)}>
            <rect x={cx - vaga / 2} y={topoY} width={vaga} height={H - topoY} fill="transparent" />
            {x.valor == null ? <text x={cx} y={base - 6} textAnchor="middle" fontSize="12" fill="var(--tinta2)">–</text> : <path d={coluna(cx - larg / 2, y(x.valor), larg, base)} fill="var(--serie)" opacity={x.parcial ? 0.55 : 1} />}
            {n === ultimo && x.valor != null && <text x={cx} y={y(x.valor) - 7} textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--tinta)">{x.valor.toLocaleString('pt-BR')}</text>}
            {n % pula === (pontos.length - 1) % pula && <text x={cx} y={base + 18} textAnchor="middle" fontSize="12" fill="var(--tinta2)">{curto(x.periodo)}</text>}
            <text x={cx} y={base + 40} textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--tinta)">{x.faixa ?? ''}</text>
          </g>); })}
        <line x1={esq} x2={w} y1={y(faixas.a.valor)} y2={y(faixas.a.valor)} stroke="var(--tinta2)" strokeWidth="1.5" strokeDasharray="6 4" pointerEvents="none" />
        <text x={esq + 4} y={y(faixas.a.valor) - 6} fontSize="12" fontWeight="600" fill="var(--tinta)" stroke="var(--folha)" strokeWidth="4" paintOrder="stroke" pointerEvents="none">Faixa A: {descreverLimite(faixas.a, faixas.sentido)}</text>
      </svg>
      {p && i != null && <div role="status" className="pointer-events-none absolute top-0 z-10 rounded-[4px] border border-controle bg-folha px-3 py-2 text-[0.875rem]" style={{ left: Math.min(Math.max(0, esq + vaga * (i + 0.5) - 90), Math.max(0, w - 190)), width: 190 }}><p className="font-semibold">{formatarPeriodo(p.periodo)}</p><p>{p.valor == null ? 'Sem dados' : texto(p.valor)}</p>{p.faixa && <p className="text-tinta2">Faixa {p.faixa}, {ROTULO_FAIXA[p.faixa].toLowerCase()}</p>}{p.parcial && <p className="text-tinta2">Período em aberto</p>}</div>}
    </div>
  );
}
/** Canto arredondado só no topo; valor zero vira um traço na base. */
const coluna = (x: number, y: number, w: number, base: number) => { const h = Math.max(1, base - y), r = Math.min(4, h, w / 2); return `M${x},${base}V${base - h + r}Q${x},${base - h} ${x + r},${base - h}H${x + w - r}Q${x + w},${base - h} ${x + w},${base - h + r}V${base}Z`; };
