import { formatarData, ROTULO_TIPO_DOCUMENTO, ROTULO_TIPO_NR13, type VisitaEquipamento } from '@rrvm/shared';
import { useState } from 'react';
import { useParams } from 'react-router';
import { useApi } from '../nucleo/consulta.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { plural } from '../nucleo/util.ts';
import { Botao, Cabecalho, Consulta, Dados, Elo, ListaAvisos, Pagina, Secao, Selo, Vazio } from '../ui/basicos.tsx';
import { SeloAtendimento, SeloStatus } from '../ui/dominio.tsx';
import { FormularioEquipamento } from '../ui/equipamentos.tsx';

/** Ficha do equipamento: dados, o que está por vir e todas as visitas que passaram por ele. */
export function VerEquipamento() {
  const { id = '' } = useParams();
  const pode = usePode();
  const q = useApi('equipamentos.historico', { params: { id } });
  const [editar, setEditar] = useState(false);
  return <Consulta q={q}>{({ equipamento: e, cliente, visitas, abertos }) => (
    <Pagina>
      <Cabecalho titulo={e.nome} selo={!e.ativo && <Selo>Inativo</Selo>} voltar={{ para: `/clientes/${cliente.id}`, texto: cliente.nome }} acoes={pode('clientes:alterar') && <Botao icone="editar" onClick={() => setEditar(true)}>Editar</Botao>} />
      <ListaAvisos avisos={e.avisos} />
      <Secao><Dados colunas={4} itens={[['Número de série', e.serie], ['Patrimônio', e.patrimonio], ['Marca', e.marca], ['Modelo', e.modelo], ['Acessórios', e.acessorios],
        ...(e.nr13 ? [['NR-13', [ROTULO_TIPO_NR13[e.nr13.tipo], e.nr13.categoria && `categoria ${e.nr13.categoria}`, e.nr13.pmta && `PMTA ${e.nr13.pmta}`].filter(Boolean).join(', ')], ['Próxima inspeção externa', formatarData(e.nr13.proximaInspecaoExterna)], ['Próxima inspeção interna', formatarData(e.nr13.proximaInspecaoInterna)]] as [string, string][] : [])]} /></Secao>
      {abertos.length > 0 && <Secao titulo="Serviços em aberto"><ul>{abertos.map((x) => <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-linha py-2 first:border-0"><span>{pode('escopos:ler') ? <Elo para={`/escopos/${x.id}`}>{x.codigo}: {x.servico}</Elo> : `${x.codigo}: ${x.servico}`}{x.dataPlanejada && <span className="text-tinta2"> para {formatarData(x.dataPlanejada)}</span>}</span><SeloStatus status={x.status} /></li>)}</ul></Secao>}
      <Secao titulo="Histórico" sub={visitas.length ? plural(visitas.length, 'visita', 'visitas') : undefined} semFolha>
        {visitas.length ? <ol className="grid gap-2.5">{visitas.map((v) => <Visita key={v.atendimentoId} v={v} />)}</ol> : <Vazio titulo="Nenhuma visita ainda">Quando o técnico registrar este equipamento em uma visita, ela aparece aqui.</Vazio>}
      </Secao>
      {editar && <FormularioEquipamento clienteId={cliente.id} inicial={e} fechar={() => setEditar(false)} />}
    </Pagina>)}</Consulta>;
}
function Visita({ v }: { v: VisitaEquipamento }) {
  const pode = usePode();
  const data = formatarData(v.data);
  const extras = [v.fotos > 0 && plural(v.fotos, 'foto', 'fotos'), ...(v.documentos ?? []).map((d) => (d.tipo === 'art' ? `${d.quantidade} ART` : plural(d.quantidade, ROTULO_TIPO_DOCUMENTO[d.tipo].toLowerCase(), `${ROTULO_TIPO_DOCUMENTO[d.tipo].toLowerCase()}s`)))].filter(Boolean);
  return (
    <li className="grid gap-1.5 rounded-[6px] border border-linha bg-folha p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-semibold">{pode('execucao:ler') ? <Elo para={`/atendimentos/${v.atendimentoId}?aba=registro`}>{data}</Elo> : data}, {v.servicos.map((s) => `${s.codigo} ${s.nome}`).join(', ')}</p>
        <span className="flex gap-2">{v.atendido === false && <Selo tom="vermelho">Não atendido</Selo>}{v.estado !== 'concluido' && <SeloAtendimento estado={v.estado} />}</span>
      </div>
      <p className="text-tinta2">{v.responsavel}, {v.os.numero}{v.vinculo === 'serie' && '. Reconhecido pelo número de série digitado pelo técnico'}</p>
      {v.observacao && <p>{v.observacao}</p>}
      {v.descricao && <p className="max-w-prose whitespace-pre-line"><span className="text-tinta2">O que foi feito na visita: </span>{v.descricao}</p>}
      {extras.length > 0 && <p className="text-tinta2">Da visita inteira: {extras.join(', ')}</p>}
    </li>
  );
}
