import {
  acoesPossiveis, type Documento, type EstadoDocumento, formatarData, formatarDataHora, MAQUINA_DOCUMENTO, ROTULO_DESTINO_PENDENCIA, type DestinoPendencia, ROTULO_ESTADO_DOCUMENTO, ROTULO_SITUACAO_ART, ROTULO_STATUS_SUPORTE, ROTULO_TIPO_ART, ROTULO_TIPO_DOCUMENTO, type SuporteLista, type TipoDocumento,
} from '@rrvm/shared';
import { useState } from 'react';
import { useParams } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { usePode, useSessao } from '../nucleo/sessao.tsx';
import { formatarTamanho, juntar, opcoes, plural } from '../nucleo/util.ts';
import { Botao, BotaoArquivo, Cabecalho, Consulta, Dados, Elo, Pagina, Recado, Secao, Selo, Vazio } from '../ui/basicos.tsx';
import { CampoArquivo, Formulario, Numero, Selecao, Texto } from '../ui/campos.tsx';
import { Dialogo, useDialogos } from '../ui/dialogos.tsx';
import { EnvioControladoria, FormularioDocumento, ListaDocumentos } from '../ui/documentos.tsx';
import { SeloDocumento, SeloSuporte } from '../ui/dominio.tsx';
import { Filtros, Lista, ListaPaginada } from '../ui/lista.tsx';

const ETAPAS = [['', 'Todos'], ['a_revisar', 'A revisar'], ['com_pendencia', 'Com pendência'], ['a_enviar_cliente', 'Enviar ao cliente'], ['a_enviar_controladoria', 'Enviar à Controladoria'], ['encerrados', 'Encerrados']] as const;
type Etapa = Exclude<(typeof ETAPAS)[number][0], ''>;
export function Suporte() {
  const pode = usePode();
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros({ q: '', etapa: '', statusSuporte: '', responsavelId: '', ordenar: 'diasParado', direcao: 'desc' });
  const query = { q: f.q || undefined, etapa: (f.etapa || undefined) as Etapa | undefined, statusSuporte: f.statusSuporte || undefined, responsavelId: f.responsavelId || undefined, ordenar: f.ordenar as 'cliente', direcao: f.direcao as 'asc' };
  const q = useApi('suporte.fila', { query: { ...query, pagina } }, { manter: true });
  const resp = useApi('suporte.responsaveis');
  const [envio, setEnvio] = useState<SuporteLista | null>(null);
  return (
    <Pagina>
      <Cabecalho titulo="Suporte ao Cliente" sub="Escopos entregues pelo Planejamento, do mais parado ao mais novo." />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Etapa">{ETAPAS.map(([v, t]) => <button key={v} type="button" aria-pressed={f.etapa === v} onClick={() => muda({ etapa: v })} className={juntar('min-h-11 rounded-[4px] border px-3.5 font-semibold lg:min-h-9', f.etapa === v ? 'border-marca bg-marca text-white' : 'border-controle bg-folha hover:bg-realce')}>{t}</button>)}</div>
      <Filtros q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Código, OS ou cliente" ativos={ativos} limpar={limpar} total={q.data?.total} nomes={['escopo', 'escopos']} csv={{ rota: 'suporte.csv', query }}>
        <Selecao rotulo="Situação" vazio="Todas" valor={f.statusSuporte} opcoes={opcoes(ROTULO_STATUS_SUPORTE)} aoMudar={(statusSuporte) => muda({ statusSuporte })} /><Selecao rotulo="Responsável" vazio="Todos" valor={f.responsavelId} opcoes={(resp.data ?? []).map((r) => [r.id, r.nome] as const)} aoMudar={(responsavelId) => muda({ responsavelId })} />
      </Filtros>
      <ListaPaginada q={q} irPara={irPara} filtrando={!!f.q || ativos > 0} limpar={limpar} vazio={<Vazio titulo="Nada para revisar">Quando o Planejamento entregar documentos, eles aparecem aqui.</Vazio>}>{(itens) => (
        <Lista rotulo="Fila do Suporte" itens={itens} chave={(x) => x.escopo.id} para={(x) => `/escopos/${x.escopo.id}?aba=documentos`} ordem={{ ordenar: f.ordenar, direcao: f.direcao, muda }}
          acoes={pode('envio_controladoria:alterar') ? (x) => (!x.envioControladoria || x.devolucaoSuporte) && <Botao className="whitespace-nowrap" aria-label={`Enviar ${x.escopo.codigo} à Controladoria`} onClick={() => setEnvio(x)}>À Controladoria</Botao> : undefined} colunas={[
            { titulo: 'Escopo', ordem: 'codigo', cartao: 'titulo', ver: (x) => x.escopo.codigo }, { titulo: 'Cliente', ordem: 'cliente', ver: (x) => <><span className="font-medium">{x.cliente.nome}</span><span className="block text-tinta2">{x.servico.nome}</span></> },
            { titulo: 'Previsto / feito / liberado', ver: (x) => <span className="whitespace-nowrap">{x.previsto ?? '–'} / {x.executado ?? '–'} / <b>{x.liberado}</b></span> },
            { titulo: 'Documentos', larga: true, ver: (x) => <span className="flex flex-wrap gap-1">{(Object.entries(x.documentosPorEstado) as [EstadoDocumento, number][]).map(([e, n]) => <Selo key={e}>{ROTULO_ESTADO_DOCUMENTO[e]}: {n}</Selo>)}</span> },
            { titulo: 'Responsável', larga: true, ver: (x) => x.responsaveis.join(', ') || <span className="text-tinta2">Ninguém</span> },
            { titulo: 'Parado há', ordem: 'diasParado', ver: (x) => (x.diasParado == null ? <span className="text-tinta2">Enviado</span> : <span className={juntar('font-semibold whitespace-nowrap', x.diasParado > 10 && 'text-vermelho')}>{plural(x.diasParado, 'dia', 'dias')}</span>) },
            { titulo: 'Situação', cartao: 'canto', ver: (x) => <span className="flex flex-wrap gap-1"><SeloSuporte status={x.statusSuporte} />{x.liberacao === 'parcial' && <Selo tom="azul">Entrega parcial</Selo>}</span> },
          ]} />)}</ListaPaginada>
      {envio && <EnvioControladoria id={envio.escopo.id} versao={envio.escopo.versao} codigo={envio.escopo.codigo} fechar={() => setEnvio(null)} />}
    </Pagina>
  );
}
export function Documentos() {
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros({ q: '', tipo: '', estado: '', responsavelId: '' });
  const q = useApi('documentos.listar', { query: { q: f.q || undefined, tipo: (f.tipo || undefined) as TipoDocumento | undefined, estado: f.estado || undefined, responsavelId: f.responsavelId || undefined, pagina } }, { manter: true });
  const resp = useApi('suporte.responsaveis');
  return (
    <Pagina>
      <Cabecalho titulo="Documentos" sub="Relatórios, certificados, laudos e ARTs de todos os escopos." />
      <Filtros q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Número, título, código ou cliente" ativos={ativos} limpar={limpar} total={q.data?.total} nomes={['documento', 'documentos']}>
        <Selecao rotulo="Tipo" vazio="Todos" valor={f.tipo} opcoes={opcoes(ROTULO_TIPO_DOCUMENTO)} aoMudar={(tipo) => muda({ tipo })} /><Selecao rotulo="Situação" vazio="Todas" valor={f.estado} opcoes={opcoes(ROTULO_ESTADO_DOCUMENTO)} aoMudar={(estado) => muda({ estado })} /><Selecao rotulo="Revisado por" vazio="Todos" valor={f.responsavelId} opcoes={(resp.data ?? []).map((r) => [r.id, r.nome] as const)} aoMudar={(responsavelId) => muda({ responsavelId })} />
      </Filtros>
      <ListaPaginada q={q} irPara={irPara} filtrando={!!f.q || ativos > 0} limpar={limpar} vazio={<Vazio titulo="Nenhum documento registrado">Registre documentos na página de cada escopo.</Vazio>}>{(itens) => <ListaDocumentos comCliente itens={itens} />}</ListaPaginada>
    </Pagina>
  );
}
export function VerDocumento() {
  const { id = '' } = useParams();
  const q = useApi('documentos.obter', { params: { id } });
  return <Consulta q={q}>{(d) => <TelaDocumento d={d} />}</Consulta>;
}
function TelaDocumento({ d }: { d: Documento }) {
  const pode = usePode();
  const s = useSessao();
  const { perguntar } = useDialogos();
  const p = { params: { id: d.id } };
  const v = d.versao;
  const [janela, setJanela] = useState<'editar' | 'arquivo' | 'pendencia' | null>(null);
  const iniciar = useAcao('documentos.iniciarRevisao', { sucesso: 'Revisão iniciada' });
  const liberar = useAcao('documentos.liberar', { sucesso: 'Documento liberado' });
  const reabrir = useAcao('documentos.reabrir', { sucesso: 'Revisão reaberta' });
  const cancelar = useAcao('documentos.cancelar', { sucesso: 'Documento cancelado' });
  const a = acoesPossiveis(MAQUINA_DOCUMENTO, d.estado);
  const revisa = pode('documentos_revisao:alterar') && !d.restrito, registra = pode('documentos:alterar') && !d.restrito;
  const corrige = a.includes('corrigir') && (s.perfis.includes('admin') || (d.pendencia?.destino === 'planejamento' && s.perfis.includes('planejamento')) || (d.pendencia?.destino === 'cliente' && s.perfis.includes('suporte')));
  return (
    <Pagina>
      <Cabecalho titulo={`${ROTULO_TIPO_DOCUMENTO[d.tipo]} ${d.numero ?? ''}`.trim()} selo={<><SeloDocumento estado={d.estado} />{d.sensivel && <Selo tom="amarelo">Sensível</Selo>}</>} voltar={{ para: `/escopos/${d.escopo.id}?aba=documentos`, texto: `Escopo ${d.escopo.codigo}` }} sub={d.cliente.nome} acoes={<>
        {registra && (['em_elaboracao', 'aguardando_revisao', 'em_revisao', 'pendente'].includes(d.estado) || (d.tipo === 'art' && d.estado !== 'cancelado')) && <Botao icone="editar" onClick={() => setJanela('editar')}>Editar dados</Botao>}
        {registra && d.estado === 'em_elaboracao' && <Botao icone="anexo" tom={d.revisaoAtual ? 'normal' : 'principal'} onClick={() => setJanela('arquivo')}>{d.revisaoAtual ? 'Trocar arquivo' : 'Anexar PDF'}</Botao>}
        {corrige && <Botao icone="anexo" tom="principal" onClick={() => setJanela('arquivo')}>Enviar correção</Botao>}
        {revisa && a.includes('iniciar_revisao') && <Botao tom="principal" carregando={iniciar.enviando} onClick={() => void iniciar.enviar({ ...p, corpo: { versao: v } })}>Começar a revisar</Botao>}
        {revisa && a.includes('apontar_pendencia') && <Botao onClick={() => setJanela('pendencia')}>Pedir correção</Botao>}
        {revisa && a.includes('liberar') && <Botao tom="principal" icone="certo" carregando={liberar.enviando} onClick={() => void perguntar({ titulo: 'Liberar o documento?', texto: 'O arquivo atual fica fechado. Para mudar depois, será preciso reabrir e enviar outra revisão.', acao: 'Liberar', data: { rotulo: 'Liberado em', min: d.inicioRevisao } }).then((r) => r && liberar.enviar({ ...p, corpo: { versao: v, data: r.data } }))}>Liberar</Botao>}
        {revisa && a.includes('reabrir') && <Botao carregando={reabrir.enviando} onClick={() => void perguntar({ titulo: 'Reabrir a revisão?', texto: 'O documento sai da conta dos liberados até ser liberado de novo.', acao: 'Reabrir', motivo: 'obrigatorio' }).then((r) => r && reabrir.enviar({ ...p, corpo: { versao: v, motivo: r.motivo! } }))}>Reabrir revisão</Botao>}
      </>} />
      {d.restrito && <Recado tom="amarelo" titulo="Acesso restrito">Este documento tem dados sensíveis. Seu perfil vê a situação, mas não o conteúdo.</Recado>}
      {d.pendencia && <Recado tom="vermelho" titulo={`Correção pedida a: ${ROTULO_DESTINO_PENDENCIA[d.pendencia.destino]}`}>{d.pendencia.motivo}<span className="block text-tinta2">{d.pendencia.autor}, {formatarDataHora(d.pendencia.abertaEm)}</span></Recado>}
      {d.motivoCancelamento && <Recado tom="vermelho" titulo="Cancelado">{d.motivoCancelamento}</Recado>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Secao titulo="Dados"><Dados colunas={2} itens={[['Título', d.titulo], ['Quantidade', d.quantidade], ['Entregue ao Suporte', formatarData(d.liberacaoTecnicaEm)], ['Revisado por', d.responsavelRevisao?.nome], ['Início da revisão', formatarData(d.inicioRevisao)], ['Término da revisão', d.terminoRevisao && `${formatarData(d.terminoRevisao)}${d.diasRevisao != null ? `, ${plural(d.diasRevisao, 'dia', 'dias')}` : ''}`], ['Liberado em', formatarData(d.liberadoEm)], ['Enviado ao cliente', formatarData(d.enviadoClienteEm)]]} /></Secao>
        {!d.restrito && <Secao titulo="Arquivos">{d.revisoes.length ? <ul className="grid gap-3">{[...d.revisoes].sort((x, y) => y.revisao - x.revisao).map((r) => (
          <li key={r.revisao} className="flex flex-wrap items-center justify-between gap-3 border-t border-linha pt-3 first:border-0 first:pt-0"><div className="min-w-0"><p className="font-semibold">Revisão {r.revisao} {r.liberadaEm && <Selo tom="verde">Liberada</Selo>} {r.substituida && <Selo>Substituída</Selo>}</p><p className="text-tinta2">{r.arquivo.nome}, {formatarTamanho(r.arquivo.tamanho)}. {r.autor}, {formatarDataHora(r.criadaEm)}</p>{r.motivo && <p>{r.motivo}</p>}</div><BotaoArquivo rota="anexos.baixar" params={{ id: r.arquivo.id }} icone="documento">Abrir</BotaoArquivo></li>))}</ul> : <Vazio titulo="Nenhum arquivo">Anexe o PDF para o Suporte poder liberar.</Vazio>}</Secao>}
        {d.art && <Secao titulo="ART"><Dados colunas={2} itens={[['Número', `${d.art.numero}/${d.art.uf}`], ['Situação', ROTULO_SITUACAO_ART[d.art.situacao]], ['Tipo', ROTULO_TIPO_ART[d.art.tipo]], ['Profissional', [d.art.profissional, d.art.registroProfissional].filter(Boolean).join(', ')], ['Registrada em', formatarData(d.art.dataRegistro)], ['Período', d.art.dataInicio && `${formatarData(d.art.dataInicio)} a ${formatarData(d.art.dataTermino)}`], ['Baixada em', formatarData(d.art.dataBaixa)]]} /></Secao>}
      </div>
      {registra && a.includes('cancelar') && <div className="border-t border-linha pt-4"><Botao carregando={cancelar.enviando} onClick={() => void perguntar({ titulo: 'Cancelar o documento?', texto: 'Ele deixa de contar no escopo, mas continua no histórico.', acao: 'Cancelar documento', perigo: true, motivo: 'obrigatorio' }).then((r) => r && cancelar.enviar({ ...p, corpo: { versao: v, motivo: r.motivo! } }))}>Cancelar documento</Botao></div>}
      <p><Elo para={`/escopos/${d.escopo.id}`}>Abrir o escopo {d.escopo.codigo}</Elo></p>
      {janela === 'editar' && <FormularioDocumento inicial={d} fechar={() => setJanela(null)} />}
      {janela === 'arquivo' && <EnviarArquivo d={d} fechar={() => setJanela(null)} />}
      {janela === 'pendencia' && <Pendencia d={d} fechar={() => setJanela(null)} />}
    </Pagina>
  );
}
function EnviarArquivo({ d, fechar }: { d: Documento; fechar: () => void }) {
  const corrigir = d.estado === 'pendente';
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [motivo, setMotivo] = useState('');
  const [quantidade, setQuantidade] = useState<number | null>(d.quantidade);
  const envia = useAcao('documentos.enviarArquivo', { sucesso: 'Arquivo anexado' });
  const corrige = useAcao('documentos.corrigir', { sucesso: 'Correção enviada para revisão' });
  const enviar = async () => { if (!arquivo) return; const p = { params: { id: d.id }, arquivos: { arquivo } }; const r = corrigir ? await corrige.enviar({ ...p, corpo: { versao: d.versao, motivo, ...(quantidade ? { quantidade } : {}) } }) : await envia.enviar({ ...p, corpo: { versao: d.versao, motivo } }); if (r) fechar(); };
  return <Dialogo aberto titulo={corrigir ? 'Enviar correção' : 'Anexar PDF'} aoFechar={fechar}><Formulario erros={corrigir ? corrige.erros : envia.erros} className="gap-4" aoEnviar={() => void enviar()}>
    <CampoArquivo rotulo="Arquivo PDF" obrigatorio nome="arquivo" tipos="application/pdf" maxMB={25} valor={arquivo} aoMudar={setArquivo} ajuda="Até 25 MB." />
    {corrigir && <Numero className="max-w-44" rotulo="Quantidade" nome="quantidade" valor={quantidade} aoMudar={setQuantidade} />}
    {(corrigir || d.revisaoAtual > 0) && <Texto rotulo="O que mudou" obrigatorio nome="motivo" linhas={3} max={500} valor={motivo} aoMudar={setMotivo} />}
    <Botao type="submit" tom="principal" disabled={!arquivo} carregando={envia.enviando || corrige.enviando}>{corrigir ? 'Enviar para revisão' : 'Anexar'}</Botao></Formulario></Dialogo>;
}
function Pendencia({ d, fechar }: { d: Documento; fechar: () => void }) {
  const [destino, setDestino] = useState<DestinoPendencia | ''>('');
  const [motivo, setMotivo] = useState('');
  const a = useAcao('documentos.apontarPendencia', { sucesso: 'Correção pedida' });
  return <Dialogo aberto titulo="Pedir correção" aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ params: { id: d.id }, corpo: { versao: d.versao, destino: destino as DestinoPendencia, motivo } }).then((r) => r && fechar())}>
    <Selecao rotulo="Quem precisa corrigir?" nome="destino" valor={destino} opcoes={opcoes(ROTULO_DESTINO_PENDENCIA)} aoMudar={setDestino} /><Texto rotulo="O que precisa ser corrigido" nome="motivo" linhas={4} max={500} valor={motivo} aoMudar={setMotivo} /><Botao type="submit" tom="principal" carregando={a.enviando}>Pedir correção</Botao></Formulario></Dialogo>;
}
