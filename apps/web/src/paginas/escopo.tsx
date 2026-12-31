import {
  type Documento, type Escopo, formatarData, formatarDataHora, formatarReais, GRUPOS_SERVICO, hojeSP, type Material, ROTULO_FATURAMENTO, ROTULO_GRUPO_SERVICO, ROTULO_MATERIAL, ROTULO_NATUREZA, ROTULO_TIPO_PROPOSTA, type GrupoServico, type Natureza,
} from '@rrvm/shared';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { DICA_STATUS, TOM_FATURAMENTO, TOM_MATERIAL } from '../nucleo/rotulos.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { formatarMes, opcoes, plural } from '../nucleo/util.ts';
import { Abas, Botao, BotaoLink, Cabecalho, Consulta, Dados, Elo, ListaAvisos, Pagina, Recado, Secao, Selo, Vazio } from '../ui/basicos.tsx';
import { BarraSalvar, Dinheiro, Formulario, GrupoMarcar, ListaTextos, Marcar, Selecao, Texto } from '../ui/campos.tsx';
import { Dialogo, useDialogos } from '../ui/dialogos.tsx';
import { DocumentosDoEscopo } from '../ui/documentos.tsx';
import { CartaoAtendimento, LinhaEscopo, QuadroQuantidades, SeloStatus, SeloSuporte } from '../ui/dominio.tsx';
import { EscolherEquipamentos, ListaEquipamentos } from '../ui/equipamentos.tsx';
import { abrirModelo, EditorModelo, fecharModelo, QuadroTecnico } from '../ui/modelo.tsx';

type Aba = 'resumo' | 'planejamento' | 'documentos' | 'historico';
export function VerEscopo() {
  const { id = '' } = useParams();
  const q = useApi('escopos.obter', { params: { id } });
  return <Consulta q={q}>{(e) => <Tela e={e} />}</Consulta>;
}
function Tela({ e }: { e: Escopo }) {
  const pode = usePode();
  const ir = useNavigate();
  const { perguntar } = useDialogos();
  const { f, muda } = useFiltros({ aba: 'resumo' });
  const [liberar, setLiberar] = useState(false);
  const [valor, setValor] = useState(false);
  const p = { params: { id: e.id } };
  const cancelar = useAcao('escopos.cancelar', { sucesso: 'Escopo cancelado' });
  const reativar = useAcao('escopos.reativar', { sucesso: 'Escopo reativado' });
  const desfazer = useAcao('escopos.desfazerLiberacao', { sucesso: 'Liberação técnica desfeita' });
  const concluir = useAcao('escopos.concluirAdministrativo', { sucesso: 'Escopo concluído' });
  const cancelado = e.status === 'cancelado';
  const agenda = !cancelado && e.exigeCampo && !e.dataLiberacao && pode('agenda:alterar');
  const semCampo = !cancelado && !e.exigeCampo && !e.conclusaoAdministrativa && pode('conclusao_admin:alterar');
  const libera = !cancelado && !e.dataLiberacao && !semCampo && pode('liberacao_tecnica:alterar');
  /** Um só botão principal: o próximo passo do escopo. */
  const proximo = e.termino ? 'liberar' : 'agendar';
  return (
    <Pagina>
      <Cabecalho titulo={`${e.codigo}: ${e.servico.nome}`} voltar={{ para: `/os/${e.os.id}`, texto: e.os.numero }} selo={<SeloStatus status={e.status} atrasado={e.atrasado} />} sub={<><Elo para={`/clientes/${e.cliente.id}`}>{e.cliente.nome}</Elo>. {DICA_STATUS[e.status]}</>} acoes={<>
        {!cancelado && pode('escopos:alterar') && <BotaoLink para={`/escopos/${e.id}/editar`} icone="editar">Editar escopo</BotaoLink>}
        {agenda && <BotaoLink para={`/atendimentos/novo?os=${e.os.id}&escopo=${e.id}`} icone="agenda" tom={proximo === 'agendar' ? 'principal' : 'normal'}>Agendar visita</BotaoLink>}
        {libera && <Botao tom={proximo === 'liberar' ? 'principal' : 'normal'} icone="avancar" onClick={() => setLiberar(true)}>Entregar ao Suporte</Botao>}
        {semCampo && <Botao tom="principal" icone="certo" carregando={concluir.enviando} onClick={() => void perguntar({ titulo: 'Concluir sem visita em campo', texto: 'Para serviços sem execução em campo, como acerto de nota. O escopo vai direto para a Controladoria.', acao: 'Concluir', data: { rotulo: 'Concluído em' }, motivo: 'opcional', rotuloMotivo: 'Observação' }).then((r) => r && concluir.enviar({ ...p, corpo: { versao: e.versao, data: r.data, observacao: r.motivo } }))}>Concluir</Botao>}
      </>} />
      {e.cancelamento && <Recado tom="vermelho" titulo={`Cancelado em ${formatarDataHora(e.cancelamento.em)} por ${e.cancelamento.autor}`} acao={pode('administracao:alterar') && <Botao carregando={reativar.enviando} onClick={() => void perguntar({ titulo: 'Reativar o escopo?', acao: 'Reativar', motivo: 'obrigatorio' }).then((r) => r && reativar.enviar({ ...p, corpo: { versao: e.versao, motivo: r.motivo! } }))}>Reativar</Botao>}>{e.cancelamento.motivo}</Recado>}
      <ListaAvisos avisos={e.avisos} />
      <Secao><LinhaEscopo e={e} /></Secao>
      <Abas rotulo="Partes do escopo" atual={f.aba as Aba} aoMudar={(aba) => muda({ aba })} abas={[{ id: 'resumo', texto: 'Resumo' }, { id: 'planejamento', texto: 'Visitas e material' }, ...(pode('documentos:ler') ? [{ id: 'documentos' as const, texto: 'Documentos' }] : []), { id: 'historico', texto: 'Histórico' }]} />
      {f.aba === 'resumo' && <Resumo e={e} abrirValor={() => setValor(true)} />}
      {f.aba === 'planejamento' && <Visitas e={e} />}
      {f.aba === 'documentos' && pode('documentos:ler') && <DocumentosDoEscopo e={e} />}
      {f.aba === 'historico' && <Historico id={e.id} />}
      {!cancelado && <div className="flex flex-wrap gap-2 border-t border-linha pt-4">
        {e.dataLiberacao && !e.envioControladoria && pode('liberacao_tecnica:alterar') && <Botao carregando={desfazer.enviando} onClick={() => void perguntar({ titulo: 'Desfazer a entrega ao Suporte?', texto: 'Os documentos ainda não revisados voltam para elaboração. Faça isto antes de marcar uma nova visita.', acao: 'Desfazer', motivo: 'obrigatorio' }).then((r) => r && desfazer.enviar({ ...p, corpo: { versao: e.versao, motivo: r.motivo! } }))}>Desfazer entrega ao Suporte</Botao>}
        {pode('escopo_cancelar:alterar') && <Botao carregando={cancelar.enviando} onClick={() => void perguntar({ titulo: `Cancelar o escopo ${e.codigo}?`, texto: 'As visitas futuras e os documentos em aberto também serão cancelados.', acao: 'Cancelar escopo', perigo: true, motivo: 'obrigatorio' }).then((r) => r && cancelar.enviar({ ...p, corpo: { versao: e.versao, motivo: r.motivo! } }))}>Cancelar escopo</Botao>}
        {pode('custos:ler') && <Botao icone="custo" onClick={() => void ir(`/custos/${e.id}`)}>Ver custos</Botao>}
      </div>}
      {liberar && <Liberacao e={e} fechar={() => setLiberar(false)} />}
      {valor && <AlterarValor e={e} fechar={() => setValor(false)} />}
    </Pagina>
  );
}
function Resumo({ e, abrirValor }: { e: Escopo; abrirValor: () => void }) {
  const pode = usePode();
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="grid content-start gap-6">
        <Secao titulo="O que fazer">
          {e.descricao && <p className="mb-4 max-w-prose whitespace-pre-line">{e.descricao}</p>}
          <QuadroTecnico m={e} />
        </Secao>
        <Secao titulo="Equipamentos">{e.equipamentos.length ? <ListaEquipamentos lista={e.equipamentos} elo={pode('clientes:ler')} /> : <p className="text-tinta2">Nenhum equipamento escolhido. Em "Editar escopo" você escolhe; sem isso, o técnico informa no local.</p>}</Secao>
        {e.observacao && <Secao titulo="Observação"><p className="whitespace-pre-line">{e.observacao}</p></Secao>}
      </div>
      <div className="grid content-start gap-6">
        <Secao titulo="Documentos"><QuadroQuantidades previsto={e.previsto} executado={e.executado} liberado={e.liberado} /><p className="mt-3 flex items-center gap-2">Suporte ao Cliente: <SeloSuporte status={e.statusSuporte} /></p></Secao>
        {(e.valorCentavos !== undefined || e.situacaoFaturamento) && <Secao titulo="Valor"><div className="flex flex-wrap items-center justify-between gap-3">{e.valorCentavos !== undefined && <p className="condensado text-2xl font-bold">{e.valorCentavos == null ? 'Não informado' : formatarReais(e.valorCentavos)}</p>}{e.situacaoFaturamento && <Selo tom={TOM_FATURAMENTO[e.situacaoFaturamento]}>{ROTULO_FATURAMENTO[e.situacaoFaturamento]}</Selo>}{pode('escopo_valor:alterar') && e.status !== 'cancelado' && <Botao onClick={abrirValor}>Alterar valor</Botao>}</div></Secao>}
        <Secao titulo="Dados"><Dados colunas={2} itens={[['Grupo', ROTULO_GRUPO_SERVICO[e.grupo]], ['Tipo', `${ROTULO_TIPO_PROPOSTA[e.tipo]}${e.mesReferencia ? `, ${formatarMes(e.mesReferencia).toLowerCase()}` : ''}`], ['Proposta', e.proposta ? pode('precos:ler') ? <Elo para={`/propostas/${e.proposta.id}`}>{e.proposta.numero}</Elo> : e.proposta.numero : 'Fora da proposta'], ['Dias planejados', e.diasPlanejados], ['Dias trabalhados', e.diasTrabalhados], ['Município', e.municipioExecucao], ['Exige ART', e.exigeArt ? 'Sim' : 'Não'], ['OS de papel', e.osPapel.join(', ')], ...(e.motivoAvulso ? [['Por que fora da proposta', e.motivoAvulso] as [string, string]] : [])]} /></Secao>
      </div>
    </div>
  );
}
function Visitas({ e }: { e: Escopo }) {
  const pode = usePode();
  const q = useApi('atendimentos.listar', { query: { escopoId: e.id, porPagina: 50 } });
  const a = useAcao('escopos.planejar', { sucesso: 'Planejamento salvo' });
  const [material, setMaterial] = useState<Material>(e.material);
  const [osPapel, setOsPapel] = useState(e.osPapel);
  const [obs, setObs] = useState(e.observacaoPlanejamento ?? '');
  const altera = pode('agenda:alterar') && e.status !== 'cancelado';
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Secao titulo="Visitas" semFolha><Consulta q={q} linhas={2}>{(d) => d.itens.length ? <div className="grid gap-2.5">{d.itens.map((x) => <CartaoAtendimento key={x.id} a={x} para={`/atendimentos/${x.id}`} />)}</div> : <Vazio titulo={e.exigeCampo ? 'Nenhuma visita agendada' : 'Este serviço não tem visita em campo'} />}</Consulta></Secao>
      <Secao titulo="Material e observações"><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ params: { id: e.id }, corpo: { versao: e.versao, material, osPapel, observacaoPlanejamento: obs || null } })}>
        <fieldset disabled={!altera} className="grid gap-4"><Selecao rotulo="Situação do material" nome="material" valor={material} opcoes={opcoes(ROTULO_MATERIAL)} aoMudar={setMaterial} ajuda="Aguardando material ou cliente muda a situação do escopo na hora." /><ListaTextos rotulo="Números de OS de papel" nome="osPapel" max={30} itens={osPapel} aoMudar={setOsPapel} /><Texto rotulo="Observação do Planejamento" nome="observacaoPlanejamento" linhas={3} max={2000} valor={obs} aoMudar={setObs} /></fieldset>
        {altera ? <div><Botao type="submit" tom="principal" carregando={a.enviando}>Salvar planejamento</Botao></div> : <p>Material: <Selo tom={TOM_MATERIAL[e.material]}>{ROTULO_MATERIAL[e.material]}</Selo></p>}</Formulario></Secao>
    </div>
  );
}
function Historico({ id }: { id: string }) {
  const q = useApi('escopos.historico', { params: { id } });
  return <Consulta q={q}>{(l) => l.length ? <Secao><ol className="grid gap-5">{l.map((h, i) => (
    <li key={i} className="border-t border-linha pt-4 first:border-0 first:pt-0"><p className="font-semibold">{formatarDataHora(h.em)}, {h.autor}</p>{h.motivo && <p>Motivo: {h.motivo}</p>}
      <ul className="mt-2 grid gap-1.5">{h.alteracoes.map((x) => <li key={x.campo}><span className="text-tinta2">{x.rotulo}:</span> <del className="text-tinta2">{x.antes ?? 'vazio'}</del> passou para <ins className="font-medium no-underline">{x.depois ?? 'vazio'}</ins></li>)}</ul></li>))}</ol></Secao> : <Vazio titulo="Nenhuma alteração">Este escopo está como foi criado.</Vazio>}</Consulta>;
}
function Liberacao({ e, fechar }: { e: Escopo; fechar: () => void }) {
  const q = useApi('documentos.listar', { query: { escopoId: e.id, estado: 'em_elaboracao', porPagina: 100 } });
  const [tipo, setTipo] = useState<'total' | 'parcial'>(e.termino ? 'total' : 'parcial');
  const [data, setData] = useState(hojeSP());
  const [motivo, setMotivo] = useState('');
  const [ids, setIds] = useState<string[]>([]);
  const a = useAcao('escopos.liberarTecnicamente', { sucesso: 'Entregue ao Suporte ao Cliente' });
  const docs: Documento[] = q.data?.itens ?? [];
  const mais = (e.executadoTotal ?? 0) > (e.previstoTotal ?? 0);
  const impede = tipo === 'parcial' ? null : !e.termino ? 'A entrega total só é possível depois que o serviço terminar em campo.' : e.previstoTotal == null ? 'Informe os documentos previstos em "Editar escopo" antes de entregar tudo.' : (e.executadoTotal ?? 0) < e.previstoTotal ? 'Foi executado menos que o previsto. Marque nova visita ou revise o previsto.' : null;
  const registrados = docs.filter((d) => d.tipo !== 'art').reduce((s, d) => s + d.quantidade, 0);
  return (
    <Dialogo aberto titulo="Entregar ao Suporte ao Cliente" aoFechar={fechar}>
      <Formulario erros={a.erros} className="gap-4" aoEnviar={() => { if (!impede) void a.enviar({ params: { id: e.id }, corpo: tipo === 'total' ? { versao: e.versao, tipo, data, motivo } : { versao: e.versao, tipo, documentoIds: ids, motivo } }).then((r) => r && fechar()); }}>
        <Selecao rotulo="O que entregar" valor={tipo} opcoes={[['total', 'Tudo: o serviço está completo'], ['parcial', 'Só alguns documentos']]} aoMudar={setTipo} />
        {impede && <Recado tom="amarelo">{impede}</Recado>}
        {tipo === 'total' && !impede && <><p>{docs.length ? `Vão ${plural(docs.length, 'registro', 'registros')} de documento para revisão.` : 'Nenhum documento registrado em elaboração.'} {registrados < (e.executadoTotal ?? 0) && docs.length > 0 && `Foram executados ${e.executadoTotal}, mas só ${registrados} estão registrados.`}</p><Texto rotulo="Data da entrega" tipo="date" nome="data" min={e.termino ?? undefined} maximo={hojeSP()} valor={data} aoMudar={setData} /></>}
        {tipo === 'parcial' && (docs.length ? <GrupoMarcar rotulo="Documentos" nome="documentoIds" opcoes={docs.map((d) => [d.id, `${d.numero ?? d.titulo ?? 'Sem número'} (${d.quantidade})`] as const)} valor={ids} aoMudar={setIds} /> : <p>Nenhum documento em elaboração. Registre um na aba Documentos.</p>)}
        <Texto rotulo={tipo === 'total' && mais ? 'Por que foi executado mais que o previsto?' : 'Observação'} nome="motivo" linhas={2} max={500} valor={motivo} aoMudar={setMotivo} obrigatorio={tipo === 'total' && mais} />
        <Botao type="submit" tom="principal" disabled={!!impede || (tipo === 'parcial' && !ids.length)} carregando={a.enviando}>Entregar</Botao>
      </Formulario>
    </Dialogo>
  );
}
function AlterarValor({ e, fechar }: { e: Escopo; fechar: () => void }) {
  const [valor, setValor] = useState(e.valorCentavos ?? null);
  const [motivo, setMotivo] = useState('');
  const a = useAcao('escopos.alterarValor', { sucesso: 'Valor alterado', aoDescartar: fechar });
  return <Dialogo aberto titulo="Alterar o valor do escopo" aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ params: { id: e.id }, corpo: { versao: e.versao, valorCentavos: valor as number, motivo } }).then((r) => r && fechar())}><Dinheiro rotulo="Novo valor" nome="valorCentavos" valor={valor} aoMudar={setValor} ajuda="Não pode ficar abaixo do que já foi faturado." /><Texto rotulo="Motivo" nome="motivo" linhas={3} max={500} valor={motivo} aoMudar={setMotivo} /><Botao type="submit" tom="principal" carregando={a.enviando}>Alterar valor</Botao></Formulario></Dialogo>;
}

export function EditarEscopo() {
  const { id = '' } = useParams();
  const q = useApi('escopos.obter', { params: { id } });
  const [vez, setVez] = useState(0);
  return <Consulta q={q}>{(e) => <Pagina><Cabecalho titulo={`Editar ${e.codigo}: ${e.servico.nome}`} voltar={{ para: `/escopos/${id}`, texto: 'Voltar ao escopo' }} /><Editor key={vez} e={e} aoDescartar={() => setVez(vez + 1)} /></Pagina>}</Consulta>;
}
function Editor({ e, aoDescartar }: { e: Escopo; aoDescartar: () => void }) {
  const ir = useNavigate();
  const [m, setM] = useState(() => abrirModelo(e));
  const [f, setF] = useState({ descricao: e.descricao ?? '', observacao: e.observacao ?? '', municipioExecucao: e.municipioExecucao ?? '', natureza: e.natureza as Natureza, grupo: e.grupo as GrupoServico, exigeCampo: e.exigeCampo, exigeArt: e.exigeArt, dataEnvioEscopo: e.dataEnvioEscopo ?? '' });
  const [equipamentoIds, setEquipamentoIds] = useState(() => e.equipamentos.map((x) => x.id));
  const [motivo, setMotivo] = useState('');
  const a = useAcao('escopos.atualizar', { sucesso: 'Escopo salvo', aoDescartar });
  const enviar = async () => {
    const { dataEnvioEscopo, ...r } = f;
    const x = await a.enviar({ params: { id: e.id }, corpo: { versao: e.versao, motivo, equipamentoIds, ...r, ...(dataEnvioEscopo ? { dataEnvioEscopo } : {}), ...fecharModelo(m) } });
    if (x) void ir(`/escopos/${e.id}`);
  };
  return (
    <Formulario erros={a.erros} aoEnviar={() => void enviar()}>
      {e.dataLiberacao && <Recado tom="amarelo" titulo={`Já entregue ao Suporte em ${formatarData(e.dataLiberacao)}`}>Mudar os documentos previstos pode devolver o escopo para "Reagendar".</Recado>}
      {e.termino && !e.dataLiberacao && <Recado>O serviço já foi executado. A OS assinada guarda o que valia na hora e não muda.</Recado>}
      <Secao titulo="Escopo"><EditorModelo f={m} muda={(p) => setM((x) => ({ ...x, ...p }))} prefixo="" /></Secao>
      <Secao titulo="Equipamentos do cliente" sub="O técnico recebe esta lista já escolhida."><EscolherEquipamentos clienteId={e.cliente.id} nome="equipamentoIds" valor={equipamentoIds} aoMudar={setEquipamentoIds} jaEscolhidos={e.equipamentos} /></Secao>
      <Secao titulo="Dados gerais"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Texto className="sm:col-span-2 xl:col-span-4" rotulo="Descrição" nome="descricao" linhas={3} max={2000} valor={f.descricao} aoMudar={(descricao) => setF({ ...f, descricao })} />
        <Selecao rotulo="Grupo" nome="grupo" valor={f.grupo} opcoes={GRUPOS_SERVICO.map((g) => [g, ROTULO_GRUPO_SERVICO[g]] as const)} aoMudar={(grupo) => setF({ ...f, grupo })} /><Selecao rotulo="Natureza" nome="natureza" valor={f.natureza} opcoes={opcoes(ROTULO_NATUREZA)} aoMudar={(natureza) => setF({ ...f, natureza })} />
        <Texto rotulo="Município de execução" nome="municipioExecucao" max={120} valor={f.municipioExecucao} aoMudar={(municipioExecucao) => setF({ ...f, municipioExecucao })} /><Texto rotulo="Data de aprovação" tipo="date" nome="dataEnvioEscopo" maximo={hojeSP()} valor={f.dataEnvioEscopo} aoMudar={(dataEnvioEscopo) => setF({ ...f, dataEnvioEscopo })} />
        <Marcar rotulo="Exige visita em campo" valor={f.exigeCampo} aoMudar={(exigeCampo) => setF({ ...f, exigeCampo })} /><Marcar rotulo="Exige ART" valor={f.exigeArt} aoMudar={(exigeArt) => setF({ ...f, exigeArt })} />
        <Texto className="sm:col-span-2 xl:col-span-4" rotulo="Observação" nome="observacao" linhas={2} max={2000} valor={f.observacao} aoMudar={(observacao) => setF({ ...f, observacao })} />
      </div></Secao>
      <Secao titulo="Por que está mudando?"><Texto rotulo="Motivo" obrigatorio nome="motivo" linhas={2} max={500} valor={motivo} aoMudar={setMotivo} ajuda="Fica no histórico, com a versão antiga e a nova." /></Secao>
      <BarraSalvar enviando={a.enviando} texto="Salvar escopo" aoVoltar={() => void ir(-1)} />
    </Formulario>
  );
}
