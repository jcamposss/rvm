import { dataSP, type EventoLinhaTempo, formatarData, formatarDataHora, formatarReais, type Quantidades, ROTULO_TIPO_DOCUMENTO, ROTULO_TIPO_PROPOSTA } from '@rrvm/shared';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { Abas, Botao, BotaoArquivo, BotaoLink, Cabecalho, Consulta, Dados, Elo, ListaAvisos, Pagina, Secao, Selo, Vazio } from '../ui/basicos.tsx';
import { Dinheiro, Formulario, Marcar, Numero, Selecao, Texto } from '../ui/campos.tsx';
import { Dialogo } from '../ui/dialogos.tsx';
import { CamposQuantidades, CartaoAtendimento, LinhaEscopo, SeloDocumento, SeloStatus } from '../ui/dominio.tsx';
import { Icone, type NomeIcone } from '../ui/icones.tsx';
import { Filtros, Lista, ListaPaginada } from '../ui/lista.tsx';

export function ListaOs() {
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros({ q: '', aberta: '', assinaturaPendente: '', clienteId: '', de: '', ate: '', ordenar: 'numero', direcao: 'desc' });
  const query = { q: f.q || undefined, aberta: f.aberta || undefined, assinaturaPendente: f.assinaturaPendente || undefined, clienteId: f.clienteId || undefined, de: f.de || undefined, ate: f.ate || undefined, ordenar: f.ordenar as 'numero', direcao: f.direcao as 'desc' };
  const q = useApi('os.listar', { query: { ...query, pagina } }, { manter: true });
  return (
    <Pagina>
      <Cabecalho titulo="Ordens de serviço" sub="Cada OS nasce de uma proposta aprovada e reúne os escopos dela." />
      <Filtros q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Número da OS, código ou cliente" ativos={ativos} limpar={limpar} total={q.data?.total} nomes={['OS', 'OS']} csv={{ rota: 'os.csv', query }}>
        <Selecao rotulo="Andamento" vazio="Todas" valor={f.aberta} opcoes={[['true', 'Em aberto'], ['false', 'Finalizadas']]} aoMudar={(aberta) => muda({ aberta })} /><Texto rotulo="Criada desde" tipo="date" valor={f.de} aoMudar={(de) => muda({ de })} /><Texto rotulo="Criada até" tipo="date" valor={f.ate} aoMudar={(ate) => muda({ ate })} />
        <Marcar rotulo="Falta assinatura" valor={f.assinaturaPendente === 'true'} aoMudar={(v) => muda({ assinaturaPendente: v ? 'true' : '' })} />
      </Filtros>
      <ListaPaginada q={q} irPara={irPara} filtrando={!!f.q || ativos > 0} limpar={limpar} vazio={<Vazio titulo="Nenhuma OS ainda">Aprove uma proposta para criar a primeira.</Vazio>}>{(itens) => (
        <Lista rotulo="Ordens de serviço" itens={itens} chave={(o) => o.id} para={(o) => `/os/${o.id}`} ordem={{ ordenar: f.ordenar, direcao: f.direcao, muda }} colunas={[
          { titulo: 'OS', ordem: 'numero', cartao: 'titulo', ver: (o) => o.numero }, { titulo: 'Cliente', ordem: 'cliente', ver: (o) => <span className="font-medium">{o.cliente.nome}</span> },
          { titulo: 'Código base', ver: (o) => o.codigoBase }, { titulo: 'Tipo', larga: true, ver: (o) => ROTULO_TIPO_PROPOSTA[o.tipo] }, { titulo: 'Criada em', ordem: 'criadoEm', ver: (o) => formatarData(dataSP(o.criadoEm)) },
          { titulo: 'Escopos finalizados', ver: (o) => `${o.escoposFinalizados} de ${o.escopos}` },
          { titulo: 'Situação', cartao: 'canto', ver: (o) => <span className="flex flex-wrap gap-1">{o.escopos > 0 && o.escoposFinalizados === o.escopos ? <Selo tom="verde">Finalizada</Selo> : <Selo tom="azul">Em aberto</Selo>}{o.assinaturaPendente && <Selo tom="amarelo">Falta assinatura</Selo>}</span> },
        ]} />)}</ListaPaginada>
    </Pagina>
  );
}

const ICONE_EVENTO: Record<EventoLinhaTempo['tipo'], NomeIcone> = { proposta: 'proposta', escopo: 'quadro', atendimento: 'campo', documento: 'documento', nota: 'nota', ocorrencia: 'alerta', os: 'os' };
export function LinhaDoTempo({ eventos }: { eventos: EventoLinhaTempo[] }) {
  if (!eventos.length) return <p className="text-tinta2">Nada aconteceu ainda.</p>;
  return (
    <ol>{eventos.map((e, i) => (
      <li key={`${e.em}${i}`} className="relative flex gap-4 pb-5 last:pb-0">
        {i < eventos.length - 1 && <span aria-hidden="true" className="absolute top-9 bottom-0 left-[17px] w-0.5 bg-linha" />}
        <span className="grid size-9 shrink-0 place-content-center rounded-[4px] bg-realce text-elo"><Icone nome={ICONE_EVENTO[e.tipo]} tam={18} /></span>
        <div className="min-w-0 pt-1"><p className="font-semibold">{e.titulo}{e.escopoCodigo && <span className="font-normal text-tinta2"> {e.escopoCodigo}</span>}</p>{e.detalhe && <p>{e.detalhe}</p>}<p className="text-[0.875rem] text-tinta2"><time dateTime={e.em}>{formatarDataHora(e.em)}</time>, {e.autor}</p></div>
      </li>))}</ol>
  );
}
type AbaOs = 'escopos' | 'atendimentos' | 'documentos' | 'notas' | 'historico';
export function VerOs() {
  const { id = '' } = useParams();
  const pode = usePode();
  const { f, muda } = useFiltros({ aba: 'escopos' });
  const q = useApi('os.obter', { params: { id } });
  const tempo = useApi('os.linhaTempo', { params: { id } }, { ativo: f.aba === 'historico' });
  const [avulso, setAvulso] = useState(false);
  const [editar, setEditar] = useState(false);
  return <Consulta q={q}>{(o) => (
    <Pagina>
      <Cabecalho titulo={o.numero} voltar={{ para: '/os', texto: 'Ordens de serviço' }} selo={<>{o.importada && <Selo>Importada da planilha</Selo>}{o.assinaturaPendente && <Selo tom="amarelo">Falta assinatura do cliente</Selo>}</>} sub={<><Elo para={`/clientes/${o.cliente.id}`}>{o.cliente.nome}</Elo>, código base {o.codigoBase}</>} acoes={<>
        <BotaoArquivo rota="os.pdf" params={{ id }} icone="documento">PDF da OS</BotaoArquivo>
        {(pode('precos:ler') || pode('escopo_valor:ler')) && <BotaoArquivo rota="os.pdf" params={{ id }} query={{ precos: true }} icone="documento">PDF com preços</BotaoArquivo>}
        {pode('agenda:alterar') && o.escopos.some((e) => !['cancelado', 'finalizado'].includes(e.status)) && <BotaoLink para={`/atendimentos/novo?os=${id}`} tom="principal" icone="agenda">Agendar visita</BotaoLink>}</>} />
      <ListaAvisos avisos={o.avisos} />
      <Secao acoes={null}><Dados colunas={4} itens={[
        ['Proposta', o.proposta ? pode('precos:ler') ? <Elo para={`/propostas/${o.proposta.id}`}>{o.proposta.numero}</Elo> : o.proposta.numero : 'Sem proposta'], ['Contato', o.contato && `${o.contato.nome}${o.contato.telefone ? `, ${o.contato.telefone}` : ''}`],
        ['Local', o.endereco && `${o.endereco.logradouro}${o.endereco.numero ? `, ${o.endereco.numero}` : ''}, ${o.endereco.cidade}/${o.endereco.uf}`], ['Criada em', formatarDataHora(o.criadoEm)],
        ...(o.totais ? [['Subtotal', formatarReais(o.totais.subtotalCentavos)], ['Desconto', formatarReais(o.totais.descontoCentavos)], ['Total', formatarReais(o.totais.totalCentavos)]] as [string, string][] : []), ['Observação', o.observacao]]} />
        {pode('escopos:alterar') && <Botao className="mt-4" icone="editar" onClick={() => setEditar(true)}>Editar contato, local e observação</Botao>}</Secao>
      <Abas rotulo="Partes da OS" atual={f.aba as AbaOs} aoMudar={(aba) => muda({ aba })} abas={[{ id: 'escopos', texto: 'Escopos', conta: o.escopos.length }, { id: 'atendimentos', texto: 'Atendimentos', conta: o.atendimentos.length }, { id: 'documentos', texto: 'Documentos', conta: o.documentos.length }, ...(o.notas ? [{ id: 'notas' as const, texto: 'Notas', conta: o.notas.length }] : []), { id: 'historico', texto: 'Linha do tempo' }]} />
      {f.aba === 'escopos' && <div className="grid gap-3">{o.escopos.map((e) => (
        <div key={e.id} className="relative grid gap-4 rounded-[6px] border border-linha bg-folha p-4 lg:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[1.0625rem]"><Elo para={`/escopos/${e.id}`}>{e.codigo}</Elo> <span className="font-medium">{e.servico.nome}</span></p><SeloStatus status={e.status} atrasado={e.atrasado} /></div><LinhaEscopo e={e} />{e.valorCentavos !== undefined && <p className="text-tinta2">Valor: {e.valorCentavos == null ? 'não informado' : formatarReais(e.valorCentavos)}</p>}</div>))}
        {pode('escopos:alterar') && <div><Botao icone="mais" onClick={() => setAvulso(true)}>Incluir escopo fora da proposta</Botao></div>}</div>}
      {f.aba === 'atendimentos' && (o.atendimentos.length ? <div className="grid gap-3 lg:grid-cols-2">{o.atendimentos.map((a) => <CartaoAtendimento key={a.id} a={a} para={`/atendimentos/${a.id}`} extra={a.escopos.map((e) => e.codigo).join(', ')} />)}</div> : <Vazio titulo="Nenhum atendimento agendado" />)}
      {f.aba === 'documentos' && (o.documentos.length ? <Lista rotulo="Documentos" itens={o.documentos} chave={(d) => d.id} para={(d) => `/documentos/${d.id}`} colunas={[{ titulo: 'Documento', cartao: 'titulo', ver: (d) => `${ROTULO_TIPO_DOCUMENTO[d.tipo]} ${d.numero ?? ''}` }, { titulo: 'Título', ver: (d) => (d.restrito ? 'Restrito' : d.titulo) }, { titulo: 'Escopo', ver: (d) => d.escopo.codigo }, { titulo: 'Quantidade', direita: true, ver: (d) => d.quantidade }, { titulo: 'Situação', cartao: 'canto', ver: (d) => <SeloDocumento estado={d.estado} /> }]} /> : <Vazio titulo="Nenhum documento registrado">Relatórios, certificados e laudos aparecem aqui quando forem registrados em cada escopo.</Vazio>)}
      {f.aba === 'notas' && o.notas && (o.notas.length ? <Lista rotulo="Notas" itens={o.notas} chave={(n) => n.id} para={(n) => `/notas/${n.id}`} colunas={[{ titulo: 'Nota', cartao: 'titulo', ver: (n) => n.numero }, { titulo: 'Emissão', ver: (n) => formatarData(n.dataEmissao) }, { titulo: 'Escopos', ver: (n) => n.escopos.map((e) => e.codigo).join(', ') }, { titulo: 'Situação', cartao: 'canto', ver: (n) => <Selo tom={n.status === 'valida' ? 'verde' : 'neutro'}>{n.status === 'valida' ? 'Válida' : 'Cancelada'}</Selo> }]} /> : <Vazio titulo="Nenhuma nota registrada" />)}
      {f.aba === 'historico' && <Secao><Consulta q={tempo}>{(l) => <LinhaDoTempo eventos={l} />}</Consulta></Secao>}
      {avulso && <EscopoAvulso osId={id} fechar={() => setAvulso(false)} />}
      {editar && <EditarOs id={id} clienteId={o.cliente.id} versao={o.versao} inicial={{ contatoId: o.contato?.id ?? '', enderecoId: o.endereco?.id ?? '', observacao: o.observacao ?? '' }} fechar={() => setEditar(false)} />}
    </Pagina>)}</Consulta>;
}
function EditarOs({ id, clienteId, versao, inicial, fechar }: { id: string; clienteId: string; versao: number; inicial: { contatoId: string; enderecoId: string; observacao: string }; fechar: () => void }) {
  const [f, setF] = useState(inicial);
  const c = useApi('clientes.obter', { params: { id: clienteId } });
  const a = useAcao('os.atualizar', { sucesso: 'OS salva', aoDescartar: fechar });
  return <Dialogo aberto titulo="Editar OS" aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ params: { id }, corpo: { versao, contatoId: f.contatoId || null, enderecoId: f.enderecoId || null, observacao: f.observacao || null } }).then((r) => r && fechar())}>
    <Selecao rotulo="Contato" vazio="Nenhum" valor={f.contatoId} opcoes={(c.data?.contatos ?? []).map((x) => [x.id, x.nome] as const)} aoMudar={(contatoId) => setF({ ...f, contatoId })} /><Selecao rotulo="Local do serviço" vazio="Nenhum" valor={f.enderecoId} opcoes={(c.data?.enderecos ?? []).map((x) => [x.id, `${x.logradouro}, ${x.cidade}`] as const)} aoMudar={(enderecoId) => setF({ ...f, enderecoId })} />
    <Texto rotulo="Observação" linhas={4} max={2000} valor={f.observacao} aoMudar={(observacao) => setF({ ...f, observacao })} /><Botao type="submit" tom="principal" carregando={a.enviando}>Salvar OS</Botao></Formulario></Dialogo>;
}
function EscopoAvulso({ osId, fechar }: { osId: string; fechar: () => void }) {
  const pode = usePode();
  const ir = useNavigate();
  const servicos = useApi('servicos.listar', { query: { ativo: true } });
  const a = useAcao('os.criarEscopo', { sucesso: (e) => `Escopo ${e.codigo} criado` });
  const [f, setF] = useState<{ servicoId: string; descricao: string; motivo: string; previsto: Quantidades | null; dias: number | null; valor: number | null }>({ servicoId: '', descricao: '', motivo: '', previsto: null, dias: null, valor: null });
  const s = servicos.data?.find((x) => x.id === f.servicoId);
  return <Dialogo aberto largo titulo="Escopo fora da proposta" aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ params: { id: osId }, corpo: { servicoId: f.servicoId, descricao: f.descricao, motivo: f.motivo, previsto: f.previsto, diasPlanejados: f.dias, ...(pode('escopo_valor:alterar') ? { valorCentavos: f.valor } : {}) } }).then((r) => { if (r) void ir(`/escopos/${r.id}`); })}>
    <Selecao rotulo="Serviço" obrigatorio nome="servicoId" valor={f.servicoId} opcoes={(servicos.data ?? []).map((x) => [x.id, x.nome] as const)} aoMudar={(servicoId) => setF({ ...f, servicoId })} /><Texto rotulo="Descrição" nome="descricao" linhas={2} max={1000} valor={f.descricao} aoMudar={(descricao) => setF({ ...f, descricao })} />
    <CamposQuantidades rotulo="Documentos previstos" nome="previsto" valor={f.previsto ?? s?.modelo.previsto ?? {}} aoMudar={(previsto) => setF({ ...f, previsto })} />
    <div className="grid grid-cols-2 gap-3"><Numero rotulo="Dias planejados" nome="diasPlanejados" valor={f.dias ?? s?.modelo.diasPlanejados ?? null} aoMudar={(dias) => setF({ ...f, dias })} />{pode('escopo_valor:alterar') && <Dinheiro rotulo="Valor" nome="valorCentavos" valor={f.valor} aoMudar={(valor) => setF({ ...f, valor })} />}</div>
    <Texto rotulo="Por que incluir fora da proposta?" obrigatorio nome="motivo" linhas={2} max={500} valor={f.motivo} aoMudar={(motivo) => setF({ ...f, motivo })} /><Botao type="submit" tom="principal" carregando={a.enviando}>Criar escopo</Botao></Formulario></Dialogo>;
}
