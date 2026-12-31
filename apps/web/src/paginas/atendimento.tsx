import {
  acharConflitos, acoesPossiveis, type Apontamento, type Atendimento, type AtendimentoLista, detalheEquipamento, type EquipamentoCampo, formatarData, formatarDataHora, formatarReais, MAQUINA_ATENDIMENTO, type Ref, type Reserva, ROTULO_AVARIA, ROTULO_CATEGORIA_DESPESA, ROTULO_DISPENSA_ASSINATURA,
  ROTULO_OCORRENCIA, ROTULO_SITUACAO_DESPESA, ROTULO_TESTE, ROTULO_TIPO_SERVICO_OS, somarDias,
} from '@rrvm/shared';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { doCampoDataHora, formatarHora, formatarKm, formatarQuantidade, novoId, paraCampoDataHora, plural } from '../nucleo/util.ts';
import { Abas, Botao, BotaoArquivo, BotaoLink, Cabecalho, Consulta, Dados, Elo, ListaAvisos, Pagina, Recado, Secao, Selo, Vazio } from '../ui/basicos.tsx';
import { buscarOs } from '../ui/buscas.ts';
import { BarraSalvar, BuscaOpcao, CampoArquivo, Dinheiro, Formulario, GrupoMarcar, Linhas, Marcar, Numero, type OpcaoBusca, Selecao, Texto } from '../ui/campos.tsx';
import { Dialogo, useDialogos } from '../ui/dialogos.tsx';
import { FormularioEquipamento } from '../ui/equipamentos.tsx';
import { periodoAtendimento, SeloAtendimento, SeloStatus, textoQuantidades } from '../ui/dominio.tsx';

/* ---------- Agendar ---------- */
type F = { escopoIds: string[]; responsavelId: string; auxiliarIds: string[]; veiculoId: string; dataInicio: string; dataFim: string; horaInicio: string; horaFim: string; observacao: string };
const reserva = (a: AtendimentoLista): Reserva => ({ id: a.id, estado: a.estado, dataInicio: a.dataInicio, dataFim: a.dataFim, horaInicio: a.horaInicio, horaFim: a.horaFim, profissionalIds: [a.responsavel.id, ...a.auxiliares.map((x) => x.id)], veiculoId: a.veiculo?.id ?? null });
/** O mesmo cálculo da API, ao vivo: o conflito aparece antes de salvar. */
function useConflitos(f: F, id: string) {
  const ok = !!f.dataInicio && !!f.dataFim && f.dataFim >= f.dataInicio && f.dataFim <= somarDias(f.dataInicio, 60);
  const q = useApi('agenda', { query: { de: f.dataInicio, ate: f.dataFim } }, { ativo: ok });
  if (!ok || !q.data) return [];
  const itens = q.data.itens;
  return acharConflitos({ id, estado: 'agendado', dataInicio: f.dataInicio, dataFim: f.dataFim, horaInicio: f.horaInicio || null, horaFim: f.horaFim || null, profissionalIds: [f.responsavelId, ...f.auxiliarIds].filter(Boolean), veiculoId: f.veiculoId || null }, itens.map(reserva)).map((c) => {
    const a = itens.find((x) => x.id === c.atendimentoId)!;
    const quem = [a.responsavel, ...a.auxiliares].filter((p) => c.profissionalIds.includes(p.id)).map((p) => p.nome);
    return { id: a.id, texto: `${[...quem, c.veiculoId && a.veiculo?.nome].filter(Boolean).join(' e ')} já em ${a.cliente.nome}, ${periodoAtendimento(a)}` };
  });
}
function Editor({ os, inicial, osId, prefil, aoDescartar }: { os: { id: string; nome: string }; osId: string; inicial?: Atendimento; prefil: Partial<F>; aoDescartar?: () => void }) {
  const ir = useNavigate();
  const [f, setF] = useState<F>(() => inicial ? { escopoIds: inicial.escopos.map((e) => e.id), responsavelId: inicial.responsavel.id, auxiliarIds: inicial.auxiliares.map((a) => a.id), veiculoId: inicial.veiculo?.id ?? '', dataInicio: inicial.dataInicio, dataFim: inicial.dataFim, horaInicio: inicial.horaInicio ?? '', horaFim: inicial.horaFim ?? '', observacao: inicial.observacao ?? '' }
    : { escopoIds: [], responsavelId: '', auxiliarIds: [], veiculoId: '', dataInicio: '', dataFim: '', horaInicio: '08:00', horaFim: '17:00', observacao: '', ...prefil });
  const [encaminhar, setEncaminhar] = useState(true);
  const muda = (p: Partial<F>) => setF((x) => ({ ...x, ...p }));
  const o = useApi('os.obter', { params: { id: osId } });
  const equipe = useApi('profissionais.listar', { query: { ativo: true } });
  const veiculos = useApi('veiculos.listar', { query: { ativo: true } });
  const conflitos = useConflitos(f, inicial?.id ?? '');
  const criar = useAcao('atendimentos.criar', { sucesso: encaminhar ? 'Visita agendada e encaminhada ao técnico' : 'Visita agendada' });
  const salvar = useAcao('atendimentos.atualizar', { sucesso: 'Visita salva', aoDescartar });
  const fixo = !!inicial && !['agendado', 'encaminhado'].includes(inicial.estado);
  const enviar = async () => {
    const corpo = { ...f, veiculoId: f.veiculoId || null, horaInicio: f.horaInicio || null, horaFim: f.horaFim || null };
    const r = inicial ? await salvar.enviar({ params: { id: inicial.id }, corpo: { ...corpo, versao: inicial.versao } }) : await criar.enviar({ corpo: { ...corpo, osId, encaminhar } });
    if (r) void ir(`/atendimentos/${r.id}`, { replace: true });
  };
  const pessoas = (equipe.data ?? []).map((p) => [p.id, p.funcao ? `${p.nome} (${p.funcao})` : p.nome] as const);
  return (
    <Formulario erros={inicial ? salvar.erros : criar.erros} aoEnviar={() => void enviar()}>
      <Secao titulo="O que será feito" sub={os.nome}><Consulta q={o} linhas={2}>{(d) => { const livres = d.escopos.filter((e) => f.escopoIds.includes(e.id) || (e.status !== 'cancelado' && !e.dataLiberacao && e.exigeCampo)); return livres.length ? (
        <fieldset disabled={fixo}><legend className="sr-only">Escopos da visita</legend><ul>{livres.map((e) => <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-4 border-t border-linha py-1 first:border-0"><Marcar rotulo={<><b>{e.codigo}</b> {e.servico.nome}{e.diasPlanejados != null && <span className="text-tinta2">, {plural(e.diasPlanejados, 'dia', 'dias')}</span>}</>} valor={f.escopoIds.includes(e.id)} aoMudar={(v) => muda({ escopoIds: v ? [...f.escopoIds, e.id] : f.escopoIds.filter((x) => x !== e.id) })} /><SeloStatus status={e.status} atrasado={e.atrasado} /></li>)}</ul></fieldset>) : <Vazio titulo="Nenhum escopo para agendar nesta OS">Os escopos já foram entregues ao Suporte ou não têm visita.</Vazio>; }}</Consulta></Secao>
      <div className="grid gap-6 xl:grid-cols-2">
        <Secao titulo="Quando"><div className="grid grid-cols-2 gap-4">
          <Texto rotulo="Primeiro dia" obrigatorio tipo="date" nome="dataInicio" desligado={fixo} valor={f.dataInicio} aoMudar={(d) => muda({ dataInicio: d, dataFim: !f.dataFim || f.dataFim < d ? d : f.dataFim })} /><Texto rotulo="Último dia" obrigatorio tipo="date" nome="dataFim" desligado={fixo} min={f.dataInicio} valor={f.dataFim} aoMudar={(dataFim) => muda({ dataFim })} />
          <Texto rotulo="Das" tipo="time" nome="horaInicio" desligado={fixo} valor={f.horaInicio} aoMudar={(horaInicio) => muda({ horaInicio })} /><Texto rotulo="Até" tipo="time" nome="horaFim" desligado={fixo} valor={f.horaFim} aoMudar={(horaFim) => muda({ horaFim })} /></div></Secao>
        <Secao titulo="Quem vai"><div className="grid gap-4 sm:grid-cols-2"><Selecao rotulo="Responsável" obrigatorio nome="responsavelId" valor={f.responsavelId} opcoes={pessoas} aoMudar={(responsavelId) => muda({ responsavelId, auxiliarIds: f.auxiliarIds.filter((x) => x !== responsavelId) })} /><Selecao rotulo="Veículo" nome="veiculoId" vazio="Sem veículo" valor={f.veiculoId} opcoes={(veiculos.data ?? []).map((v) => [v.id, [v.descricao, v.placa].filter(Boolean).join(', ')] as const)} aoMudar={(veiculoId) => muda({ veiculoId })} />
          <div className="sm:col-span-2"><GrupoMarcar rotulo="Auxiliares" nome="auxiliarIds" opcoes={(equipe.data ?? []).filter((p) => p.id !== f.responsavelId).map((p) => [p.id, p.nome] as const)} valor={f.auxiliarIds} aoMudar={(auxiliarIds) => muda({ auxiliarIds })} /></div></div></Secao>
      </div>
      {conflitos.length > 0 && <div role="alert"><Recado tom="amarelo" titulo={conflitos.length === 1 ? 'Há um conflito de agenda' : `Há ${conflitos.length} conflitos de agenda`}><ul className="list-disc pl-5">{conflitos.map((c) => <li key={c.id}>{c.texto}</li>)}</ul><p className="mt-1">Você pode salvar assim mesmo, explicando o motivo.</p></Recado></div>}
      <Secao titulo="Recado para o técnico"><Texto rotulo="Observação" semRotulo nome="observacao" linhas={3} max={2000} valor={f.observacao} aoMudar={(observacao) => muda({ observacao })} exemplo="Portaria, integração de segurança, com quem falar" />{!inicial && <Marcar rotulo="Encaminhar ao técnico agora" ajuda="Sem encaminhar, a visita fica só na agenda do escritório." valor={encaminhar} aoMudar={setEncaminhar} />}</Secao>
      <BarraSalvar enviando={criar.enviando || salvar.enviando} texto={inicial ? 'Salvar visita' : 'Agendar visita'} aoVoltar={() => void ir(-1)} />
    </Formulario>
  );
}
export function NovoAtendimento() {
  const [b] = useSearchParams();
  const doLink = b.get('os');
  const [os, setOs] = useState<OpcaoBusca | null>(doLink ? { id: doLink, nome: '' } : null);
  const o = useApi('os.obter', { params: { id: os?.id ?? '' } }, { ativo: !!os });
  const dia = b.get('dia') ?? '';
  return (
    <Pagina>
      <Cabecalho titulo="Agendar visita" voltar={doLink ? { para: `/os/${doLink}`, texto: o.data?.numero ?? 'Voltar à OS' } : { para: '/agenda', texto: 'Agenda' }} />
      {!doLink && <Secao><BuscaOpcao rotulo="Ordem de serviço" valor={os} buscar={buscarOs} aoMudar={setOs} exemplo="Número da OS, código ou cliente" /></Secao>}
      {os && <Consulta q={o}>{(d) => <Editor key={d.id} osId={d.id} os={{ id: d.id, nome: `${d.numero}, ${d.cliente.nome}` }} prefil={{ escopoIds: b.get('escopo') ? [b.get('escopo')!] : [], responsavelId: b.get('responsavel') ?? '', dataInicio: dia, dataFim: dia }} />}</Consulta>}
    </Pagina>
  );
}
export function EditarAtendimento() {
  const { id = '' } = useParams();
  const q = useApi('atendimentos.obter', { params: { id } });
  const [vez, setVez] = useState(0);
  return <Consulta q={q}>{(a) => <Pagina><Cabecalho titulo="Editar visita" selo={<SeloAtendimento estado={a.estado} />} voltar={{ para: `/atendimentos/${id}`, texto: 'Voltar à visita' }} /><Editor key={vez} inicial={a} osId={a.os.id} os={{ id: a.os.id, nome: `${a.os.numero}, ${a.cliente.nome}` }} prefil={{}} aoDescartar={() => setVez(vez + 1)} /></Pagina>}</Consulta>;
}

/* ---------- Ver ---------- */
type Aba = 'visita' | 'registro' | 'fotos' | 'horas';
export function VerAtendimento() {
  const { id = '' } = useParams();
  const q = useApi('atendimentos.obter', { params: { id } });
  return <Consulta q={q}>{(a) => <Tela a={a} />}</Consulta>;
}
function Tela({ a }: { a: Atendimento }) {
  const pode = usePode();
  const { perguntar } = useDialogos();
  const { f, muda } = useFiltros({ aba: 'visita' });
  const [anexar, setAnexar] = useState(false);
  const p = { params: { id: a.id } };
  const encaminhar = useAcao('atendimentos.encaminhar', { sucesso: 'Encaminhado ao técnico' });
  const recolher = useAcao('atendimentos.recolher', { sucesso: 'Visita recolhida' });
  const cancelar = useAcao('atendimentos.cancelar', { sucesso: 'Visita cancelada' });
  const reabrir = useAcao('atendimentos.reabrir', { sucesso: 'Atendimento reaberto' });
  const x = acoesPossiveis(MAQUINA_ATENDIMENTO, a.estado);
  const altera = pode('agenda:alterar');
  return (
    <Pagina>
      <Cabecalho titulo={a.cliente.nome} voltar={{ para: `/os/${a.os.id}?aba=atendimentos`, texto: a.os.numero }} selo={<><SeloAtendimento estado={a.estado} />{a.importado && <Selo>Importado da planilha</Selo>}{a.assinaturaPendente && <Selo tom="amarelo">Falta assinatura do cliente</Selo>}</>} sub={`${periodoAtendimento(a)}. ${a.escopos.map((e) => `${e.codigo} ${e.servico}`).join(', ')}`} acoes={<>
        <BotaoArquivo rota="atendimentos.pdf" params={{ id: a.id }} icone="documento">PDF da visita</BotaoArquivo>
        {altera && !['concluido', 'cancelado', 'nao_realizado'].includes(a.estado) && <BotaoLink para={`/atendimentos/${a.id}/editar`} icone="editar">Editar</BotaoLink>}
        {altera && a.assinaturaPendente && <Botao icone="anexo" onClick={() => setAnexar(true)}>Anexar via assinada</Botao>}
        {altera && x.includes('recolher') && <Botao carregando={recolher.enviando} onClick={() => void perguntar({ titulo: 'Recolher a visita?', texto: 'Ela sai do celular do técnico e volta para a agenda do escritório.', acao: 'Recolher' }).then((r) => r && recolher.enviar({ ...p, corpo: { versao: a.versao } }))}>Recolher</Botao>}
        {altera && x.includes('encaminhar') && <Botao tom="principal" carregando={encaminhar.enviando} onClick={() => void encaminhar.enviar({ ...p, corpo: { versao: a.versao } })}>Encaminhar ao técnico</Botao>}
        {altera && x.includes('reabrir') && <Botao carregando={reabrir.enviando} onClick={() => void perguntar({ titulo: 'Reabrir o atendimento?', texto: 'O registro assinado fica guardado. O técnico poderá corrigir, e as assinaturas serão colhidas de novo.', acao: 'Reabrir', motivo: 'obrigatorio' }).then((r) => r && reabrir.enviar({ ...p, corpo: { versao: a.versao, motivo: r.motivo! } }))}>Reabrir</Botao>}
      </>} />
      <ListaAvisos avisos={a.avisos.filter((y) => y.codigo !== 'conflito_agenda')} />
      {a.conflitos.length > 0 && <Recado tom="amarelo" titulo="Conflito de agenda"><ul className="list-disc pl-5">{a.conflitos.map((c) => <li key={c.atendimentoId}><Elo para={`/atendimentos/${c.atendimentoId}`}>{c.texto}</Elo></li>)}</ul></Recado>}
      {a.motivo && <Recado tom="vermelho" titulo={a.estado === 'nao_realizado' ? 'Não foi realizado' : 'Motivo'}>{a.motivo}</Recado>}
      <Abas rotulo="Partes da visita" atual={f.aba as Aba} aoMudar={(aba) => muda({ aba })} abas={[{ id: 'visita', texto: 'Visita' }, { id: 'registro', texto: 'Registro do técnico' }, { id: 'fotos', texto: 'Fotos', conta: a.fotos.length }, ...(a.apontamentos ? [{ id: 'horas' as const, texto: 'Horas e despesas' }] : [])]} />
      {f.aba === 'visita' && <Visita a={a} />}
      {f.aba === 'registro' && <Registro a={a} />}
      {f.aba === 'fotos' && (a.fotos.length ? <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">{a.fotos.map((y) => <li key={y.id}><a href={y.url} target="_blank" rel="noopener"><img src={y.url} loading="lazy" alt={y.legenda ?? `Foto de ${formatarDataHora(y.tiradaEm ?? y.criadoEm)}`} className="aspect-4/3 w-full rounded-[6px] border border-linha bg-realce object-cover" /></a><p className="mt-1 text-[0.8125rem] text-tinta2">{formatarDataHora(y.tiradaEm ?? y.criadoEm)}, {y.enviadoPor}</p></li>)}</ul> : <Vazio titulo="Nenhuma foto" />)}
      {f.aba === 'horas' && a.apontamentos && <Apontamentos a={a} lista={a.apontamentos} />}
      {altera && x.includes('cancelar') && <div className="border-t border-linha pt-4"><Botao carregando={cancelar.enviando} onClick={() => void perguntar({ titulo: 'Cancelar a visita?', texto: a.estado === 'encaminhado' ? 'O técnico será avisado.' : undefined, acao: 'Cancelar visita', perigo: true, motivo: 'obrigatorio' }).then((r) => r && cancelar.enviar({ ...p, corpo: { versao: a.versao, motivo: r.motivo! } }))}>Cancelar visita</Botao></div>}
      {anexar && <AnexarVia id={a.id} fechar={() => setAnexar(false)} />}
    </Pagina>
  );
}
function Visita({ a }: { a: Atendimento }) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Secao titulo="Equipe e horário"><Dados colunas={2} itens={[['Responsável', a.responsavel.nome], ['Auxiliares', a.auxiliares.map((y) => y.nome).join(', ') || 'Nenhum'], ['Veículo', a.veiculo?.nome], ['Planejado', periodoAtendimento(a)], ['Começou', a.inicioReal && formatarDataHora(a.inicioReal)], ['Terminou', a.terminoReal && formatarDataHora(a.terminoReal)], ['Recado para o técnico', a.observacao]]} />
        {a.pausas.length > 0 && <div className="mt-4 border-t border-linha pt-3"><h3 className="mb-1">Pausas</h3><ul>{a.pausas.map((p) => <li key={p.inicio}>{formatarDataHora(p.inicio)} {p.fim ? `até ${formatarHora(p.fim)}` : 'até agora'}: {p.motivo}</li>)}</ul></div>}</Secao>
      <Secao titulo="Escopos"><ul className="grid gap-2">{a.escopos.map((e) => <li key={e.id}><Elo para={`/escopos/${e.id}`}>{e.codigo}</Elo> {e.servico}</li>)}</ul></Secao>
      <Secao titulo="Assinaturas">{a.assinaturas.length === 0 && !a.dispensaCliente ? <p className="text-tinta2">Ainda não assinado.</p> : <div className="grid gap-4 sm:grid-cols-2">{a.assinaturas.filter((y) => y.revisao === a.revisao).map((y) => <div key={y.id}><img src={y.url} alt={`Assinatura de ${y.nome}`} className="h-24 rounded-[3px] bg-white" /><p className="mt-1 font-semibold">{y.papel === 'cliente' ? 'Cliente' : 'Técnico'}: {y.nome} {!y.valida && <Selo tom="vermelho">Não vale mais</Selo>}</p><p className="text-tinta2">{[y.cargo, y.documento].filter(Boolean).join(', ')}</p><p className="text-[0.875rem] text-tinta2">{formatarDataHora(y.emAparelho)}{y.offline && ', colhida sem internet'}. Colhida por {y.colhidaPor}.</p></div>)}
        {a.dispensaCliente && <div><p className="font-semibold">Cliente: {ROTULO_DISPENSA_ASSINATURA[a.dispensaCliente.tipo]}</p><p>{a.dispensaCliente.observacao}</p><p className="text-[0.875rem] text-tinta2">{a.dispensaCliente.autor}, {formatarDataHora(a.dispensaCliente.em)}</p></div>}</div>}
        {a.viaAssinada && <p className="mt-3"><BotaoArquivo rota="anexos.baixar" params={{ id: a.viaAssinada.id }} icone="documento">Via assinada</BotaoArquivo></p>}</Secao>
      {a.retratos.length > 0 && <Secao titulo="Versões assinadas" sub="Cópias que não mudam, feitas a cada conclusão."><ul className="grid gap-3">{a.retratos.map((r) => <li key={r.revisao} className="flex flex-wrap items-center justify-between gap-3 border-t border-linha pt-3 first:border-0 first:pt-0"><div className="min-w-0"><p className="font-semibold">Versão {r.revisao}</p><p className="text-tinta2">{formatarDataHora(r.criadoEm)}, {r.autor}</p>{r.motivoReabertura && <p>Reaberta por: {r.motivoReabertura}</p>}<p className="text-[0.8125rem] break-all text-tinta2">Código de conferência: {r.sha256}</p></div><BotaoArquivo rota="atendimentos.pdf" params={{ id: a.id }} query={{ revisao: r.revisao }} icone="documento">PDF</BotaoArquivo></li>)}</ul></Secao>}
      {a.ocorrencias.length > 0 && <Secao titulo="Ocorrências"><ul className="grid gap-3">{a.ocorrencias.map((o) => <li key={o.id}><p className="font-semibold">{ROTULO_OCORRENCIA[o.tipo]} <span className="font-normal text-tinta2">{formatarDataHora(o.em)}, {o.autor}</span></p><p>{o.texto}</p></li>)}</ul></Secao>}
      {a.outrosAnexos.length > 0 && <Secao titulo="Outros anexos"><ul className="grid gap-2">{a.outrosAnexos.map((x) => <li key={x.id}><BotaoArquivo rota="anexos.baixar" params={{ id: x.id }} tom="discreto" icone="anexo">{x.legenda ?? x.nome}</BotaoArquivo></li>)}</ul></Secao>}
    </div>
  );
}
function Registro({ a }: { a: Atendimento }) {
  const pode = usePode();
  const [cadastrar, setCadastrar] = useState<EquipamentoCampo | null>(null);
  const r = a.registro;
  const feitos = new Map(r.checklist.map((c) => [c.id, c]));
  if (['agendado', 'encaminhado', 'cancelado'].includes(a.estado)) return <Vazio titulo="O técnico ainda não começou" />;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Secao titulo="Serviço"><Dados colunas={1} itens={[['Tipo', r.tiposServico.map((t) => (t === 'outros' ? r.tipoServicoOutro ?? 'Outros' : ROTULO_TIPO_SERVICO_OS[t])).join(', ')], ['Relato do cliente', r.relatoCliente], ['O que foi feito', r.descricao], ['Observações', r.observacoes], ['Quantidade executada', r.executados.map((e) => `${a.escopos.find((y) => y.id === e.escopoId)?.codigo ?? ''}: ${textoQuantidades(e) || 'nada informado'}`).join('\n')]]} /></Secao>
      <Secao titulo="Equipamentos">{a.equipamentos.length ? <ul>{a.equipamentos.map((q) => (
        <li key={q.id} className="grid gap-1 border-t border-linha py-3 first:border-0 first:pt-0 last:pb-0">
          <div className="flex items-start justify-between gap-3"><p>{q.cadastroId && pode('clientes:ler') ? <Elo para={`/equipamentos/${q.cadastroId}`}>{q.nome}</Elo> : <span className="font-semibold">{q.nome ?? 'Sem nome'}</span>}</p><Selo tom={q.atendido ? 'verde' : q.atendido === false ? 'vermelho' : 'amarelo'}>{q.atendido ? 'Atendido' : q.atendido === false ? 'Não atendido' : 'Falta responder'}</Selo></div>
          <p className="text-tinta2">{detalheEquipamento(q)}{q.acessorios && `. Acessórios: ${q.acessorios}`}</p>
          {q.observacao && <p>{q.observacao}</p>}
          {!q.cadastroId && q.nome && <div className="flex flex-wrap items-center gap-3"><p className="text-tinta2">Digitado pelo técnico: ainda não está no cadastro do cliente.</p>{pode('clientes:alterar') && <Botao icone="mais" onClick={() => setCadastrar(q)}>Cadastrar no cliente</Botao>}</div>}
        </li>))}</ul> : <p className="text-tinta2">Nenhum equipamento informado.</p>}</Secao>
      {cadastrar && <FormularioEquipamento clienteId={a.cliente.id} sugestao={cadastrar} fechar={() => setCadastrar(null)} />}
      <Secao titulo="Checklist">{a.checklist.length ? <ul>{a.checklist.map((c) => <li key={c.id} className="flex items-start justify-between gap-3 border-t border-linha py-2 first:border-0"><span>{c.texto}{feitos.get(c.id)?.observacao && <span className="block text-tinta2">{feitos.get(c.id)!.observacao}</span>}</span>{feitos.get(c.id)?.concluido ? <Selo tom="verde" icone="certo">Feito</Selo> : <Selo tom={c.obrigatoria ? 'amarelo' : 'neutro'}>{c.obrigatoria ? 'Falta' : 'Não feito'}</Selo>}</li>)}</ul> : <p className="text-tinta2">Sem itens.</p>}</Secao>
      <div className="grid content-start gap-6">
        <Secao titulo="Testes">{r.testes.length ? <ul>{r.testes.map((t) => <li key={t.teste} className="flex justify-between gap-3 border-t border-linha py-1.5 first:border-0"><span>{ROTULO_TESTE[t.teste]}{t.outro && `: ${t.outro}`}</span><b>{t.quantidade}</b></li>)}</ul> : <p className="text-tinta2">Nenhum teste.</p>}</Secao>
        {r.avarias.length > 0 && <Secao titulo="Avarias e reprovações"><ul className="grid gap-3">{r.avarias.map((v) => <li key={v.id}><p className="font-semibold">{ROTULO_AVARIA[v.tipo]}</p><p>{v.descricao}</p></li>)}</ul></Secao>}
        {r.materiaisUsados.length > 0 && <Secao titulo="Materiais usados"><ul>{r.materiaisUsados.map((m) => <li key={m.id}>{formatarQuantidade(m.quantidadeMilesimos)} {m.unidade} de {m.descricao}</li>)}</ul></Secao>}
      </div>
    </div>
  );
}
function Apontamentos({ a, lista }: { a: Atendimento; lista: Apontamento[] }) {
  const pode = usePode();
  const equipe: Ref[] = [a.responsavel, ...a.auxiliares];
  const todos = [...lista, ...equipe.filter((p) => !lista.some((l) => l.profissional.id === p.id)).map((profissional): Apontamento => ({ profissional, horas: [], deslocamentos: [], despesas: [], avisos: [], versao: 0 }))];
  const [editar, setEditar] = useState<Apontamento | null>(null);
  return (
    <div className="grid gap-6"><Recado>Horas de execução do serviço. Não substituem o registro de ponto.</Recado>
      {todos.map((l) => (
        <Secao key={l.profissional.id} titulo={l.profissional.nome} acoes={pode('apontamentos:alterar') && <Botao icone="editar" onClick={() => setEditar(l)}>Corrigir</Botao>}>
          <ListaAvisos avisos={l.avisos} />
          <div className="mt-1 grid gap-5 lg:grid-cols-3">
            <div><h3>Horas</h3>{l.horas.length ? <ul>{l.horas.map((h) => <li key={h.id}>{formatarDataHora(h.inicio)} até {formatarHora(h.fim)}</li>)}</ul> : <p className="text-tinta2">Nenhuma</p>}</div>
            <div><h3>Deslocamento</h3>{l.deslocamentos.length ? <ul>{l.deslocamentos.map((d) => <li key={d.id}>{formatarData(d.data)}: {formatarKm(d.kmFinalMetros - d.kmInicialMetros)}{d.observacao && `, ${d.observacao}`}</li>)}</ul> : <p className="text-tinta2">Nenhum</p>}</div>
            <div><h3>Despesas</h3>{l.despesas.length ? <ul>{l.despesas.map((d) => <li key={d.id}>{ROTULO_CATEGORIA_DESPESA[d.categoria]}, {formatarReais(d.valorDespesaCentavos)} <span className="text-tinta2">({ROTULO_SITUACAO_DESPESA[d.situacao].toLowerCase()})</span></li>)}</ul> : <p className="text-tinta2">Nenhuma</p>}</div>
          </div></Secao>))}
      {editar && <Corrigir a={a} l={editar} fechar={() => setEditar(null)} />}</div>
  );
}
function Corrigir({ a, l, fechar }: { a: Atendimento; l: Apontamento; fechar: () => void }) {
  const [horas, setHoras] = useState(l.horas.map((h) => ({ id: h.id, i: paraCampoDataHora(h.inicio), f: paraCampoDataHora(h.fim) })));
  const [km, setKm] = useState<{ id: string; data: string; veiculoId: string | null; ini: number | null; fim: number | null; observacao: string | null }[]>(l.deslocamentos.map((d) => ({ id: d.id, data: d.data, veiculoId: d.veiculoId, ini: d.kmInicialMetros, fim: d.kmFinalMetros, observacao: d.observacao })));
  const [desp, setDesp] = useState(l.despesas.map((d) => ({ ...d, valor: d.valorDespesaCentavos as number | null })));
  const [motivo, setMotivo] = useState('');
  const x = useAcao('atendimentos.corrigirApontamento', { sucesso: 'Lançamentos corrigidos', aoDescartar: fechar });
  const enviar = () => x.enviar({ params: { id: a.id }, corpo: { profissionalId: l.profissional.id, versao: l.versao, motivo, horas: horas.map((h) => ({ id: h.id, inicio: doCampoDataHora(h.i) ?? '', fim: doCampoDataHora(h.f) ?? '' })), deslocamentos: km.map((k) => ({ id: k.id, data: k.data, veiculoId: k.veiculoId, kmInicialMetros: k.ini ?? -1, kmFinalMetros: k.fim ?? -1, observacao: k.observacao })), despesas: desp.map(({ situacao: _s, motivoRecusa: _m, valor, ...d }) => ({ ...d, valorDespesaCentavos: valor ?? 0 })) } }).then((r) => r && fechar());
  return (
    <Dialogo aberto largo titulo={`Corrigir lançamentos de ${l.profissional.nome}`} aoFechar={fechar}><Formulario erros={x.erros} className="gap-5" aoEnviar={() => void enviar()}>
      <Linhas titulo="Horas" itens={horas} aoMudar={setHoras} chave={(h) => h.id} textoNovo="Incluir horas" novo={() => ({ id: novoId(), i: `${a.dataInicio}T08:00`, f: `${a.dataInicio}T17:00` })}>{(h, m, i) => <div className="grid gap-3 sm:grid-cols-2"><Texto rotulo="Início" tipo="datetime-local" nome={`horas.${i}.inicio`} valor={h.i} aoMudar={(v) => m({ i: v })} /><Texto rotulo="Fim" tipo="datetime-local" nome={`horas.${i}.fim`} valor={h.f} aoMudar={(f) => m({ f })} /></div>}</Linhas>
      <Linhas titulo="Deslocamento" itens={km} aoMudar={setKm} chave={(k) => k.id} textoNovo="Incluir deslocamento" novo={() => ({ id: novoId(), data: a.dataInicio, veiculoId: a.veiculo?.id ?? null, ini: null, fim: null, observacao: null })}>{(k, m, i) => <div className="grid grid-cols-2 gap-3 sm:grid-cols-3"><Texto className="max-sm:col-span-2" rotulo="Data" tipo="date" nome={`deslocamentos.${i}.data`} valor={k.data} aoMudar={(data) => m({ data })} /><Numero rotulo="Km inicial" escala={1000} nome={`deslocamentos.${i}.kmInicialMetros`} valor={k.ini} aoMudar={(ini) => m({ ini })} /><Numero rotulo="Km final" escala={1000} nome={`deslocamentos.${i}.kmFinalMetros`} valor={k.fim} aoMudar={(fim) => m({ fim })} /></div>}</Linhas>
      {desp.length > 0 && <div className="grid gap-3"><h3>Despesas</h3>{desp.map((d, i) => <div key={d.id} className="grid grid-cols-[1fr_9rem] items-end gap-3 border-t border-linha pt-3"><p>{ROTULO_CATEGORIA_DESPESA[d.categoria]}, {formatarData(d.data)}</p><Dinheiro rotulo="Valor" nome={`despesas.${i}.valorDespesaCentavos`} valor={d.valor} aoMudar={(valor) => setDesp(desp.map((y) => (y.id === d.id ? { ...y, valor } : y)))} /></div>)}<p className="text-tinta2">Mudar o valor devolve a despesa para aprovação.</p></div>}
      <Texto rotulo="Motivo da correção" obrigatorio nome="motivo" linhas={2} max={500} valor={motivo} aoMudar={setMotivo} /><Botao type="submit" tom="principal" carregando={x.enviando}>Salvar correção</Botao></Formulario></Dialogo>
  );
}
function AnexarVia({ id, fechar }: { id: string; fechar: () => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const a = useAcao('atendimentos.anexar', { sucesso: 'Via assinada anexada' });
  return <Dialogo aberto titulo="Anexar via assinada" aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => { if (arquivo) void a.enviar({ params: { id }, corpo: { finalidade: 'via_assinada' }, arquivos: { arquivo } }).then((r) => r && fechar()); }}><p>PDF ou foto da OS assinada pelo cliente. O registro concluído não muda.</p><CampoArquivo rotulo="Arquivo" tipos="application/pdf,image/jpeg,image/png,image/webp" maxMB={25} valor={arquivo} aoMudar={setArquivo} /><Botao type="submit" tom="principal" disabled={!arquivo} carregando={a.enviando}>Anexar</Botao></Formulario></Dialogo>;
}
