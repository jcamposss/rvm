import {
  type CodigoIndicador, CODIGOS_INDICADOR, definicaoIndicador, descreverLimite, type Faixa, type Faixas, formatarData, formatarDataHora, formatarReais, hojeSP, mesDe, type MetaVendas as Meta, periodoDoMes, ROTULO_EXCLUSAO, ROTULO_FAIXA, ROTULO_PERIODICIDADE, somarMeses, type Unidade, type ValorIndicador,
} from '@rrvm/shared';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { TOM_FAIXA } from '../nucleo/rotulos.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { formatarMes, formatarPeriodo, juntar, lerDecimal, plural } from '../nucleo/util.ts';
import { Botao, BotaoArquivo, BotaoIcone, Cabecalho, CAIXA, Consulta, Falha, Pagina, Recado, Secao, Selo, Vazio } from '../ui/basicos.tsx';
import { Dinheiro, Formulario, Marcar, Numero, Selecao, Texto } from '../ui/campos.tsx';
import { Dialogo } from '../ui/dialogos.tsx';
import { LetraFaixa } from '../ui/dominio.tsx';
import { GraficoHistorico } from '../ui/grafico.tsx';
import { Lista, ListaPaginada } from '../ui/lista.tsx';

const comUnidade = (v: number, u: Unidade) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${u === 'dias' ? (v === 1 ? ' dia' : ' dias') : u === 'percentual' ? '%' : ''}`;
const GRUPOS: { nome: string; tem: (c: CodigoIndicador) => boolean }[] = [
  { nome: 'Prazos', tem: (c) => c.startsWith('prazo_') }, { nome: 'Entregas e vendas', tem: (c) => ['certificados_emitidos', 'relatorios_emitidos', 'clientes_finalizados', 'laudos_finalizados', 'vendas_meta'].includes(c) },
  { nome: 'Pessoas, segurança e satisfação', tem: (c) => ['absenteismo', 'satisfacao_clientes', 'satisfacao_colaborador', 'treinamentos', 'acidentes'].includes(c) }, { nome: 'Processos e compras', tem: () => true },
];
function TrocarMes({ mes, muda }: { mes: string; muda: (m: string) => void }) {
  const atual = mesDe(hojeSP());
  return <div className="flex items-center gap-1"><BotaoIcone icone="voltar" rotulo="Mês anterior" onClick={() => muda(somarMeses(mes, -1))} /><p className="condensado min-w-40 text-center text-xl font-bold" aria-live="polite">{formatarMes(mes)}</p><BotaoIcone icone="avancar" rotulo="Próximo mês" disabled={mes >= atual} onClick={() => muda(somarMeses(mes, 1))} />{mes !== atual && <Botao onClick={() => muda(atual)}>Mês atual</Botao>}</div>;
}
export function Indicadores() {
  const pode = usePode();
  const { f, muda } = useFiltros({ mes: mesDe(hojeSP()), faixa: '' });
  const q = useApi('indicadores.painel', { query: { mes: f.mes } }, { manter: true });
  const [lancar, setLancar] = useState<ValorIndicador | null>(null);
  return (
    <Pagina>
      <Cabecalho titulo="Indicadores" sub="Clique em um indicador para ver de onde vem o número." acoes={<TrocarMes mes={f.mes} muda={(mes) => muda({ mes })} />} />
      <Consulta q={q} linhas={10}>{(d) => { const usados = new Set<string>(); return <>
        <div role="group" aria-label="Filtrar por faixa" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{(['A', 'B', 'C', 'D', 'sem_dados'] as const).map((x) => <button key={x} type="button" aria-pressed={f.faixa === x} onClick={() => muda({ faixa: f.faixa === x ? '' : x })} className={juntar('flex min-h-14 items-center gap-3 rounded-[6px] border bg-folha px-3 text-left', f.faixa === x ? 'border-2 border-marca' : 'border-linha hover:bg-realce')}><LetraFaixa faixa={x === 'sem_dados' ? null : x} /><span><b className="condensado text-xl leading-none">{d.porFaixa[x]}</b><span className="block text-[0.8125rem] leading-tight text-tinta2">{x === 'sem_dados' ? 'Sem dados' : ROTULO_FAIXA[x]}</span></span></button>)}</div>
        <div className="grid gap-x-8 gap-y-8 xl:grid-cols-2">{GRUPOS.map((g) => { const l = d.indicadores.filter((v) => !usados.has(v.codigo) && g.tem(v.codigo)); l.forEach((v) => usados.add(v.codigo)); const m = l.filter((v) => !f.faixa || (v.faixa ?? 'sem_dados') === f.faixa); return m.length ? (
          <section key={g.nome} aria-label={g.nome}><h2 className="mb-2.5">{g.nome}</h2><ul className="overflow-hidden rounded-[6px] border border-linha bg-folha">{m.map((v) => (
            <li key={v.codigo} className="relative flex items-center gap-3.5 border-b border-linha px-3.5 py-3 last:border-0 hover:bg-realce/60">
              <LetraFaixa faixa={v.faixa} />
              <div className="min-w-0 flex-1"><Link to={`/indicadores/${v.codigo}?mes=${f.mes}`} className="font-semibold text-elo after:absolute after:inset-0">{v.nome}</Link>
                <p className="text-[0.8125rem] text-tinta2">Meta {descreverLimite(v.faixas.a, v.faixas.sentido)}{v.periodicidade !== 'mensal' && `, ${formatarPeriodo(v.periodo)}`}{v.parcial && v.valor != null && ', parcial'}{v.aConfirmar && ', faixas a confirmar'}</p></div>
              {v.valor != null ? <p className="condensado text-right text-2xl leading-none font-bold whitespace-nowrap">{comUnidade(v.valor, v.unidade)}</p> : v.origem === 'manual' && pode('lancamentos:alterar') ? <Botao className="relative" onClick={() => setLancar(v)}>Lançar</Botao> : <p className="text-tinta2">Sem dados</p>}
            </li>))}</ul></section>) : null; })}</div></>; }}</Consulta>
      {lancar && <Lancar v={lancar} fechar={() => setLancar(null)} />}
    </Pagina>
  );
}
function Lancar({ v, fechar }: { v: ValorIndicador; fechar: () => void }) {
  const [valor, setValor] = useState<number | null>(v.valor == null ? null : Math.round(v.valor * 10));
  const [obs, setObs] = useState(v.lancamento?.observacao ?? '');
  const [motivo, setMotivo] = useState('');
  const a = useAcao('indicadores.lancar', { sucesso: `${v.nome}: valor lançado`, aoDescartar: fechar });
  return <Dialogo aberto titulo={v.nome} aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ params: { codigo: v.codigo, periodo: v.periodo }, corpo: { valor: valor == null ? (null as unknown as number) : Number((valor / 10).toFixed(1)), observacao: obs, motivo, versao: v.lancamento?.versao ?? null } }).then((r) => r && fechar())}>
    <p>Valor de <b>{formatarPeriodo(v.periodo).toLowerCase()}</b>{v.unidade === 'percentual' ? ', em porcentagem' : v.unidade === 'nota' ? ', nota de 0 a 10' : ''}.</p>
    <Numero className="max-w-48" rotulo="Valor" nome="valor" escala={10} sufixo={v.unidade === 'percentual' ? '%' : undefined} valor={valor} aoMudar={setValor} /><Texto rotulo="Observação" nome="observacao" linhas={2} max={500} valor={obs} aoMudar={setObs} />{v.lancamento && <Texto rotulo="Por que está corrigindo?" obrigatorio nome="motivo" linhas={2} max={500} valor={motivo} aoMudar={setMotivo} />}<Botao type="submit" tom="principal" carregando={a.enviando}>Lançar valor</Botao></Formulario></Dialogo>;
}
export function VerIndicador() {
  const { codigo = '' } = useParams();
  if (!(CODIGOS_INDICADOR as string[]).includes(codigo)) return <Vazio titulo="Este indicador não existe" />;
  return <Detalhe codigo={codigo as CodigoIndicador} />;
}
function Detalhe({ codigo }: { codigo: CodigoIndicador }) {
  const pode = usePode();
  const def = definicaoIndicador(codigo);
  const { f, pagina, muda, irPara } = useFiltros({ mes: mesDe(hojeSP()), incluidos: '' });
  const painel = useApi('indicadores.painel', { query: { mes: f.mes } }, { manter: true });
  const historico = useApi('indicadores.historico', { params: { codigo }, query: { ate: f.mes, quantidade: 12 } }, { manter: true });
  const vigencias = useApi('indicadores.faixas', { params: { codigo } });
  const periodo = periodoDoMes(f.mes, def.periodicidade);
  const auto = def.origem === 'automatico';
  const comp = useApi('indicadores.composicao', { params: { codigo }, query: { periodo, incluidos: f.incluidos || undefined, pagina } }, { ativo: auto, manter: true });
  const [janela, setJanela] = useState<'lancar' | 'faixa' | null>(null);
  const v = painel.data?.indicadores.find((x) => x.codigo === codigo);
  return (
    <Pagina>
      <Cabecalho titulo={def.nome} sub={`${ROTULO_PERIODICIDADE[def.periodicidade]}, ${auto ? 'calculado pelo sistema' : 'lançado pela Qualidade'}`} voltar={{ para: `/indicadores?mes=${f.mes}`, texto: 'Indicadores' }} acoes={<TrocarMes mes={f.mes} muda={(mes) => muda({ mes })} />} />
      {painel.isError ? <Falha erro={painel.error} tentar={() => void painel.refetch()} /> : v && <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <div className="grid content-start gap-6">
          <Secao titulo={formatarPeriodo(v.periodo)}><div className="flex items-center gap-4"><LetraFaixa grande faixa={v.faixa} /><div><p className="condensado text-[2.5rem] leading-none font-bold">{v.valor == null ? 'Sem dados' : comUnidade(v.valor, v.unidade)}</p><p className="mt-1 text-tinta2">{v.faixa ? ROTULO_FAIXA[v.faixa] : auto ? 'Nenhum registro neste período' : 'Ninguém lançou este período ainda'}{v.parcial && v.valor != null && '. Período em aberto, pode mudar'}</p></div></div>
            {v.complementar && <p className="mt-3">{v.complementar.nome}: <b>{v.complementar.valor == null ? 'sem dados' : comUnidade(v.complementar.valor, v.unidade)}</b></p>}
            {v.considerados != null && <p className="mt-3">{plural(v.considerados, 'registro entrou', 'registros entraram')} na conta.</p>}
            {v.excluidos.length > 0 && <div className="mt-1"><p>Ficaram de fora:</p><ul className="list-disc pl-5">{v.excluidos.map((x) => <li key={x.motivo}>{x.total}: {ROTULO_EXCLUSAO[x.motivo].toLowerCase()}</li>)}</ul></div>}
            {v.lancamento && <p className="mt-3 text-tinta2">Lançado por {v.lancamento.autor}, {formatarDataHora(v.lancamento.em)}{v.lancamento.observacao && `. ${v.lancamento.observacao}`}</p>}
            {!auto && pode('lancamentos:alterar') && <Botao className="mt-4" tom="principal" onClick={() => setJanela('lancar')}>{v.lancamento ? 'Corrigir valor' : 'Lançar valor'}</Botao>}</Secao>
          <Secao titulo="Faixas" acoes={pode('lancamentos:alterar') && <Botao onClick={() => setJanela('faixa')}>Alterar faixas</Botao>}><TabelaFaixas f={v.faixas} />{v.aConfirmar && <div className="mt-3"><Recado tom="amarelo">Faixas a confirmar com a Qualidade: o documento de metas tinha sinais trocados.</Recado></div>}
            {(vigencias.data?.length ?? 0) > 1 && <details className="mt-3"><summary className="flex min-h-11 items-center font-semibold text-elo">Faixas anteriores</summary><ul className="grid gap-3 pt-1">{vigencias.data!.slice(1).map((x) => <li key={x.vigenciaInicio}><p className="font-semibold">Desde {formatarMes(x.vigenciaInicio).toLowerCase()}</p><p className="text-tinta2">{(['a', 'b', 'c'] as const).map((k) => `${k.toUpperCase()} ${descreverLimite(x.faixas[k], x.faixas.sentido)}`).join(', ')}. {x.autor}{x.motivo && `: ${x.motivo}`}</p></li>)}</ul></details>}</Secao>
        </div>
        <Secao titulo="Histórico"><Consulta q={historico}>{(h) => <><GraficoHistorico pontos={h.pontos} faixas={v.faixas} texto={(x) => comUnidade(x, def.unidade)} />
          <details className="mt-2"><summary className="flex min-h-11 items-center font-semibold text-elo">Ver em tabela</summary><table className="w-full max-w-md"><thead><tr className="text-left text-tinta2"><th className="py-1 font-medium">Período</th><th className="py-1 text-right font-medium">Valor</th><th className="py-1 text-right font-medium">Faixa</th></tr></thead><tbody>{h.pontos.toReversed().map((p) => <tr key={p.periodo} className="border-t border-linha"><td className="py-1.5">{formatarPeriodo(p.periodo)}</td><td className="py-1.5 text-right">{p.valor == null ? 'Sem dados' : comUnidade(p.valor, def.unidade)}</td><td className="py-1.5 text-right font-semibold">{p.faixa ?? ''}</td></tr>)}</tbody></table></details>
          {h.correcoes.length > 0 && <div className="mt-4 border-t border-linha pt-3"><h3 className="mb-2">Correções</h3><ul className="grid gap-2">{h.correcoes.map((c, i) => <li key={i}><b>{formatarPeriodo(c.periodo)}</b>: {c.alteracoes.map((x) => `${x.rotulo} de ${x.antes ?? 'vazio'} para ${x.depois ?? 'vazio'}`).join(', ')}. <span className="text-tinta2">{c.autor}, {formatarDataHora(c.em)}{c.motivo && `. ${c.motivo}`}</span></li>)}</ul></div>}</>}</Consulta></Secao>
      </div>}
      {auto && <Secao titulo="De onde vem o número" semFolha acoes={<><div className="w-52"><Selecao rotulo="Mostrar" semRotulo vazio="Todos os registros" valor={f.incluidos} opcoes={[['true', 'Só os que entraram'], ['false', 'Só os que ficaram de fora']]} aoMudar={(incluidos) => muda({ incluidos })} /></div><BotaoArquivo rota="indicadores.composicaoCsv" params={{ codigo }} query={{ periodo, incluidos: f.incluidos }}>Planilha</BotaoArquivo></>}>
        <ListaPaginada q={comp} irPara={irPara} vazio={<Vazio titulo="Nenhum registro neste período" />}>{(itens) => <Lista rotulo="Registros do cálculo" itens={itens} chave={(x) => x.id} para={(x) => (x.tipo === 'documento' ? `/documentos/${x.id}` : x.tipo === 'proposta' ? (pode('precos:ler') ? `/propostas/${x.id}` : null) : `/escopos/${x.escopoId ?? x.id}`)} colunas={[
          { titulo: 'Código', cartao: 'titulo', ver: (x) => x.codigo }, { titulo: 'Cliente', ver: (x) => <>{x.cliente}{x.servico && <span className="block text-tinta2">{x.servico}</span>}</> }, { titulo: 'De', ver: (x) => formatarData(x.dataInicial) }, { titulo: 'Até', ver: (x) => formatarData(x.dataFinal) },
          { titulo: def.unidade === 'dias' ? 'Dias' : codigo === 'vendas_meta' ? 'Valor' : 'Quantidade', direita: true, ver: (x) => (x.dias ?? x.quantidade ?? (x.valorCentavos != null ? formatarReais(x.valorCentavos) : ''))?.toLocaleString('pt-BR') }, { titulo: 'Na conta', cartao: 'canto', ver: (x) => (x.incluido ? <Selo tom="verde">Entrou</Selo> : <Selo>{x.exclusao ? ROTULO_EXCLUSAO[x.exclusao] : 'Fora'}</Selo>) },
        ]} />}</ListaPaginada></Secao>}
      {janela === 'lancar' && v && <Lancar v={v} fechar={() => setJanela(null)} />}
      {janela === 'faixa' && v && <NovaFaixa codigo={codigo} atual={v.faixas} fechar={() => setJanela(null)} />}
    </Pagina>
  );
}
function TabelaFaixas({ f }: { f: Faixas }) {
  const ultimo = f.c ?? f.b ?? f.a;
  const d = `${f.sentido === 'menor' ? (ultimo.inclui ? '>' : '≥') : ultimo.inclui ? '<' : '≤'} ${ultimo.valor.toLocaleString('pt-BR')}`;
  return <ul className="grid gap-1.5">{([['A', f.a], ['B', f.b], ['C', f.c], ['D', null]] as const).filter(([k, l]) => k === 'D' || l).map(([k, l]) => <li key={k} className={juntar('flex items-center gap-3 border-l-4 px-3 py-1.5', CAIXA[TOM_FAIXA[k as Faixa]])}><b className="w-4">{k}</b><span className="flex-1">{ROTULO_FAIXA[k as Faixa]}</span><span className="font-semibold whitespace-nowrap">{k === 'D' ? d : descreverLimite(l, f.sentido)}</span></li>)}</ul>;
}
type Lim = { valor: string; inclui: boolean };
function NovaFaixa({ codigo, atual, fechar }: { codigo: CodigoIndicador; atual: Faixas; fechar: () => void }) {
  const abre = (l: Faixas['a'] | null): Lim => ({ valor: l ? l.valor.toLocaleString('pt-BR', { useGrouping: false }) : '', inclui: l?.inclui ?? true });
  const [sentido, setSentido] = useState(atual.sentido);
  const [l, setL] = useState({ a: abre(atual.a), b: abre(atual.b), c: abre(atual.c) });
  const [vig, setVig] = useState(mesDe(hojeSP()));
  const [conf, setConf] = useState(true);
  const [motivo, setMotivo] = useState('');
  const x = useAcao('indicadores.novaFaixa', { sucesso: 'Faixas salvas' });
  const fecha = (v: Lim) => { const n = lerDecimal(v.valor, 100); return n == null ? null : { valor: n / 100, inclui: v.inclui }; };
  return <Dialogo aberto largo titulo="Alterar faixas" aoFechar={fechar}><Formulario erros={x.erros} className="gap-4" aoEnviar={() => void x.enviar({ params: { codigo }, corpo: { vigenciaInicio: vig, faixas: { sentido, a: fecha(l.a) as Faixas['a'], b: fecha(l.b), c: fecha(l.c) }, aConfirmar: !conf, motivo } }).then((r) => r && fechar())}>
    <Selecao rotulo="O que é melhor?" valor={sentido} opcoes={[['menor', 'Quanto menor, melhor'], ['maior', 'Quanto maior, melhor']]} aoMudar={setSentido} />
    {(['a', 'b', 'c'] as const).map((k) => <div key={k} className="grid grid-cols-[2rem_1fr_8rem] items-end gap-3"><LetraFaixa faixa={k.toUpperCase() as Faixa} /><Selecao rotulo={`${ROTULO_FAIXA[k.toUpperCase() as Faixa]}: comparação`} semRotulo valor={l[k].inclui ? 'sim' : 'nao'} opcoes={sentido === 'menor' ? [['sim', 'Até, inclusive'], ['nao', 'Abaixo de']] : [['sim', 'A partir de'], ['nao', 'Acima de']]} aoMudar={(v) => setL({ ...l, [k]: { ...l[k], inclui: v === 'sim' } })} /><Texto rotulo={`${ROTULO_FAIXA[k.toUpperCase() as Faixa]}: limite`} semRotulo nome={k === 'a' ? 'faixas.a' : `faixas.${k}`} valor={l[k].valor} aoMudar={(valor) => setL({ ...l, [k]: { ...l[k], valor } })} /></div>)}
    <p className="text-tinta2">O que não couber em A, B ou C é D. Deixe B ou C em branco se não usar.</p>
    <div className="grid gap-3 sm:grid-cols-2"><Texto rotulo="Vale a partir de" tipo="month" nome="vigenciaInicio" valor={vig} aoMudar={setVig} ajuda="Os meses anteriores ficam com as faixas da época." /><Marcar rotulo="Faixas confirmadas pela Qualidade" valor={conf} aoMudar={setConf} /></div>
    <Texto rotulo="Motivo" obrigatorio nome="motivo" linhas={2} max={500} valor={motivo} aoMudar={setMotivo} /><Botao type="submit" tom="principal" carregando={x.enviando}>Salvar faixas</Botao></Formulario></Dialogo>;
}

export function MetaVendas() {
  const altera = usePode()('meta_vendas:alterar');
  const { f, muda } = useFiltros({ ano: hojeSP().slice(0, 4) });
  const q = useApi('metas.listar', { query: { ano: f.ano } }, { manter: true });
  const [editar, setEditar] = useState<Meta | null>(null);
  return (
    <Pagina estreita>
      <Cabecalho titulo="Meta de vendas" sub="Definida pela Diretoria. Conta o total das propostas aprovadas no mês." acoes={<div className="flex items-center gap-1"><BotaoIcone icone="voltar" rotulo="Ano anterior" onClick={() => muda({ ano: String(Number(f.ano) - 1) })} /><p className="condensado w-16 text-center text-xl font-bold">{f.ano}</p><BotaoIcone icone="avancar" rotulo="Próximo ano" onClick={() => muda({ ano: String(Number(f.ano) + 1) })} /></div>} />
      <Consulta q={q} linhas={12}>{(l) => <ul className="overflow-hidden rounded-[6px] border border-linha bg-folha">{l.map((m) => <li key={m.mes} className="flex min-h-14 items-center gap-4 border-b border-linha px-4 last:border-0"><span className="flex-1 font-medium">{formatarMes(m.mes)}{m.mes === mesDe(hojeSP()) && <> <Selo tom="azul">Mês atual</Selo></>}</span><span className={m.valorCentavos == null ? 'text-tinta2' : 'condensado text-xl font-bold'}>{m.valorCentavos == null ? 'Sem meta' : formatarReais(m.valorCentavos)}</span>{altera && <Botao aria-label={`${m.valorCentavos == null ? 'Definir' : 'Alterar'} meta de ${formatarMes(m.mes)}`} onClick={() => setEditar(m)}>{m.valorCentavos == null ? 'Definir' : 'Alterar'}</Botao>}</li>)}</ul>}</Consulta>
      {editar && <EditarMeta m={editar} fechar={() => setEditar(null)} />}
    </Pagina>
  );
}
function EditarMeta({ m, fechar }: { m: Meta; fechar: () => void }) {
  const [valor, setValor] = useState(m.valorCentavos);
  const [motivo, setMotivo] = useState('');
  const a = useAcao('metas.salvar', { sucesso: 'Meta salva', aoDescartar: fechar });
  return <Dialogo aberto titulo={`Meta de ${formatarMes(m.mes).toLowerCase()}`} aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ params: { mes: m.mes }, corpo: { valorCentavos: valor as number, motivo, versao: m.versao } }).then((r) => r && fechar())}><Dinheiro rotulo="Meta do mês" nome="valorCentavos" valor={valor} aoMudar={setValor} />{m.valorCentavos != null && <Texto rotulo="Por que está mudando?" obrigatorio nome="motivo" linhas={2} max={500} valor={motivo} aoMudar={setMotivo} />}<Botao type="submit" tom="principal" carregando={a.enviando}>Salvar meta</Botao></Formulario></Dialogo>;
}
