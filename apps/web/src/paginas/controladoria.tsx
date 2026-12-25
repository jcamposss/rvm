import {
  type DespesaLista, type FaturamentoLista, formatarBp, formatarCpfCnpj, formatarData, formatarReais, hojeSP, type Nota, ROTULO_CATEGORIA_DESPESA, ROTULO_FATURAMENTO, ROTULO_FORMA_PAGAMENTO, ROTULO_SITUACAO_DESPESA, ROTULO_STATUS_NOTA, ROTULO_TIPO_NOTA, ROTULO_TRIBUTO, type StatusNota, type TipoNota, type Tributo,
} from '@rrvm/shared';
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { TOM_FATURAMENTO } from '../nucleo/rotulos.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { novoId, opcoes } from '../nucleo/util.ts';
import { Botao, BotaoArquivo, BotaoLink, Cabecalho, Consulta, Dados, Elo, ListaAvisos, Pagina, Recado, Secao, Selo, type Tom, Vazio } from '../ui/basicos.tsx';
import { buscarClientes } from '../ui/buscas.ts';
import { BarraSalvar, BuscaOpcao, CampoArquivo, Dinheiro, Formulario, Linhas, Marcar, Numero, type OpcaoBusca, Reais, Selecao, Texto } from '../ui/campos.tsx';
import { Dialogo, useDialogos } from '../ui/dialogos.tsx';
import { SeloSuporte } from '../ui/dominio.tsx';
import { Filtros, Lista, ListaPaginada } from '../ui/lista.tsx';

/* ---------- A faturar ---------- */
export function Faturamento() {
  const pode = usePode();
  const altera = pode('notas:alterar');
  const { perguntar } = useDialogos();
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros({ q: '', situacao: '', de: '', ate: '', ordenar: 'envioControladoria', direcao: 'asc' });
  const query = { q: f.q || undefined, situacao: f.situacao || undefined, de: f.de || undefined, ate: f.ate || undefined, ordenar: f.ordenar as 'cliente', direcao: f.direcao as 'asc' };
  const q = useApi('faturamento.listar', { query: { ...query, pagina } }, { manter: true });
  const devolver = useAcao('escopos.devolverSuporte', { sucesso: 'Devolução registrada' });
  const encerrar = useAcao('escopos.encerrarFaturamento', { sucesso: 'Faturamento encerrado' });
  const reabrir = useAcao('escopos.reabrirFaturamento', { sucesso: 'Faturamento reaberto' });
  const [ver, setVer] = useState<FaturamentoLista | null>(null);
  const feito = (r: unknown) => { if (r) setVer(null); };
  const corpo = ver && { params: { id: ver.escopo.id } };
  return (
    <Pagina>
      <Cabecalho titulo="A faturar" sub="Escopos enviados pelo Suporte. O sistema registra as notas, mas não emite nota fiscal." acoes={altera && <BotaoLink para="/notas/nova" tom="principal" icone="mais">Registrar nota</BotaoLink>} />
      <Filtros q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Código, OS ou cliente" ativos={ativos} limpar={limpar} total={q.data?.total} nomes={['escopo', 'escopos']} csv={{ rota: 'faturamento.csv', query }}>
        <Selecao rotulo="Situação" vazio="Em aberto" valor={f.situacao} opcoes={opcoes(ROTULO_FATURAMENTO)} aoMudar={(situacao) => muda({ situacao })} /><Texto rotulo="Recebido desde" tipo="date" valor={f.de} aoMudar={(de) => muda({ de })} /><Texto rotulo="Recebido até" tipo="date" valor={f.ate} aoMudar={(ate) => muda({ ate })} />
      </Filtros>
      <ListaPaginada q={q} irPara={irPara} filtrando={!!f.q || ativos > 0} limpar={limpar} vazio={<Vazio titulo="Nada a faturar">Quando o Suporte enviar um escopo, ele aparece aqui.</Vazio>}>{(itens) => (
        <Lista rotulo="Escopos a faturar" itens={itens} chave={(x) => x.escopo.id} para={(x) => `/escopos/${x.escopo.id}`} ordem={{ ordenar: f.ordenar, direcao: f.direcao, muda }}
          acoes={altera ? (x) => <Botao onClick={() => setVer(x)}>Faturar</Botao> : undefined} colunas={[
            { titulo: 'Escopo', ordem: 'codigo', cartao: 'titulo', ver: (x) => x.escopo.codigo }, { titulo: 'Cliente', ordem: 'cliente', ver: (x) => <><span className="font-medium">{x.cliente.nome}</span><span className="block text-tinta2">{x.servico.nome}</span></> },
            { titulo: 'Recebido', ordem: 'envioControladoria', ver: (x) => formatarData(x.envioControladoria) }, { titulo: 'Suporte', larga: true, ver: (x) => <SeloSuporte status={x.statusSuporte} /> },
            { titulo: 'Valor', direita: true, ver: (x) => <Reais c={x.valorCentavos} /> }, { titulo: 'Faturado', direita: true, larga: true, ver: (x) => <Reais c={x.faturadoCentavos} /> }, { titulo: 'Saldo', direita: true, ver: (x) => <b><Reais c={x.saldoCentavos} vazio="Não calculado" /></b> },
            { titulo: 'Notas', larga: true, ver: (x) => x.notas.join(', ') }, { titulo: 'Situação', cartao: 'canto', ver: (x) => <span className="flex flex-wrap gap-1"><Selo tom={TOM_FATURAMENTO[x.situacao]}>{ROTULO_FATURAMENTO[x.situacao]}</Selo>{x.devolucaoSuporte && <Selo tom="amarelo">Devolvido</Selo>}</span> },
          ]} />)}</ListaPaginada>
      <Dialogo aberto={!!ver} titulo={ver ? `${ver.escopo.codigo}, ${ver.cliente.nome}` : ''} aoFechar={() => setVer(null)}>{ver && corpo && <>
        <Dados colunas={2} itens={[['Valor do escopo', <Reais key="v" c={ver.valorCentavos} />], ['Saldo', <Reais key="s" c={ver.saldoCentavos} vazio="Não calculado" />], ['Notas', ver.notas.join(', ') || 'Nenhuma'], ['Dias na Controladoria', ver.diasTrabalho], ...(ver.motivoEncerramento ? [['Encerrado porque', ver.motivoEncerramento] as [string, string]] : [])]} />
        {ver.situacao === 'valor_nao_informado' && <Recado tom="amarelo">Sem o valor do escopo ou de alguma nota não dá para calcular o saldo. Peça ao Comercial para informar o valor.</Recado>}
        <div className="grid gap-2">
          {!['faturado', 'encerrado', 'sem_valor'].includes(ver.situacao) && <BotaoLink tom="principal" para={`/notas/nova?cliente=${ver.cliente.id}&escopo=${ver.escopo.id}`}>Registrar nota deste escopo</BotaoLink>}
          <Botao onClick={() => void perguntar({ titulo: `Devolver ${ver.escopo.codigo} ao Suporte`, texto: 'Registra a data em que a Controladoria terminou a parte dela.', acao: 'Registrar devolução', data: { rotulo: 'Devolvido em', min: ver.envioControladoria }, motivo: 'opcional', rotuloMotivo: 'Observação' }).then((r) => r && devolver.enviar({ ...corpo, corpo: { versao: ver.escopo.versao, data: r.data, observacao: r.motivo } }).then(feito))}>Devolver ao Suporte</Botao>
          {ver.situacao === 'encerrado' ? <Botao onClick={() => void perguntar({ titulo: 'Reabrir o faturamento?', acao: 'Reabrir', motivo: 'obrigatorio' }).then((r) => r && reabrir.enviar({ ...corpo, corpo: { versao: ver.escopo.versao, motivo: r.motivo! } }).then(feito))}>Reabrir faturamento</Botao>
            : (ver.saldoCentavos ?? 0) > 0 && <Botao onClick={() => void perguntar({ titulo: 'Encerrar com saldo?', texto: `Ficam ${formatarReais(ver.saldoCentavos)} sem nota. O escopo sai da lista.`, acao: 'Encerrar', motivo: 'obrigatorio' }).then((r) => r && encerrar.enviar({ ...corpo, corpo: { versao: ver.escopo.versao, motivo: r.motivo! } }).then(feito))}>Encerrar com saldo</Botao>}
        </div></>}</Dialogo>
    </Pagina>
  );
}

/* ---------- Notas ---------- */
const TOM_NOTA: Record<StatusNota, Tom> = { valida: 'verde', cancelada: 'neutro' };
export function Notas() {
  const pode = usePode();
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros({ q: '', status: '', semValor: '', clienteId: '', escopoId: '', de: '', ate: '', ordenar: 'dataEmissao', direcao: 'desc' });
  const query = { q: f.q || undefined, status: (f.status || undefined) as StatusNota | undefined, semValor: f.semValor || undefined, clienteId: f.clienteId || undefined, escopoId: f.escopoId || undefined, de: f.de || undefined, ate: f.ate || undefined, ordenar: f.ordenar as 'numero', direcao: f.direcao as 'asc' };
  const q = useApi('notas.listar', { query: { ...query, pagina } }, { manter: true });
  const nova = pode('notas:alterar') && <BotaoLink para="/notas/nova" tom="principal" icone="mais">Registrar nota</BotaoLink>;
  return (
    <Pagina>
      <Cabecalho titulo="Notas" sub="Registro das notas emitidas em outro sistema. Aqui nada é emitido." acoes={nova} />
      <Filtros q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Número, cliente ou código" ativos={ativos} limpar={limpar} total={q.data?.total} nomes={['nota', 'notas']} csv={{ rota: 'notas.csv', query }}>
        <Selecao rotulo="Situação" vazio="Todas" valor={f.status} opcoes={opcoes(ROTULO_STATUS_NOTA)} aoMudar={(status) => muda({ status })} /><Texto rotulo="Emitida desde" tipo="date" valor={f.de} aoMudar={(de) => muda({ de })} /><Texto rotulo="Emitida até" tipo="date" valor={f.ate} aoMudar={(ate) => muda({ ate })} /><Marcar rotulo="Sem valor" valor={f.semValor === 'true'} aoMudar={(v) => muda({ semValor: v ? 'true' : '' })} />
      </Filtros>
      <ListaPaginada q={q} irPara={irPara} filtrando={!!f.q || ativos > 0} limpar={limpar} vazio={<Vazio titulo="Nenhuma nota registrada" acao={nova} />}>{(itens) => (
        <Lista rotulo="Notas" itens={itens} chave={(n) => n.id} para={(n) => `/notas/${n.id}`} ordem={{ ordenar: f.ordenar, direcao: f.direcao, muda }} colunas={[
          { titulo: 'Nota', ordem: 'numero', cartao: 'titulo', ver: (n) => `${n.numero}${n.serie ? `, série ${n.serie}` : ''}` }, { titulo: 'Cliente', ordem: 'cliente', ver: (n) => <span className="font-medium">{n.cliente.nome}</span> }, { titulo: 'Escopos', ver: (n) => n.escopos.map((e) => e.codigo).join(', ') },
          { titulo: 'Tipo', larga: true, ver: (n) => ROTULO_TIPO_NOTA[n.tipo] }, { titulo: 'Emissão', ordem: 'dataEmissao', ver: (n) => formatarData(n.dataEmissao) },
          ...(pode('escopo_valor:ler') ? [{ titulo: 'Valor', direita: true, ver: (n: (typeof itens)[number]) => <Reais c={n.valorBrutoCentavos} /> }] : []), { titulo: 'Situação', cartao: 'canto' as const, ver: (n) => <Selo tom={TOM_NOTA[n.status]}>{ROTULO_STATUS_NOTA[n.status]}</Selo> },
        ]} />)}</ListaPaginada>
    </Pagina>
  );
}
type Retencao = { k: string; tributo: Tributo; descricao: string | null; baseCentavos: number | null; aliquotaBp: number | null; valorCentavos: number | null };
function EditorNota({ n, clienteInicial, escopoInicial, emitente, aoDescartar }: { n?: Nota; clienteInicial?: OpcaoBusca; escopoInicial?: string; emitente: string; aoDescartar?: () => void }) {
  const ir = useNavigate();
  const [cliente, setCliente] = useState<OpcaoBusca | null>(n?.cliente ?? clienteInicial ?? null);
  const [f, setF] = useState({ emitenteCnpj: formatarCpfCnpj(n?.emitenteCnpj ?? emitente), tipo: (n?.tipo ?? 'servico') as TipoNota, numero: n?.numero ?? '', serie: n?.serie ?? '', dataEmissao: n?.dataEmissao ?? hojeSP(), municipioEmissor: n?.municipioEmissor ?? '', chaveAcesso: n?.chaveAcesso ?? '', valorIbsCentavos: n?.valorIbsCentavos ?? null, valorCbsCentavos: n?.valorCbsCentavos ?? null, observacao: n?.observacao ?? '' });
  const [bruto, setBruto] = useState<number | null>(n?.valorBrutoCentavos ?? null);
  const [mexeu, setMexeu] = useState(!!n?.valorBrutoCentavos);
  const [aloc, setAloc] = useState<Record<string, number | null>>(() => Object.fromEntries((n?.alocacoes ?? []).map((a) => [a.escopo.id, a.valorCentavos])));
  const [ret, setRet] = useState<Retencao[]>(() => (n?.retencoes ?? []).map((r) => ({ ...r, k: novoId() })));
  const [motivo, setMotivo] = useState('');
  const escopos = useApi('faturamento.listar', { query: { clienteId: cliente?.id, porPagina: 100, situacao: n ? undefined : 'a_faturar,parcial,valor_nao_informado' } }, { ativo: !!cliente });
  const criar = useAcao('notas.criar', { sucesso: 'Nota registrada' });
  const salvar = useAcao('notas.atualizar', { sucesso: 'Nota salva', aoDescartar });
  const linhas = [...(n?.alocacoes ?? []).filter((a) => !escopos.data?.itens.some((e) => e.escopo.id === a.escopo.id)).map((a) => ({ id: a.escopo.id, codigo: a.escopo.codigo, servico: '', saldo: null as number | null })), ...(escopos.data?.itens ?? []).map((e) => ({ id: e.escopo.id, codigo: e.escopo.codigo, servico: e.servico.nome, saldo: e.saldoCentavos }))];
  const soma = (a: typeof aloc) => Object.values(a).reduce<number>((s, v) => s + (v ?? 0), 0);
  /** Enquanto ninguém digita o valor da nota, ele acompanha a soma dos escopos. */
  const mudaAloc = (a: typeof aloc) => { setAloc(a); if (!mexeu) setBruto(soma(a) || null); };
  useEffect(() => { const e = escopos.data?.itens.find((x) => x.escopo.id === escopoInicial); if (e && !n) setAloc((a) => { if (escopoInicial! in a) return a; const x = { ...a, [escopoInicial!]: e.saldoCentavos }; setBruto(soma(x) || null); return x; }); }, [escopos.data, escopoInicial, n]);
  const falta = (bruto ?? 0) - soma(aloc);
  const enviar = async () => {
    const corpo = { ...f, clienteId: cliente?.id ?? '', valorBrutoCentavos: bruto as number, alocacoes: Object.entries(aloc).map(([escopoId, v]) => ({ escopoId, valorCentavos: v as number })), retencoes: ret.map(({ k: _, ...r }) => ({ ...r, valorCentavos: r.valorCentavos as number })) };
    const r = n ? await salvar.enviar({ params: { id: n.id }, corpo: { ...corpo, versao: n.versao, motivo } }) : await criar.enviar({ corpo });
    if (r) void ir(`/notas/${r.id}`, { replace: true });
  };
  return (
    <Formulario erros={n ? salvar.erros : criar.erros} aoEnviar={() => void enviar()}>
      <Secao titulo="Nota"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <BuscaOpcao className="sm:col-span-2" rotulo="Cliente" obrigatorio nome="clienteId" valor={cliente} buscar={buscarClientes} aoMudar={(c) => { setCliente(c); setAloc({}); }} /><Selecao rotulo="Tipo" nome="tipo" valor={f.tipo} opcoes={opcoes(ROTULO_TIPO_NOTA)} aoMudar={(tipo) => setF({ ...f, tipo })} /><Texto rotulo="Data de emissão" obrigatorio tipo="date" nome="dataEmissao" maximo={hojeSP()} valor={f.dataEmissao} aoMudar={(dataEmissao) => setF({ ...f, dataEmissao })} />
        <Texto rotulo="Número" obrigatorio nome="numero" max={30} valor={f.numero} aoMudar={(numero) => setF({ ...f, numero })} /><Texto rotulo="Série" nome="serie" max={10} valor={f.serie} aoMudar={(serie) => setF({ ...f, serie })} /><Texto rotulo="CNPJ de quem emitiu" obrigatorio nome="emitenteCnpj" max={18} valor={f.emitenteCnpj} aoMudar={(emitenteCnpj) => setF({ ...f, emitenteCnpj })} />
        <Dinheiro rotulo="Valor bruto da nota" obrigatorio nome="valorBrutoCentavos" valor={bruto} aoMudar={(v) => { setBruto(v); setMexeu(v != null); }} />
      </div></Secao>
      <Secao titulo="Escopos desta nota" sub="Divida o valor da nota entre os escopos que ela cobre.">
        {!cliente ? <p className="text-tinta2">Escolha o cliente para ver os escopos com saldo.</p> : <Consulta q={escopos} linhas={2}>{() => linhas.length ? <ul>{linhas.map((e) => { const on = e.id in aloc; return (
          <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-linha py-2 first:border-0"><div className="min-w-0 flex-1 basis-56"><Marcar rotulo={<><b>{e.codigo}</b> {e.servico}</>} ajuda={e.saldo == null ? 'Saldo não calculado' : `Saldo ${formatarReais(e.saldo)}`} valor={on} aoMudar={(v) => { const { [e.id]: _, ...r } = aloc; mudaAloc(v ? { ...r, [e.id]: mexeu ? Math.max(0, Math.min(e.saldo ?? falta, falta)) : e.saldo } : r); }} /></div>
            {on && <Dinheiro className="w-44" rotulo={`Valor de ${e.codigo}`} semRotulo nome={`alocacoes.${Object.keys(aloc).indexOf(e.id)}.valorCentavos`} valor={aloc[e.id]} aoMudar={(v) => mudaAloc({ ...aloc, [e.id]: v })} />}</li>); })}</ul> : <Vazio titulo="Nenhum escopo com saldo para este cliente">O escopo precisa ter sido enviado pelo Suporte à Controladoria.</Vazio>}</Consulta>}
        {bruto != null && Object.keys(aloc).length > 0 && falta !== 0 && <p role="status" className="mt-3 font-semibold text-vermelho">{falta > 0 ? `Falta distribuir ${formatarReais(falta)}` : `Passou ${formatarReais(-falta)} do valor da nota`}</p>}
      </Secao>
      <details className="rounded-[6px] border border-linha bg-folha" open={ret.length > 0 || undefined}><summary className="flex min-h-12 items-center px-4 font-semibold lg:px-5">Retenções, chave e outros dados</summary><div className="grid gap-5 border-t border-linha p-4 lg:p-5">
        <Linhas titulo="Retenções" itens={ret} chave={(r) => r.k} aoMudar={setRet} textoNovo="Incluir retenção" novo={(): Retencao => ({ k: novoId(), tributo: 'iss', descricao: null, baseCentavos: bruto, aliquotaBp: null, valorCentavos: null })}>{(r, m, i) => <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Selecao rotulo="Tributo" valor={r.tributo} opcoes={opcoes(ROTULO_TRIBUTO)} aoMudar={(tributo) => m({ tributo })} /><Dinheiro rotulo="Base" nome={`retencoes.${i}.baseCentavos`} valor={r.baseCentavos} aoMudar={(baseCentavos) => m({ baseCentavos })} /><Numero rotulo="Alíquota" escala={100} sufixo="%" nome={`retencoes.${i}.aliquotaBp`} valor={r.aliquotaBp} aoMudar={(aliquotaBp) => m({ aliquotaBp })} /><Dinheiro rotulo="Valor retido" nome={`retencoes.${i}.valorCentavos`} valor={r.valorCentavos} aoMudar={(valorCentavos) => m({ valorCentavos })} />{r.tributo === 'outro' && <Texto className="col-span-2" rotulo="Qual tributo?" max={60} valor={r.descricao} aoMudar={(v) => m({ descricao: v || null })} />}</div>}</Linhas>
        <p className="text-tinta2">Copie os valores da nota. O sistema não calcula tributos.</p>
        <div className="grid gap-4 sm:grid-cols-2"><Texto rotulo="Município emissor" nome="municipioEmissor" max={120} valor={f.municipioEmissor} aoMudar={(municipioEmissor) => setF({ ...f, municipioEmissor })} /><Texto rotulo="Chave de acesso" nome="chaveAcesso" max={100} valor={f.chaveAcesso} aoMudar={(chaveAcesso) => setF({ ...f, chaveAcesso })} /><Dinheiro rotulo="IBS" nome="valorIbsCentavos" valor={f.valorIbsCentavos} aoMudar={(valorIbsCentavos) => setF({ ...f, valorIbsCentavos })} /><Dinheiro rotulo="CBS" nome="valorCbsCentavos" valor={f.valorCbsCentavos} aoMudar={(valorCbsCentavos) => setF({ ...f, valorCbsCentavos })} /><Texto className="sm:col-span-2" rotulo="Observação" nome="observacao" linhas={2} max={1000} valor={f.observacao} aoMudar={(observacao) => setF({ ...f, observacao })} /></div></div></details>
      {n && <Secao titulo="Por que está mudando?"><Texto rotulo="Motivo" obrigatorio nome="motivo" linhas={2} max={500} valor={motivo} aoMudar={setMotivo} /></Secao>}
      <BarraSalvar enviando={criar.enviando || salvar.enviando} texto={n ? 'Salvar nota' : 'Registrar nota'} aoVoltar={() => void ir(-1)} />
    </Formulario>
  );
}
export function NovaNota() {
  const [b] = useSearchParams();
  const clienteId = b.get('cliente');
  const conf = useApi('configuracao.obter');
  const c = useApi('clientes.obter', { params: { id: clienteId ?? '' } }, { ativo: !!clienteId });
  return <Pagina><Cabecalho titulo="Registrar nota" sub="Digite os dados da nota já emitida." voltar={{ para: '/faturamento', texto: 'A faturar' }} /><Consulta q={conf}>{(x) => clienteId ? <Consulta q={c}>{(y) => <EditorNota emitente={x.empresa.cnpj ?? ''} clienteInicial={{ id: y.id, nome: y.nomeFantasia ?? y.razaoSocial }} escopoInicial={b.get('escopo') ?? undefined} />}</Consulta> : <EditorNota emitente={x.empresa.cnpj ?? ''} />}</Consulta></Pagina>;
}
export function EditarNota() {
  const { id = '' } = useParams();
  const q = useApi('notas.obter', { params: { id } });
  const [vez, setVez] = useState(0);
  return <Consulta q={q}>{(n) => <Pagina><Cabecalho titulo={`Editar nota ${n.numero}`} voltar={{ para: `/notas/${id}`, texto: 'Voltar à nota' }} /><EditorNota key={vez} n={n} emitente="" aoDescartar={() => setVez(vez + 1)} /></Pagina>}</Consulta>;
}
export function VerNota() {
  const { id = '' } = useParams();
  const altera = usePode()('notas:alterar');
  const { perguntar } = useDialogos();
  const q = useApi('notas.obter', { params: { id } });
  const cancelar = useAcao('notas.cancelar', { sucesso: 'Nota cancelada. O saldo voltou para os escopos' });
  const [anexar, setAnexar] = useState(false);
  return <Consulta q={q}>{(n) => (
    <Pagina>
      <Cabecalho titulo={`Nota ${n.numero}`} selo={<><Selo tom={TOM_NOTA[n.status]}>{ROTULO_STATUS_NOTA[n.status]}</Selo>{n.importada && <Selo>Importada da planilha</Selo>}</>} sub={<Elo para={`/clientes/${n.cliente.id}`}>{n.cliente.nome}</Elo>} voltar={{ para: '/notas', texto: 'Notas' }} acoes={<>
        {n.anexo && <BotaoArquivo rota="anexos.baixar" params={{ id: n.anexo.id }} icone="documento">Abrir PDF</BotaoArquivo>}
        {altera && n.status === 'valida' && <><Botao icone="anexo" onClick={() => setAnexar(true)}>{n.anexo ? 'Trocar PDF' : 'Anexar PDF'}</Botao><BotaoLink para={`/notas/${id}/editar`} icone="editar">Editar</BotaoLink></>}</>} />
      <ListaAvisos avisos={n.avisos} />
      {n.cancelamento && <Recado tom="vermelho" titulo={`Cancelada em ${formatarData(n.cancelamento.em)} por ${n.cancelamento.autor}`}>{n.cancelamento.motivo}{n.notaSubstituta && <> Substituída pela <Elo para={`/notas/${n.notaSubstituta.id}`}>nota {n.notaSubstituta.numero}</Elo>.</>}</Recado>}
      {altera && n.valorBrutoCentavos === null && <Recado tom="amarelo" titulo="Nota importada sem valor">Edite a nota e informe o valor para o saldo dos escopos ser calculado.</Recado>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Secao titulo="Dados"><Dados colunas={2} itens={[['Tipo', ROTULO_TIPO_NOTA[n.tipo]], ['Série', n.serie], ['Emissão', formatarData(n.dataEmissao)], ...(n.emitenteCnpj !== undefined ? [['Emitida por', formatarCpfCnpj(n.emitenteCnpj)], ['Município emissor', n.municipioEmissor], ['Chave de acesso', n.chaveAcesso], ['Observação', n.observacao]] as [string, string | null][] : [])]} /></Secao>
        <Secao titulo={n.valorBrutoCentavos !== undefined ? 'Valores' : 'Escopos'}>
          {n.alocacoes ? <ul>{n.alocacoes.map((a) => <li key={a.escopo.id} className="flex justify-between gap-3 border-t border-linha py-2 first:border-0"><Elo para={`/escopos/${a.escopo.id}`}>{a.escopo.codigo}</Elo><Reais c={a.valorCentavos} /></li>)}</ul> : <p>{n.escopos.map((e) => e.codigo).join(', ')}</p>}
          {n.valorBrutoCentavos !== undefined && <dl className="mt-3 grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 border-t-2 border-tinta pt-3 [&_dd]:text-right"><dt className="font-bold">Valor bruto</dt><dd className="font-bold"><Reais c={n.valorBrutoCentavos} /></dd>{n.retencoes?.map((r, i) => <div key={i} className="contents"><dt className="text-tinta2">{r.tributo === 'outro' ? (r.descricao ?? 'Outro') : ROTULO_TRIBUTO[r.tributo]}{r.aliquotaBp != null && ` (${formatarBp(r.aliquotaBp)})`}</dt><dd>− {formatarReais(r.valorCentavos)}</dd></div>)}{!!n.retencoes?.length && <><dt className="font-semibold">Líquido</dt><dd className="font-semibold"><Reais c={n.liquidoCentavos} /></dd></>}{n.valorIbsCentavos != null && <><dt className="text-tinta2">IBS informado</dt><dd>{formatarReais(n.valorIbsCentavos)}</dd></>}{n.valorCbsCentavos != null && <><dt className="text-tinta2">CBS informada</dt><dd>{formatarReais(n.valorCbsCentavos)}</dd></>}</dl>}</Secao>
      </div>
      {altera && n.status === 'valida' && <div className="border-t border-linha pt-4"><Botao carregando={cancelar.enviando} onClick={() => void perguntar({ titulo: `Cancelar a nota ${n.numero}?`, texto: 'Cancele antes no sistema emissor. Aqui só registramos, e o saldo volta para os escopos.', acao: 'Cancelar nota', perigo: true, motivo: 'obrigatorio', data: { rotulo: 'Cancelada em', min: n.dataEmissao } }).then((r) => r && cancelar.enviar({ params: { id }, corpo: { versao: n.versao, data: r.data, motivo: r.motivo! } }))}>Cancelar nota</Botao></div>}
      {anexar && <AnexarNota id={id} fechar={() => setAnexar(false)} />}
    </Pagina>)}</Consulta>;
}
function AnexarNota({ id, fechar }: { id: string; fechar: () => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const a = useAcao('notas.anexar', { sucesso: 'PDF anexado' });
  return <Dialogo aberto titulo="Anexar PDF da nota" aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => { if (arquivo) void a.enviar({ params: { id }, arquivos: { arquivo } }).then((r) => r && fechar()); }}><CampoArquivo rotulo="Arquivo PDF" tipos="application/pdf" maxMB={25} valor={arquivo} aoMudar={setArquivo} /><Botao type="submit" tom="principal" disabled={!arquivo} carregando={a.enviando}>Anexar</Botao></Formulario></Dialogo>;
}

/* ---------- Despesas ---------- */
const TOM_DESPESA = { pendente: 'amarelo', aprovada: 'verde', recusada: 'vermelho' } as const;
export function Despesas() {
  const pode = usePode();
  const decide = pode('custos:alterar');
  const { perguntar } = useDialogos();
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros({ situacao: '', profissionalId: '', de: '', ate: '' });
  const query = { situacao: f.situacao || undefined, profissionalId: f.profissionalId || undefined, de: f.de || undefined, ate: f.ate || undefined };
  const q = useApi('despesas.listar', { query: { ...query, pagina } }, { manter: true });
  const equipe = useApi('profissionais.listar', { query: {} });
  const aprovar = useAcao('despesas.aprovar', { sucesso: 'Despesa aprovada' });
  const recusar = useAcao('despesas.recusar', { sucesso: 'Despesa recusada' });
  const sub = (d: DespesaLista) => [d.descricao, d.fornecedor, d.documentoNumero && `documento ${d.documentoNumero}`].filter(Boolean).join(', ');
  return (
    <Pagina>
      <Cabecalho titulo="Despesas de campo" sub="Lançadas pelos técnicos nos atendimentos." />
      <Filtros ativos={ativos} limpar={limpar} total={q.data?.total} nomes={['despesa', 'despesas']} csv={{ rota: 'despesas.csv', query }}>
        <Selecao rotulo="Situação" vazio="Todas" valor={f.situacao} opcoes={opcoes(ROTULO_SITUACAO_DESPESA)} aoMudar={(situacao) => muda({ situacao })} /><Selecao rotulo="Profissional" vazio="Todos" valor={f.profissionalId} opcoes={(equipe.data ?? []).map((p) => [p.id, p.nome] as const)} aoMudar={(profissionalId) => muda({ profissionalId })} /><Texto rotulo="Desde" tipo="date" valor={f.de} aoMudar={(de) => muda({ de })} /><Texto rotulo="Até" tipo="date" valor={f.ate} aoMudar={(ate) => muda({ ate })} />
      </Filtros>
      <ListaPaginada q={q} irPara={irPara} filtrando={ativos > 0} limpar={limpar} vazio={<Vazio titulo="Nenhuma despesa lançada" />}>{(itens) => (
        <Lista rotulo="Despesas" itens={itens} chave={(d) => d.id} para={(d) => `/atendimentos/${d.atendimentoId}?aba=horas`} acoes={(d) => <>
          {d.comprovanteId && <BotaoArquivo rota="anexos.baixar" params={{ id: d.comprovanteId }} tom="discreto" icone="anexo">Comprovante</BotaoArquivo>}
          {decide && d.situacao !== 'recusada' && <Botao aria-label={`Recusar despesa de ${d.profissional.nome}`} onClick={() => void perguntar({ titulo: 'Recusar a despesa?', texto: `${ROTULO_CATEGORIA_DESPESA[d.categoria]} de ${formatarReais(d.valorDespesaCentavos)}, ${d.profissional.nome}. O técnico verá o motivo.`, acao: 'Recusar', motivo: 'obrigatorio' }).then((r) => r && recusar.enviar({ params: { id: d.id }, corpo: { motivo: r.motivo! } }))}>Recusar</Botao>}
          {decide && d.situacao !== 'aprovada' && <Botao tom="principal" aria-label={`Aprovar despesa de ${d.profissional.nome}`} onClick={() => void aprovar.enviar({ params: { id: d.id } })}>Aprovar</Botao>}</>} colunas={[
            { titulo: 'OS', ver: (d) => d.os.numero }, { titulo: 'Data', ver: (d) => formatarData(d.data) }, { titulo: 'Profissional', ver: (d) => d.profissional.nome },
            { titulo: 'Tipo', cartao: 'titulo', ver: (d) => <div className="min-w-44">{ROTULO_CATEGORIA_DESPESA[d.categoria]}{sub(d) && <span className="block text-[0.875rem] font-normal text-tinta2">{sub(d)}</span>}{!d.comprovanteId && <span className="block text-[0.875rem] font-normal text-amarelo">Sem comprovante: {d.justificativaSemComprovante}</span>}</div> },
            { titulo: 'Quem pagou', larga: true, ver: (d) => ROTULO_FORMA_PAGAMENTO[d.formaPagamento] }, { titulo: 'Valor', direita: true, ver: (d) => <b className="whitespace-nowrap">{formatarReais(d.valorDespesaCentavos)}</b> },
            { titulo: 'Situação', cartao: 'canto', ver: (d) => <><Selo tom={TOM_DESPESA[d.situacao]}>{ROTULO_SITUACAO_DESPESA[d.situacao]}</Selo>{d.motivoRecusa && <span className="block text-[0.875rem] text-tinta2">{d.motivoRecusa}</span>}</> },
          ]} />)}</ListaPaginada>
    </Pagina>
  );
}
