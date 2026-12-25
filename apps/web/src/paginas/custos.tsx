import { type CustoEscopo, type CustoLista, formatarBp, formatarData, formatarReais, hojeSP, type LancamentoCustoDetalhe, type ResumoCusto, ROTULO_TIPO_CUSTO, type TipoCusto } from '@rrvm/shared';
import { type ReactNode, useState } from 'react';
import { useParams } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { formatarKm, formatarQuantidade, juntar, novoId, opcoes } from '../nucleo/util.ts';
import { Botao, BotaoLink, Cabecalho, Consulta, Elo, ListaAvisos, Pagina, Recado, Secao, Selo, Vazio } from '../ui/basicos.tsx';
import { BarraSalvar, Dinheiro, Formulario, Linhas, Marcar, Numero, Reais, Selecao, Texto } from '../ui/campos.tsx';
import { Dialogo } from '../ui/dialogos.tsx';
import { Filtros, Lista, ListaPaginada } from '../ui/lista.tsx';

const Falta = () => <Selo tom="amarelo">Custo incompleto</Selo>;
/** Positivo = custou mais que o previsto. Diz isso em palavras, não só com sinal e cor. */
const Desvio = ({ r }: { r: ResumoCusto }) => (r.desvioCentavos == null ? <span className="text-tinta2">Não calculado</span> : r.desvioCentavos === 0 ? <>Igual ao previsto</> : <span className={juntar('font-semibold', r.desvioCentavos > 0 ? 'text-vermelho' : 'text-verde')}>{formatarReais(Math.abs(r.desvioCentavos))} {r.desvioCentavos > 0 ? 'a mais' : 'a menos'}{r.desvioBp != null && ` (${formatarBp(Math.abs(r.desvioBp))})`}</span>);
const colunas = [
  { titulo: 'Escopo', ordem: 'codigo', cartao: 'titulo' as const, ver: (x: CustoLista) => x.escopo.codigo }, { titulo: 'Cliente', ordem: 'cliente', ver: (x: CustoLista) => <><span className="font-medium">{x.cliente.nome}</span><span className="block text-tinta2">{x.servico.nome}</span></> },
  { titulo: 'Término', ordem: 'termino', larga: true, ver: (x: CustoLista) => formatarData(x.termino) }, { titulo: 'Receita', direita: true, larga: true, ver: (x: CustoLista) => <Reais c={x.receitaCentavos} /> }, { titulo: 'Previsto', direita: true, ver: (x: CustoLista) => <Reais c={x.previstoCentavos} /> },
  { titulo: 'Realizado', direita: true, ver: (x: CustoLista) => (x.incompleto ? <Falta /> : <Reais c={x.realizadoCentavos} />) }, { titulo: 'Diferença', ordem: 'desvio', direita: true, ver: (x: CustoLista) => <Desvio r={x} /> }, { titulo: 'Margem', direita: true, ver: (x: CustoLista) => (x.margemCentavos == null ? <span className="text-tinta2">Não calculada</span> : <>{formatarReais(x.margemCentavos)}{x.margemBp != null && <span className="block text-tinta2">{formatarBp(x.margemBp)}</span>}</>) },
];
export function Custos() {
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros({ q: '', incompleto: '', de: '', ate: '', ordenar: 'termino', direcao: 'desc' });
  const query = { q: f.q || undefined, incompleto: f.incompleto || undefined, de: f.de || undefined, ate: f.ate || undefined, ordenar: f.ordenar as 'codigo', direcao: f.direcao as 'asc' };
  const q = useApi('custos.listar', { query: { ...query, pagina } }, { manter: true });
  return (
    <Pagina>
      <Cabecalho titulo="Custos" sub="Planejado e realizado por escopo. A margem é antes de impostos e custos indiretos: não é lucro." acoes={<BotaoLink para="/custos/tarifas" icone="configurar">Custo por hora e km</BotaoLink>} />
      <Filtros q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Código, OS ou cliente" ativos={ativos} limpar={limpar} total={q.data?.total} nomes={['escopo', 'escopos']} csv={{ rota: 'custos.csv', query }}>
        <Texto rotulo="Terminado desde" tipo="date" valor={f.de} aoMudar={(de) => muda({ de })} /><Texto rotulo="Terminado até" tipo="date" valor={f.ate} aoMudar={(ate) => muda({ ate })} /><Marcar rotulo="Só incompletos" valor={f.incompleto === 'true'} aoMudar={(v) => muda({ incompleto: v ? 'true' : '' })} />
      </Filtros>
      <ListaPaginada q={q} irPara={irPara} filtrando={!!f.q || ativos > 0} limpar={limpar} vazio={<Vazio titulo="Nenhum custo ainda">Os custos aparecem conforme os técnicos lançam horas, km e despesas.</Vazio>}>{(itens) => <Lista rotulo="Custos por escopo" itens={itens} chave={(x) => x.escopo.id} para={(x) => `/custos/${x.escopo.id}`} ordem={{ ordenar: f.ordenar, direcao: f.direcao, muda }} colunas={colunas} />}</ListaPaginada>
    </Pagina>
  );
}
function Resumo({ r }: { r: ResumoCusto }) {
  const linha = (t: string, v: ReactNode, forte?: boolean) => <div className={juntar('flex flex-wrap items-baseline justify-between gap-x-6 border-t border-linha py-2 first:border-0', forte && 'font-bold')}><dt>{t}</dt><dd className="text-right">{v}</dd></div>;
  return <dl>{linha('Receita do escopo', <Reais c={r.receitaCentavos} />)}{linha('Custo previsto', <Reais c={r.previstoCentavos} />)}{linha('Custo realizado', r.incompleto ? <><Falta /> <span className="text-tinta2">{formatarReais(r.realizadoConhecidoCentavos)} já conhecidos</span></> : <Reais c={r.realizadoCentavos} />)}{linha('Diferença do previsto', <Desvio r={r} />)}{linha('Margem prevista', <Reais c={r.margemPrevistaCentavos} vazio="Não calculada" />)}{linha('Margem realizada', r.margemCentavos == null ? <span className="font-normal text-tinta2">Não calculada</span> : `${formatarReais(r.margemCentavos)}${r.margemBp != null ? ` (${formatarBp(r.margemBp)})` : ''}`, true)}</dl>;
}
const DIVISOR: Record<TipoCusto, number> = { hora: 60, km: 1000, material: 1000, despesa: 1 };
const quantia = (l: Pick<LancamentoCustoDetalhe, 'tipo' | 'quantidade'>) => (l.tipo === 'hora' ? `${(l.quantidade / 60).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} h` : l.tipo === 'km' ? formatarKm(l.quantidade) : l.tipo === 'material' ? formatarQuantidade(l.quantidade) : '');
export function CustoDoEscopo() {
  const { id = '' } = useParams();
  const altera = usePode()('custos:alterar');
  const q = useApi('custos.obterEscopo', { params: { id } });
  const [editar, setEditar] = useState(false);
  const [rateio, setRateio] = useState<CustoEscopo['rateios'][number] | null>(null);
  return <Consulta q={q}>{(c) => (
    <Pagina>
      <Cabecalho titulo={`Custos de ${c.escopo.codigo}`} sub={`${c.cliente.nome}, ${c.servico.nome}`} voltar={{ para: '/custos', texto: 'Custos' }} acoes={<><BotaoLink para={`/custos/os/${c.os.id}`}>Total da {c.os.numero}</BotaoLink>{altera && !editar && <Botao tom="principal" icone="editar" onClick={() => setEditar(true)}>Editar previsto e materiais</Botao>}</>} />
      <ListaAvisos avisos={c.avisos} />
      {editar ? <Editor c={c} fechar={() => setEditar(false)} /> : <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="grid content-start gap-6"><Secao titulo="Resumo"><Resumo r={c} /></Secao>
          {c.rateios.map((r) => <Secao key={r.atendimentoId} titulo="Divisão da visita" sub="Esta visita atendeu mais de um escopo." acoes={altera && <Botao onClick={() => setRateio(r)}>Ajustar</Botao>}><ul>{r.partes.map((p) => <li key={p.escopoId} className="flex justify-between border-t border-linha py-1.5 first:border-0"><span>{p.codigo}</span><b>{formatarBp(p.parteBp)}</b></li>)}</ul><p className="mt-2 text-tinta2">{r.manual ? 'Dividido à mão.' : 'Dividido por igual.'} <Elo para={`/atendimentos/${r.atendimentoId}`}>Ver a visita</Elo></p></Secao>)}</div>
        <div className="grid content-start gap-6">{(['previsto', 'realizado'] as const).map((fase) => { const l = c.lancamentos.filter((x) => x.fase === fase); return (
          <Secao key={fase} titulo={fase === 'previsto' ? 'Previsto' : 'Realizado'}>{l.length ? <ul>{l.map((x) => <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-linha py-2 first:border-0"><span><span className="font-medium">{x.descricao}</span> <span className="text-tinta2">{[ROTULO_TIPO_CUSTO[x.tipo], quantia(x), x.tarifaCentavos != null && x.tipo !== 'despesa' && `a ${formatarReais(x.tarifaCentavos)}`, x.parteBp < 10_000 && `${formatarBp(x.parteBp)} deste escopo`, x.data && formatarData(x.data)].filter(Boolean).join(', ')}</span>{x.pendente && <> <Selo tom="amarelo">Aguarda aprovação</Selo></>}</span><span className="font-semibold">{x.valorCentavos == null ? <Selo tom="amarelo">Falta o custo unitário</Selo> : formatarReais(x.valorCentavos)}</span></li>)}</ul> : <p className="text-tinta2">{fase === 'previsto' ? 'Nenhum custo previsto. Sem ele, não há comparação.' : 'Nada lançado em campo ainda.'}</p>}</Secao>); })}</div></div>}
      {rateio && <Rateio r={rateio} fechar={() => setRateio(null)} />}
    </Pagina>)}</Consulta>;
}
type L = { k: string; id: string | null; tipo: TipoCusto; descricao: string; quantidade: number | null; tarifaCentavos: number | null };
function Editor({ c, fechar }: { c: CustoEscopo; fechar: () => void }) {
  const de = (fase: 'previsto' | 'realizado') => c.lancamentos.filter((l) => l.fase === fase && (fase === 'previsto' || l.tipo === 'material')).map((l): L => ({ k: l.id, id: l.id, tipo: l.tipo, descricao: l.descricao, quantidade: l.quantidade, tarifaCentavos: l.tarifaCentavos }));
  const [prev, setPrev] = useState(() => de('previsto'));
  const [mat, setMat] = useState(() => de('realizado'));
  const a = useAcao('custos.salvarLancamentos', { sucesso: 'Custos salvos', aoDescartar: fechar });
  const limpa = ({ k: _, ...l }: L) => ({ ...l, quantidade: l.tipo === 'despesa' ? 1 : (l.quantidade ?? 0) });
  const linha = (raiz: string, comTipo: boolean) => (l: L, m: (p: Partial<L>) => void, i: number) => (
    <div className={juntar('grid grid-cols-2 gap-3', comTipo ? 'lg:grid-cols-[10rem_1fr_8rem_10rem]' : 'lg:grid-cols-[1fr_8rem_10rem]')}>
      {comTipo && <Selecao rotulo="Tipo" valor={l.tipo} opcoes={opcoes(ROTULO_TIPO_CUSTO)} aoMudar={(tipo) => m({ tipo, quantidade: tipo === 'despesa' ? 1 : null })} />}<Texto className={comTipo ? '' : 'max-lg:col-span-2'} rotulo="Descrição" nome={`${raiz}.${i}.descricao`} max={200} valor={l.descricao} aoMudar={(descricao) => m({ descricao })} />
      {l.tipo === 'despesa' ? <span className="max-lg:hidden" /> : <Numero rotulo={l.tipo === 'hora' ? 'Horas' : l.tipo === 'km' ? 'Km' : 'Quantidade'} escala={l.tipo === 'hora' ? 60 : DIVISOR[l.tipo]} nome={`${raiz}.${i}.quantidade`} valor={l.quantidade} aoMudar={(quantidade) => m({ quantidade })} />}<Dinheiro rotulo={l.tipo === 'despesa' ? 'Valor' : l.tipo === 'hora' ? 'Custo por hora' : l.tipo === 'km' ? 'Custo por km' : 'Custo unitário'} nome={`${raiz}.${i}.tarifaCentavos`} valor={l.tarifaCentavos} aoMudar={(tarifaCentavos) => m({ tarifaCentavos })} /></div>);
  return <Formulario erros={a.erros} aoEnviar={() => void a.enviar({ params: { id: c.escopo.id }, corpo: { versao: c.versao, previstos: prev.map(limpa), materiaisRealizados: mat.map((m) => ({ ...limpa(m), tipo: 'material' as const })) } }).then((r) => r && fechar())}>
    <Secao titulo="Custos previstos"><Linhas itens={prev} chave={(l) => l.k} aoMudar={setPrev} textoNovo="Incluir custo previsto" vazio="Nenhum custo previsto." novo={(): L => ({ k: novoId(), id: null, tipo: 'hora', descricao: '', quantidade: null, tarifaCentavos: null })}>{linha('previstos', true)}</Linhas></Secao>
    <Secao titulo="Materiais usados" sub="Horas, km e despesas vêm do que o técnico lançou."><Linhas itens={mat} chave={(l) => l.k} aoMudar={setMat} textoNovo="Incluir material" vazio="Nenhum material informado." novo={(): L => ({ k: novoId(), id: null, tipo: 'material', descricao: '', quantidade: 1000, tarifaCentavos: null })}>{linha('materiaisRealizados', false)}</Linhas></Secao>
    <BarraSalvar enviando={a.enviando} texto="Salvar custos" aoVoltar={fechar} /></Formulario>;
}
function Rateio({ r, fechar }: { r: CustoEscopo['rateios'][number]; fechar: () => void }) {
  const [p, setP] = useState(r.partes.map((x) => ({ ...x, v: x.parteBp as number | null })));
  const soma = p.reduce((s, x) => s + (x.v ?? 0), 0);
  const a = useAcao('custos.ratear', { sucesso: 'Divisão salva', aoDescartar: fechar });
  const enviar = (partes: { escopoId: string; parteBp: number }[]) => a.enviar({ params: { id: r.atendimentoId }, corpo: { versao: r.versao, partes } }).then((x) => x && fechar());
  return <Dialogo aberto titulo="Dividir o custo da visita" aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void enviar(p.map((x) => ({ escopoId: x.escopoId, parteBp: x.v ?? 0 })))}>{p.map((x) => <Numero key={x.escopoId} rotulo={x.codigo} escala={100} sufixo="%" valor={x.v} aoMudar={(v) => setP(p.map((y) => (y.escopoId === x.escopoId ? { ...y, v } : y)))} />)}<p role="status" className={soma === 10_000 ? '' : 'font-semibold text-vermelho'}>Soma: {formatarBp(soma)}{soma !== 10_000 && '. Precisa dar 100%.'}</p><div className="flex flex-wrap justify-end gap-2"><Botao onClick={() => void enviar([])}>Voltar à divisão igual</Botao><Botao type="submit" tom="principal" disabled={soma !== 10_000} carregando={a.enviando}>Salvar divisão</Botao></div></Formulario></Dialogo>;
}
export function CustoDaOs() {
  const { id = '' } = useParams();
  const q = useApi('custos.obterOs', { params: { id } });
  return <Consulta q={q}>{(c) => <Pagina><Cabecalho titulo={`Custos da ${c.os.numero}`} voltar={{ para: '/custos', texto: 'Custos' }} /><div className="max-w-2xl"><Secao titulo="Total da OS"><Resumo r={c} /></Secao></div><Secao titulo="Por escopo" semFolha><Lista rotulo="Custos por escopo" itens={c.escopos} chave={(x) => x.escopo.id} para={(x) => `/custos/${x.escopo.id}`} colunas={colunas} /></Secao></Pagina>}</Consulta>;
}
export function Tarifas() {
  const altera = usePode()('custos:alterar');
  const q = useApi('custos.listarTarifas');
  const [nova, setNova] = useState(false);
  return (
    <Pagina>
      <Cabecalho titulo="Custo por hora e km" sub="Vale o custo em vigor na data do lançamento. Mudar aqui não altera o que já foi calculado." voltar={{ para: '/custos', texto: 'Custos' }} acoes={altera && <Botao tom="principal" icone="mais" onClick={() => setNova(true)}>Novo custo</Botao>} />
      <Consulta q={q}>{(l) => l.length ? <Lista rotulo="Custos cadastrados" itens={l} chave={(t) => t.id} colunas={[{ titulo: 'Custo', cartao: 'titulo', ver: (t) => <span className="font-semibold">{t.tipo === 'km' ? 'Km rodado' : (t.profissional?.nome ?? 'Hora, para toda a equipe')}</span> }, { titulo: 'Valor', direita: true, cartao: 'canto', ver: (t) => `${formatarReais(t.valorCentavos)} por ${t.tipo === 'km' ? 'km' : 'hora'}` }, { titulo: 'Vale desde', ver: (t) => formatarData(t.vigenciaInicio) }, { titulo: 'Cadastrado por', ver: (t) => t.autor }]} /> : <Vazio titulo="Nenhum custo cadastrado">Sem custo por hora e por km, os escopos aparecem como "custo incompleto".</Vazio>}</Consulta>
      {nova && <NovaTarifa fechar={() => setNova(false)} />}
    </Pagina>
  );
}
function NovaTarifa({ fechar }: { fechar: () => void }) {
  const [f, setF] = useState<{ tipo: 'hora' | 'km'; profissionalId: string; valor: number | null; inicio: string }>({ tipo: 'hora', profissionalId: '', valor: null, inicio: hojeSP() });
  const equipe = useApi('profissionais.listar', { query: { ativo: true } });
  const a = useAcao('custos.criarTarifa', { sucesso: 'Custo cadastrado' });
  return <Dialogo aberto titulo="Novo custo" aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ corpo: { tipo: f.tipo, profissionalId: f.tipo === 'hora' ? f.profissionalId || null : null, valorCentavos: f.valor as number, vigenciaInicio: f.inicio } }).then((r) => r && fechar())}>
    <Selecao rotulo="Tipo" valor={f.tipo} opcoes={[['hora', 'Por hora de trabalho'], ['km', 'Por km rodado']]} aoMudar={(tipo) => setF({ ...f, tipo })} />{f.tipo === 'hora' && <Selecao rotulo="Para quem" vazio="Toda a equipe" valor={f.profissionalId} opcoes={(equipe.data ?? []).map((p) => [p.id, p.nome] as const)} aoMudar={(profissionalId) => setF({ ...f, profissionalId })} />}
    <Dinheiro rotulo="Valor" nome="valorCentavos" valor={f.valor} aoMudar={(valor) => setF({ ...f, valor })} /><Texto rotulo="Vale desde" tipo="date" nome="vigenciaInicio" valor={f.inicio} aoMudar={(inicio) => setF({ ...f, inicio })} /><Recado>Lançamentos sem custo, a partir desta data, recebem este valor.</Recado><Botao type="submit" tom="principal" carregando={a.enviando}>Cadastrar custo</Botao></Formulario></Dialogo>;
}
