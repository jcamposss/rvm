import { formatarReais, type PainelInicial, ROTULO_OCORRENCIA, formatarDataHora } from '@rrvm/shared';
import { Link } from 'react-router';
import { useApi } from '../nucleo/consulta.ts';
import { useSessao } from '../nucleo/sessao.tsx';
import { formatarDiaLongo, formatarMes, formatarNumero, juntar } from '../nucleo/util.ts';
import { Consulta, Elo, Pagina, Secao, Vazio } from '../ui/basicos.tsx';
import { CartaoAtendimento, LetraFaixa } from '../ui/dominio.tsx';
import { useTitulo } from '../nucleo/filtros.ts';
import { Icone } from '../ui/icones.tsx';

type Tarefa = { n: number; texto: string; um?: string; dica: string; para: string; urgente?: boolean };
/** Do painel sai uma lista única de coisas a fazer, da mais urgente para a menos. Zero não aparece. */
function tarefas(p: PainelInicial): Tarefa[] {
  const s = p.planejamento?.contagem.porStatus;
  const t: (Tarefa | false | undefined)[] = [
    p.planejamento && { n: p.planejamento.contagem.atrasados, texto: 'escopos atrasados', um: 'escopo atrasado', dica: 'A data planejada passou e ninguém começou', para: '/planejamento?visao=lista&atrasado=true', urgente: true },
    s && { n: s.reagendar, texto: 'para reagendar', dica: 'Foi executado menos que o previsto', para: '/planejamento?visao=lista&status=reagendar', urgente: true },
    p.suporte && { n: p.suporte.pendentes, texto: 'documentos com pendência', um: 'documento com pendência', dica: 'Esperando correção', para: '/suporte?etapa=com_pendencia', urgente: true },
    p.comercial && { n: p.comercial.vencidas, texto: 'propostas vencidas sem resposta', um: 'proposta vencida sem resposta', dica: 'Enviadas e fora da validade', para: '/propostas?estado=enviada&vencida=true', urgente: true },
    s && { n: s.agendar, texto: 'para agendar', dica: 'Sem data nem equipe', para: '/planejamento?visao=lista&status=agendar' },
    s && { n: s.aguardando_suprimentos + s.aguardando_cliente, texto: 'esperando material ou cliente', dica: 'Parados por algo de fora', para: '/planejamento?visao=lista&status=aguardando_suprimentos,aguardando_cliente' },
    s && { n: s.relatorio + s.executado_revisar_escopo, texto: 'para entregar ao Suporte', dica: 'Serviço feito, falta a liberação técnica', para: '/planejamento?visao=lista&status=relatorio,executado_revisar_escopo' },
    p.planejamento && { n: p.planejamento.assinaturasPendentes, texto: 'OS sem assinatura do cliente', dica: 'Anexe a via assinada quando receber', para: '/os?assinaturaPendente=true' },
    p.suporte && { n: p.suporte.aguardandoRevisao, texto: 'documentos para revisar', um: 'documento para revisar', dica: 'Chegaram do Planejamento', para: '/documentos?estado=aguardando_revisao' },
    p.suporte && { n: p.suporte.emRevisao, texto: 'documentos em revisão', um: 'documento em revisão', dica: 'Já têm responsável', para: '/documentos?estado=em_revisao' },
    p.suporte && { n: p.suporte.aEnviarCliente, texto: 'para enviar ao cliente', dica: 'Documentos liberados', para: '/suporte?etapa=a_enviar_cliente' },
    p.suporte && { n: p.suporte.aEnviarControladoria, texto: 'para enviar à Controladoria', dica: 'Prontos para faturar', para: '/suporte?etapa=a_enviar_controladoria' },
    p.controladoria && { n: p.controladoria.aFaturar, texto: 'escopos a faturar', um: 'escopo a faturar', dica: p.controladoria.saldoCentavos != null ? `${formatarReais(p.controladoria.saldoCentavos)} de saldo` : 'Já enviados pelo Suporte', para: '/faturamento?situacao=a_faturar' },
    p.controladoria && { n: p.controladoria.parciais, texto: 'faturados em parte', um: 'faturado em parte', dica: 'Ainda têm saldo', para: '/faturamento?situacao=parcial' },
    p.controladoria && { n: p.controladoria.despesasPendentes, texto: 'despesas para aprovar', um: 'despesa para aprovar', dica: 'Lançadas pelos técnicos', para: '/despesas?situacao=pendente' },
    p.controladoria && { n: p.controladoria.notasSemValor, texto: 'notas importadas sem valor', um: 'nota importada sem valor', dica: 'Complete para calcular o saldo', para: '/notas?semValor=true' },
    p.comercial && { n: p.comercial.rascunhos, texto: 'propostas em rascunho', um: 'proposta em rascunho', dica: 'Ainda não enviadas', para: '/propostas?estado=rascunho' },
    p.comercial && { n: p.comercial.enviadas, texto: 'propostas esperando resposta', um: 'proposta esperando resposta', dica: 'Registre a aprovação ou a recusa', para: '/propostas?estado=enviada' },
  ];
  return t.filter((x): x is Tarefa => !!x && x.n > 0).sort((a, b) => Number(!!b.urgente) - Number(!!a.urgente));
}
export function Inicio() {
  const s = useSessao();
  const q = useApi('painel', undefined, { intervalo: 120_000 });
  useTitulo('Início');
  return (
    <Pagina>
      <div><h1>{q.data ? formatarDiaLongo(q.data.hoje) : 'Início'}</h1><p className="mt-1 text-tinta2">{s.nome.split(' ')[0]}, isto é o que depende de você agora.</p></div>
      <Consulta q={q}>{(p) => { const l = tarefas(p); return (
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="grid content-start gap-8">
            {l.length === 0 ? <Vazio titulo="Nada pendente para você">Quando algo depender de você, aparece aqui.</Vazio> : (
              <ul className="overflow-hidden rounded-[6px] border border-linha bg-folha">{l.map((t) => (
                <li key={t.para} className="border-b border-linha last:border-0"><Link to={t.para} className="group flex min-h-16 items-center gap-4 pr-4 hover:bg-realce">
                  <span className={juntar('condensado grid min-w-20 place-content-center self-stretch border-l-[6px] px-2 text-[2rem] leading-none font-bold', t.urgente ? 'border-vermelho-cheio text-vermelho' : 'border-marca text-tinta')}>{formatarNumero(t.n)}</span>
                  <span className="min-w-0 flex-1 py-2.5"><span className="block text-[1.0625rem] font-semibold">{t.n === 1 ? (t.um ?? t.texto) : t.texto}</span><span className="block text-tinta2">{t.dica}</span></span><Icone nome="avancar" className="text-tinta2" /></Link></li>))}</ul>)}
            {p.comercial?.valorAprovadoNoMesCentavos != null && <Vendas aprovado={p.comercial.valorAprovadoNoMesCentavos} meta={p.comercial.metaDoMesCentavos ?? null} quantas={p.comercial.aprovadasNoMes} />}
          </div>
          <div className="grid content-start gap-8">
            {p.campo && (p.campo.hoje.length > 0 || p.campo.proximos > 0) && <Secao titulo="Seus atendimentos hoje" semFolha acoes={<Elo para="/campo">Ver todos</Elo>}>{p.campo.hoje.length ? <div className="grid gap-2.5">{p.campo.hoje.map((a) => <CartaoAtendimento key={a.id} a={{ ...a, importado: false }} para={`/campo/${a.id}`} />)}</div> : <p className="text-tinta2">Nenhum hoje. {p.campo.proximos} nos próximos dias.</p>}</Secao>}
            {p.planejamento && <Secao titulo="Em campo hoje" semFolha acoes={<Elo para="/agenda">Abrir agenda</Elo>}>{p.planejamento.atendimentosHoje.length ? <div className="grid gap-2.5">{p.planejamento.atendimentosHoje.slice(0, 6).map((a) => <CartaoAtendimento key={a.id} a={a} para={`/atendimentos/${a.id}`} />)}</div> : <p className="text-tinta2">Nenhum atendimento marcado para hoje.</p>}</Secao>}
            {!!p.planejamento?.ocorrenciasRecentes.length && <Secao titulo="Avisos do campo"><ul className="grid gap-3">{p.planejamento.ocorrenciasRecentes.slice(0, 5).map((o) => <li key={o.id}><p><Elo para={`/atendimentos/${o.atendimentoId}`}>{ROTULO_OCORRENCIA[o.tipo]}, {o.os}</Elo> <span className="text-tinta2">{formatarDataHora(o.em)}, {o.autor}</span></p><p>{o.texto}</p></li>)}</ul></Secao>}
            {p.qualidade && <Secao titulo={`Indicadores de ${formatarMes(p.qualidade.mes).toLowerCase()}`} acoes={<Elo para="/indicadores">Ver os 21</Elo>}>
              <p className="flex flex-wrap items-center gap-x-5 gap-y-2">{(['A', 'B', 'C', 'D', 'sem_dados'] as const).map((f) => <span key={f} className="inline-flex items-center gap-2"><LetraFaixa faixa={f === 'sem_dados' ? null : f} /><span className="font-bold">{p.qualidade!.porFaixa[f]}</span></span>)}</p>
              {p.qualidade.criticos.length > 0 && <ul className="mt-4 grid gap-2 border-t border-linha pt-3">{p.qualidade.criticos.map((c) => <li key={c.codigo} className="flex items-center gap-3"><LetraFaixa faixa={c.faixa} /><Elo para={`/indicadores/${c.codigo}`}>{c.nome}</Elo></li>)}</ul>}</Secao>}
          </div>
        </div>); }}</Consulta>
    </Pagina>
  );
}
function Vendas({ aprovado, meta, quantas }: { aprovado: number; meta: number | null; quantas: number }) {
  const pct = meta ? Math.round((aprovado / meta) * 100) : null;
  return (
    <Secao titulo="Vendas do mês">
      <p><span className="condensado text-[2rem] leading-none font-bold">{formatarReais(aprovado)}</span> <span className="text-tinta2">em {quantas === 1 ? '1 proposta aprovada' : `${quantas} propostas aprovadas`}</span></p>
      {meta && pct != null ? <><div className="mt-3 h-3 overflow-hidden rounded-[3px] bg-azul-bg" role="img" aria-label={`${pct}% da meta`}><div className="h-full bg-marca" style={{ width: `${Math.min(100, pct)}%` }} /></div><p className="mt-1.5 text-tinta2">{pct}% da meta de {formatarReais(meta)}</p></> : <p className="mt-2 text-tinta2">A meta deste mês ainda não foi cadastrada. <Elo para="/meta-vendas">Ver metas</Elo></p>}
    </Secao>
  );
}
