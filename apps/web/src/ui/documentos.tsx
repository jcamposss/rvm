import {
  type Art, type Documento, type Escopo, formatarData, hojeSP, PERFIS_DOCUMENTO_SENSIVEL, ROTULO_SITUACAO_ART, ROTULO_TIPO_ART, ROTULO_TIPO_DOCUMENTO, type SituacaoArt, type TipoArt, type TipoDocumento, UFS, type Uf,
} from '@rrvm/shared';
import { useState } from 'react';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { usePode, useSessao } from '../nucleo/sessao.tsx';
import { opcoes } from '../nucleo/util.ts';
import { Botao, Consulta, Secao, Selo, Vazio } from './basicos.tsx';
import { Formulario, Marcar, Numero, Selecao, Texto } from './campos.tsx';
import { Dialogo } from './dialogos.tsx';
import { SeloDocumento } from './dominio.tsx';
import { Lista } from './lista.tsx';

type FormArt = Omit<Art, 'uf' | 'tipo' | 'situacao'> & { uf: Uf | ''; tipo: TipoArt; situacao: SituacaoArt };
const novaArt = (): FormArt => ({ numero: '', uf: 'SP', tipo: 'obra_servico', profissional: '', registroProfissional: null, dataRegistro: null, dataInicio: null, dataTermino: null, dataBaixa: null, situacao: 'registrada' });
/** Registrar um documento novo ou editar os dados de um existente. */
export function FormularioDocumento({ escopoId, inicial: d, fechar }: { escopoId?: string; inicial?: Documento; fechar: () => void }) {
  const s = useSessao();
  const [f, setF] = useState({ tipo: (d?.tipo ?? '') as TipoDocumento | '', numero: d?.numero ?? '', titulo: d?.titulo ?? '', quantidade: (d?.quantidade ?? 1) as number | null, sensivel: d?.sensivel ?? false });
  const [art, setArt] = useState<FormArt | null>(d?.art ?? null);
  const registrar = useAcao('documentos.registrar', { sucesso: 'Documento registrado' });
  const salvar = useAcao('documentos.atualizar', { sucesso: 'Documento salvo', aoDescartar: fechar });
  const muda = (p: Partial<FormArt>) => setArt((a) => ({ ...a!, ...p }));
  const enviar = async () => {
    const { tipo, ...r } = f;
    const corpo = { ...r, quantidade: f.quantidade ?? 0, art: art && { ...art, uf: art.uf as Uf } };
    const x = d ? await salvar.enviar({ params: { id: d.id }, corpo: { ...corpo, versao: d.versao } }) : await registrar.enviar({ params: { id: escopoId! }, corpo: { ...corpo, tipo: tipo as TipoDocumento } });
    if (x) fechar();
  };
  return (
    <Dialogo aberto largo titulo={d ? 'Editar documento' : 'Registrar documento'} aoFechar={fechar}><Formulario erros={d ? salvar.erros : registrar.erros} aoEnviar={() => void enviar()} className="gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Selecao rotulo="Tipo" obrigatorio nome="tipo" desligado={!!d} valor={f.tipo} opcoes={opcoes(ROTULO_TIPO_DOCUMENTO)} aoMudar={(tipo) => { setF({ ...f, tipo }); setArt(tipo === 'art' ? novaArt() : null); }} />
        <Numero rotulo={f.tipo === 'art' ? 'Quantidade' : 'Quantos há no arquivo'} nome="quantidade" valor={f.quantidade} aoMudar={(quantidade) => setF({ ...f, quantidade })} />
        <Texto rotulo="Número" nome="numero" max={60} valor={f.numero} aoMudar={(numero) => setF({ ...f, numero })} /><Texto rotulo="Título" nome="titulo" max={200} valor={f.titulo} aoMudar={(titulo) => setF({ ...f, titulo })} />
      </div>
      {art && <fieldset className="grid grid-cols-2 gap-3 border-l-4 border-marca pl-4"><legend className="sr-only">Dados da ART</legend>
        <Texto rotulo="Número da ART" obrigatorio nome="art.numero" max={40} valor={art.numero} aoMudar={(numero) => muda({ numero })} /><Selecao rotulo="UF" nome="art.uf" valor={art.uf} opcoes={UFS.map((u) => [u, u] as const)} aoMudar={(uf) => muda({ uf })} />
        <Selecao rotulo="Tipo de ART" nome="art.tipo" valor={art.tipo} opcoes={opcoes(ROTULO_TIPO_ART)} aoMudar={(tipo) => muda({ tipo })} /><Selecao rotulo="Situação" nome="art.situacao" valor={art.situacao} opcoes={opcoes(ROTULO_SITUACAO_ART)} aoMudar={(situacao) => muda({ situacao })} />
        <Texto rotulo="Profissional" obrigatorio nome="art.profissional" max={120} valor={art.profissional} aoMudar={(profissional) => muda({ profissional })} /><Texto rotulo="Registro no conselho" nome="art.registroProfissional" max={40} valor={art.registroProfissional} aoMudar={(v) => muda({ registroProfissional: v || null })} />
        {([['dataRegistro', 'Registrada em'], ['dataInicio', 'Início'], ['dataTermino', 'Término'], ['dataBaixa', 'Baixada em']] as const).map(([k, t]) => <Texto key={k} rotulo={t} tipo="date" nome={`art.${k}`} valor={art[k]} aoMudar={(v) => muda({ [k]: v || null })} />)}</fieldset>}
      {s.perfis.some((p) => PERFIS_DOCUMENTO_SENSIVEL.includes(p)) && <Marcar rotulo="Documento sensível" ajuda="Tem dados de saúde ou pessoais. Só Administração, Planejamento e Suporte abrem, e cada acesso fica registrado." valor={f.sensivel} aoMudar={(sensivel) => setF({ ...f, sensivel })} />}
      <div className="flex justify-end gap-2"><Botao onClick={fechar}>Voltar</Botao><Botao type="submit" tom="principal" carregando={registrar.enviando || salvar.enviando}>{d ? 'Salvar documento' : 'Registrar'}</Botao></div>
    </Formulario></Dialogo>
  );
}
export function DocumentosDoEscopo({ e }: { e: Escopo }) {
  const pode = usePode();
  const q = useApi('documentos.listar', { query: { escopoId: e.id, porPagina: 100 } });
  const [novo, setNovo] = useState(false);
  const [envio, setEnvio] = useState<'cliente' | 'controladoria' | null>(null);
  const ativo = e.status !== 'cancelado';
  const liberados = q.data?.itens.filter((d) => d.estado === 'liberado') ?? [];
  return (
    <Secao titulo="Relatórios, certificados, laudos e ARTs" semFolha acoes={ativo && <>
      {pode('documentos:alterar') && <Botao icone="mais" onClick={() => setNovo(true)}>Registrar documento</Botao>}
      {pode('documentos_revisao:alterar') && liberados.length > 0 && <Botao tom="principal" onClick={() => setEnvio('cliente')}>Registrar envio ao cliente</Botao>}
      {pode('envio_controladoria:alterar') && (e.dataLiberacao || e.statusSuporte) && (!e.envioControladoria || e.devolucaoSuporte) && <Botao tom={liberados.length ? 'normal' : 'principal'} onClick={() => setEnvio('controladoria')}>Enviar à Controladoria</Botao>}
    </>}>
      <Consulta q={q} linhas={3}>{(d) => d.itens.length ? <ListaDocumentos itens={d.itens} /> : <Vazio titulo="Nenhum documento registrado">{e.executadoTotal ? `Foram executados ${e.executadoTotal}. Registre cada PDF e quantos documentos ele traz.` : 'Os documentos são registrados depois da execução.'}</Vazio>}</Consulta>
      {e.envioControladoria && <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">Enviado à Controladoria em {formatarData(e.envioControladoria)}.{e.devolucaoSuporte && <Selo tom="amarelo">Devolvido em {formatarData(e.devolucaoSuporte)}</Selo>}{pode('envio_controladoria:alterar') && <DesfazerEnvio e={e} />}</p>}
      {novo && <FormularioDocumento escopoId={e.id} fechar={() => setNovo(false)} />}
      {envio === 'cliente' && <EnvioCliente escopoId={e.id} docs={liberados} fechar={() => setEnvio(null)} />}
      {envio === 'controladoria' && <EnvioControladoria id={e.id} versao={e.versao} codigo={e.codigo} fechar={() => setEnvio(null)} />}
    </Secao>
  );
}
function DesfazerEnvio({ e }: { e: Escopo }) {
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState('');
  const a = useAcao('escopos.desfazerEnvioControladoria', { sucesso: 'Envio desfeito' });
  return <><Botao tom="discreto" onClick={() => setAberto(true)}>Desfazer envio</Botao><Dialogo aberto={aberto} titulo="Desfazer envio à Controladoria" aoFechar={() => setAberto(false)}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ params: { id: e.id }, corpo: { versao: e.versao, motivo } }).then((r) => r && setAberto(false))}><Texto rotulo="Motivo" nome="motivo" linhas={3} max={500} valor={motivo} aoMudar={setMotivo} /><Botao type="submit" tom="principal" carregando={a.enviando}>Desfazer envio</Botao></Formulario></Dialogo></>;
}
export const ListaDocumentos = ({ itens, comCliente }: { itens: Documento[]; comCliente?: boolean }) => (
  <Lista rotulo="Documentos" itens={itens} chave={(d) => d.id} para={(d) => `/documentos/${d.id}`} colunas={[
    { titulo: 'Documento', cartao: 'titulo', ver: (d) => `${ROTULO_TIPO_DOCUMENTO[d.tipo]}${d.numero ? ` ${d.numero}` : ''}` },
    ...(comCliente ? [{ titulo: 'Cliente', ver: (d: Documento) => <>{d.cliente.nome}<span className="block text-tinta2">{d.escopo.codigo}</span></> }] : []),
    { titulo: 'Título', larga: !!comCliente, ver: (d) => (d.restrito ? <Selo>Acesso restrito</Selo> : d.titulo) }, { titulo: 'Quantidade', direita: true, ver: (d) => d.quantidade },
    { titulo: 'Arquivo', larga: true, ver: (d) => (d.restrito ? '' : d.revisaoAtual ? `Revisão ${d.revisaoAtual}` : <span className="text-tinta2">Falta anexar</span>) }, { titulo: 'Revisado por', larga: !!comCliente, ver: (d) => d.responsavelRevisao?.nome },
    { titulo: 'Situação', cartao: 'canto', ver: (d) => <SeloDocumento estado={d.estado} /> },
  ]} />
);
export function EnvioCliente({ escopoId, docs, fechar }: { escopoId: string; docs: Documento[]; fechar: () => void }) {
  const [ids, setIds] = useState(docs.map((d) => d.id));
  const [data, setData] = useState(hojeSP());
  const a = useAcao('escopos.enviarCliente', { sucesso: 'Envio ao cliente registrado' });
  return <Dialogo aberto titulo="Registrar envio ao cliente" aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ params: { id: escopoId }, corpo: { documentoIds: ids, data } }).then((r) => r && fechar())}>
    <p>O sistema só anota a data. Envie os arquivos pelo seu e-mail.</p>
    <div>{docs.map((d) => <Marcar key={d.id} rotulo={`${ROTULO_TIPO_DOCUMENTO[d.tipo]} ${d.numero ?? ''} (${d.quantidade})`} valor={ids.includes(d.id)} aoMudar={(v) => setIds(v ? [...ids, d.id] : ids.filter((x) => x !== d.id))} />)}</div>
    <Texto rotulo="Enviado em" tipo="date" nome="data" maximo={hojeSP()} valor={data} aoMudar={setData} /><Botao type="submit" tom="principal" disabled={!ids.length} carregando={a.enviando}>Registrar envio</Botao></Formulario></Dialogo>;
}
export function EnvioControladoria({ id, versao, codigo, fechar }: { id: string; versao: number; codigo: string; fechar: () => void }) {
  const [data, setData] = useState(hojeSP());
  const [obs, setObs] = useState('');
  const a = useAcao('escopos.enviarControladoria', { sucesso: `${codigo} enviado à Controladoria`, aoDescartar: fechar });
  return <Dialogo aberto titulo={`Enviar ${codigo} à Controladoria`} aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ params: { id }, corpo: { versao, data, observacao: obs } }).then((r) => r && fechar())}>
    <Texto rotulo="Enviado em" tipo="date" nome="data" maximo={hojeSP()} valor={data} aoMudar={setData} /><Texto rotulo="Observação" nome="observacao" linhas={2} max={500} valor={obs} aoMudar={setObs} /><Botao type="submit" tom="principal" carregando={a.enviando}>Enviar à Controladoria</Botao></Formulario></Dialogo>;
}
