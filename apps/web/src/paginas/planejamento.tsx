import { type ContagemStatus, type EscopoLista, formatarData, type GrupoServico, ROTULO_GRUPO_SERVICO, ROTULO_MATERIAL, ROTULO_STATUS, ROTULO_TIPO_PROPOSTA, type Status, STATUS, type TipoProposta, zConsultaEscopos } from '@rrvm/shared';
import { Link } from 'react-router';
import { useState } from 'react';
import { useApi } from '../nucleo/consulta.ts';
import { useFiltros, useMidia } from '../nucleo/filtros.ts';
import { DICA_STATUS, TOM_STATUS } from '../nucleo/rotulos.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { diaMes, formatarNumero, juntar, opcoes, relativo } from '../nucleo/util.ts';
import { Alternar, Botao, BotaoLink, Cabecalho, CAIXA, Consulta, Pagina, Selo, Vazio } from '../ui/basicos.tsx';
import { Marcar, Selecao, Texto } from '../ui/campos.tsx';
import { LinhaEscopo, SeloStatus } from '../ui/dominio.tsx';
import { Icone } from '../ui/icones.tsx';
import { Filtros, Lista, ListaPaginada } from '../ui/lista.tsx';

const PADRAO = { visao: 'quadro', q: '', status: '', material: '', grupo: '', tipo: '', servicoId: '', profissionalId: '', atrasado: '', exigeCampo: 'sim', incluirFuturos: '', campoData: 'dataEnvioEscopo', de: '', ate: '', ordenar: 'dataEnvioEscopo', direcao: 'desc' };
type F = typeof PADRAO;
type ConsultaEscopos = NonNullable<Parameters<typeof zConsultaEscopos.parse>[0]>;
const filtro = (f: F) => Object.fromEntries((['q', 'material', 'grupo', 'tipo', 'servicoId', 'profissionalId', 'atrasado', 'exigeCampo', 'incluirFuturos', 'campoData', 'de', 'ate'] as const).filter((k) => f[k]).map((k) => [k, f[k]])) as Partial<Record<keyof F, string>> & { grupo?: GrupoServico; tipo?: TipoProposta; exigeCampo?: 'sim'; campoData?: 'inicio' } & Record<never, ConsultaEscopos>;

export function Planejamento() {
  const pode = usePode();
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros(PADRAO);
  const base = filtro(f);
  const contagem = useApi('escopos.contagem', { query: base }, { manter: true, intervalo: 120_000 });
  const servicos = useApi('servicos.listar', { query: {} });
  const equipe = useApi('profissionais.listar', { query: { ativo: true } }, { ativo: pode('agenda:ler') });
  const quadro = f.visao === 'quadro';
  return (
    <Pagina>
      <Cabecalho titulo="Planejamento" acoes={<><Alternar rotulo="Forma de ver" atual={quadro ? 'quadro' : 'lista'} aoMudar={(visao) => muda({ visao, ...(visao === 'quadro' ? { status: '' } : {}) })} opcoes={[['quadro', 'Quadro'], ['lista', 'Lista']]} />{pode('agenda:alterar') && <BotaoLink para="/atendimentos/novo" tom="principal" icone="agenda">Agendar visita</BotaoLink>}</>} />
      <Filtros recolhido q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Código, cliente ou nº da OS" ativos={ativos} limpar={limpar} total={contagem.data?.total} nomes={['escopo', 'escopos']} csv={{ rota: 'escopos.csv', query: { ...base, status: f.status } }}>
        {!quadro && <Selecao rotulo="Situação" vazio="Todas" valor={f.status.includes(',') ? 'varias' : f.status} opcoes={[...(f.status.includes(',') ? [['varias', f.status.split(',').map((s) => ROTULO_STATUS[s as Status]).join(' ou ')] as const] : []), ...STATUS.map((s) => [s, ROTULO_STATUS[s]] as const)]} aoMudar={(status) => status !== 'varias' && muda({ status })} />}
        <Selecao rotulo="Serviço" vazio="Todos" valor={f.servicoId} opcoes={(servicos.data ?? []).map((s) => [s.id, s.nome] as const)} aoMudar={(servicoId) => muda({ servicoId })} />
        <Selecao rotulo="Grupo" vazio="Todos" valor={f.grupo} opcoes={opcoes(ROTULO_GRUPO_SERVICO)} aoMudar={(grupo) => muda({ grupo })} />
        {pode('agenda:ler') && <Selecao rotulo="Técnico" vazio="Todos" valor={f.profissionalId} opcoes={(equipe.data ?? []).map((p) => [p.id, p.nome] as const)} aoMudar={(profissionalId) => muda({ profissionalId })} />}
        <Selecao rotulo="Material" vazio="Todos" valor={f.material} opcoes={opcoes(ROTULO_MATERIAL)} aoMudar={(material) => muda({ material })} />
        <Selecao rotulo="Tipo" vazio="Todos" valor={f.tipo} opcoes={opcoes(ROTULO_TIPO_PROPOSTA)} aoMudar={(tipo) => muda({ tipo })} />
        <Selecao rotulo="Execução" valor={f.exigeCampo} opcoes={[['sim', 'Com visita'], ['nao', 'Sem visita'], ['todos', 'Todas']]} aoMudar={(exigeCampo) => muda({ exigeCampo })} />
        <Selecao rotulo="Período de" valor={f.campoData} opcoes={[['dataEnvioEscopo', 'Aprovação'], ['inicio', 'Início'], ['termino', 'Término'], ['dataLiberacao', 'Entrega ao Suporte']]} aoMudar={(campoData) => muda({ campoData })} />
        <Texto rotulo="Desde" tipo="date" valor={f.de} aoMudar={(de) => muda({ de })} /><Texto rotulo="Até" tipo="date" valor={f.ate} aoMudar={(ate) => muda({ ate })} />
        <Marcar rotulo="Só atrasados" valor={f.atrasado === 'true'} aoMudar={(v) => muda({ atrasado: v ? 'true' : '' })} /><Marcar rotulo="Meses futuros" valor={f.incluirFuturos === 'true'} aoMudar={(v) => muda({ incluirFuturos: v ? 'true' : '' })} />
      </Filtros>
      {quadro ? <Consulta q={contagem} linhas={6}>{(c) => (c.total + c.porStatus.cancelado === 0 ? <Vazio titulo={ativos || f.q ? 'Nada com estes filtros' : 'Nenhum escopo ainda'} acao={(ativos > 0 || !!f.q) && <Botao onClick={limpar}>Limpar filtros</Botao>}>{!ativos && !f.q && 'Os escopos nascem quando uma proposta é aprovada.'}</Vazio> : <Quadro c={c} base={base} verTodos={(status) => muda({ visao: 'lista', status })} />)}</Consulta>
        : <ListaEscopos f={f} base={base} pagina={pagina} irPara={irPara} muda={muda} limpar={limpar} filtrando={!!f.q || ativos > 0} />}
    </Pagina>
  );
}

/** As 12 situações em quatro fases, na ordem do trabalho. Cabe na tela sem rolar para o lado. */
const FASES: { nome: string; status: Status[] }[] = [
  { nome: 'Destravar', status: ['reagendar', 'aguardando_suprimentos', 'aguardando_cliente', 'devolvido'] },
  { nome: 'Programar', status: ['agendar', 'agendado'] },
  { nome: 'Em campo', status: ['em_atendimento', 'executado'] },
  { nome: 'Entregar ao Suporte', status: ['executado_revisar_escopo', 'relatorio', 'finalizado'] },
];
function Quadro({ c, base, verTodos }: { c: ContagemStatus; base: ReturnType<typeof filtro>; verTodos: (s: Status) => void }) {
  return (
    <div className="grid gap-x-5 gap-y-8 md:grid-cols-2 xl:grid-cols-4">
      {FASES.map((fase) => { const total = fase.status.reduce((s, x) => s + c.porStatus[x], 0); return (
        <section key={fase.nome} aria-label={fase.nome} className="min-w-0"><h2 className="mb-3 flex items-baseline justify-between border-b-4 border-marca pb-1.5">{fase.nome}<span className="text-tinta2">{formatarNumero(total)}</span></h2>
          <div className="grid gap-2">{fase.status.map((s) => <Situacao key={s} status={s} n={c.porStatus[s]} base={base} verTodos={() => verTodos(s)} />)}</div></section>); })}
    </div>
  );
}
function Situacao({ status, n, base, verTodos }: { status: Status; n: number; base: ReturnType<typeof filtro>; verTodos: () => void }) {
  const largo = useMidia('(min-width: 48rem)');
  const [aberto, setAberto] = useState<boolean | null>(null);
  const mostra = n > 0 && (aberto ?? (largo && status !== 'finalizado'));
  const q = useApi('escopos.listar', { query: { ...base, status, porPagina: 5, ordenar: status === 'agendado' ? 'inicio' : 'dataEnvioEscopo', direcao: 'asc' } }, { ativo: mostra });
  return (
    <div className={juntar('min-w-0 border-l-4', CAIXA[TOM_STATUS[status]].split(' ')[0])}>
      <button type="button" aria-expanded={mostra} disabled={n === 0} onClick={() => setAberto(!mostra)} title={DICA_STATUS[status]} className="flex min-h-11 w-full items-center gap-2 px-3 text-left font-semibold disabled:font-normal disabled:text-tinta2 lg:min-h-9"><span className="flex-1">{ROTULO_STATUS[status]}</span><span>{formatarNumero(n)}</span>{n > 0 && <Icone nome={mostra ? 'cima' : 'baixo'} tam={16} />}</button>
      {mostra && <div className="grid gap-2 pb-3 pl-3"><Consulta q={q} linhas={Math.min(n, 3)}>{(d) => <>{d.itens.map((e) => <CartaoEscopo key={e.id} e={e} />)}{n > d.itens.length && <button type="button" onClick={verTodos} className="min-h-11 text-left font-semibold text-elo hover:underline lg:min-h-8">Ver os {formatarNumero(n)}</button>}</>}</Consulta></div>}
    </div>
  );
}
function CartaoEscopo({ e }: { e: EscopoLista }) {
  const inicio = e.dataPlanejada ?? e.inicio;
  return (
    <div className="relative min-w-0 rounded-[6px] border border-linha bg-folha p-3">
      <div className="flex items-start justify-between gap-2"><Link to={`/escopos/${e.id}`} className="condensado text-lg leading-tight font-bold text-elo after:absolute after:inset-0">{e.codigo}</Link>{e.atrasado && <Selo tom="vermelho">Atrasado</Selo>}</div>
      <p className="mt-0.5 leading-snug font-medium">{e.cliente.nome}</p>
      <p className="leading-snug text-tinta2">{e.servico.nome}{e.tecnicos.length > 0 && `, ${e.tecnicos.join(', ')}`}</p>
      <div className="mt-2 flex items-center justify-between gap-2"><LinhaEscopo e={e} compacta /><span className="text-[0.8125rem] text-tinta2">{inicio ? relativo(inicio) : e.dataEnvioEscopo ? `Aprovado ${diaMes(e.dataEnvioEscopo)}` : ''}</span></div>
    </div>
  );
}
function ListaEscopos({ f, base, pagina, irPara, muda, limpar, filtrando }: { f: F; base: ReturnType<typeof filtro>; pagina: number; irPara: (p: number) => void; muda: (p: Partial<F>) => void; limpar: () => void; filtrando: boolean }) {
  const q = useApi('escopos.listar', { query: { ...base, status: f.status || undefined, ordenar: f.ordenar as 'codigo', direcao: f.direcao as 'asc', pagina } }, { manter: true });
  return <ListaPaginada q={q} irPara={irPara} filtrando={filtrando} limpar={limpar} vazio={<Vazio titulo="Nenhum escopo ainda">Os escopos nascem quando uma proposta é aprovada.</Vazio>}>{(itens) => (
    <Lista rotulo="Escopos" itens={itens} chave={(e) => e.id} para={(e) => `/escopos/${e.id}`} ordem={{ ordenar: f.ordenar, direcao: f.direcao, muda }} colunas={[
      { titulo: 'Escopo', ordem: 'codigo', cartao: 'titulo', ver: (e) => e.codigo }, { titulo: 'Cliente', ordem: 'cliente', ver: (e) => <><span className="font-medium">{e.cliente.nome}</span><span className="block text-tinta2">{e.servico.nome}</span></> },
      { titulo: 'Andamento', cartao: 'linha', ver: (e) => <LinhaEscopo e={e} compacta /> },
      { titulo: 'Aprovação', ordem: 'dataEnvioEscopo', larga: true, ver: (e) => formatarData(e.dataEnvioEscopo) }, { titulo: 'Início', ordem: 'inicio', ver: (e) => formatarData(e.inicio ?? e.dataPlanejada) }, { titulo: 'Término', ordem: 'termino', larga: true, ver: (e) => formatarData(e.termino) },
      { titulo: 'Técnicos', ver: (e) => e.tecnicos.join(', ') }, { titulo: 'Previsto / feito', larga: true, ver: (e) => `${e.previsto ?? '–'} / ${e.executado ?? '–'}` }, { titulo: 'Situação', cartao: 'canto', ver: (e) => <SeloStatus status={e.status} atrasado={e.atrasado} /> },
    ]} />)}</ListaPaginada>;
}
