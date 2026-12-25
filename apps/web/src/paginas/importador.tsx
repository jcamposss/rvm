import { formatarDataHora, type GrupoUnificacao, hojeSP, type Importacao, type ImportacaoDetalhe, type LinhaImportacao, type MapaImportacao, TIPO_XLSX } from '@rrvm/shared';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { formatarNumero, juntar, plural } from '../nucleo/util.ts';
import { Abas, Botao, Cabecalho, Consulta, Pagina, Recado, Secao, Selo, type Tom, Vazio } from '../ui/basicos.tsx';
import { CampoArquivo, Formulario, Marcar, Selecao, Texto } from '../ui/campos.tsx';
import { useDialogos } from '../ui/dialogos.tsx';
import { Filtros, Lista, ListaPaginada } from '../ui/lista.tsx';

const MAPAS: [MapaImportacao, string][] = [['comercial', 'Mapa Comercial'], ['planejamento', 'Mapa do Planejamento'], ['suporte', 'Mapa do Suporte ao Cliente'], ['controladoria', 'Mapa da Controladoria']];
const NOME_MAPA = Object.fromEntries(MAPAS) as Record<MapaImportacao, string>;
const ESTADO: Record<Importacao['estado'], [string, Tom]> = { simulando: ['Lendo as planilhas', 'azul'], simulada: ['Pronta para conferir', 'amarelo'], gravando: ['Gravando', 'azul'], confirmada: ['Importada', 'verde'], descartada: ['Descartada', 'neutro'], falhou: ['Falhou', 'vermelho'] };
const SITUACAO: Record<LinhaImportacao['situacao'], [string, Tom]> = { criado: ['Novo', 'verde'], atualizado: ['Atualizado', 'azul'], ignorado: ['Sem mudança', 'neutro'], revisar: ['Não será gravada', 'vermelho'] };
const TIPO: Record<GrupoUnificacao['tipo'], string> = { cliente: 'Clientes', profissional: 'Técnicos', responsavel_suporte: 'Responsáveis do Suporte' };

export function Importacoes() {
  const ir = useNavigate();
  const q = useApi('importacoes.listar');
  const [ano, setAno] = useState(hojeSP().slice(0, 4));
  const [arq, setArq] = useState<Partial<Record<MapaImportacao, File | null>>>({});
  const a = useAcao('importacoes.simular');
  const arquivos = Object.fromEntries(Object.entries(arq).filter(([, f]) => f)) as Record<string, File>;
  const enviar = async () => { const r = await a.enviar({ corpo: { ano: Number(ano) }, arquivos }); if (r) void ir(`/importacoes/${r.id}`); };
  return (
    <Pagina>
      <Cabecalho titulo="Importar planilhas" sub="Traz os Mapas de Execução. Primeiro uma simulação: nada é gravado até você confirmar." />
      <div className="grid gap-8 xl:grid-cols-2">
        <Secao titulo="Nova importação"><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void enviar()}>
          <Selecao className="max-w-40" rotulo="Ano dos mapas" nome="ano" valor={ano} opcoes={['2025', '2026', '2027'].map((x) => [x, x] as const)} aoMudar={setAno} />
          {MAPAS.map(([m, t]) => <CampoArquivo key={m} rotulo={t} nome={m} tipos={`.xlsx,${TIPO_XLSX}`} maxMB={25} valor={arq[m] ?? null} aoMudar={(f) => setArq({ ...arq, [m]: f })} />)}
          <p className="text-tinta2">Envie os quatro juntos se puder. As linhas são ligadas pelo código do escopo, nunca pela posição.</p>
          <Botao type="submit" tom="principal" disabled={!Object.keys(arquivos).length} carregando={a.enviando}>Simular importação</Botao></Formulario></Secao>
        <Secao titulo="Importações anteriores" semFolha><Consulta q={q}>{(l) => l.length ? <Lista rotulo="Importações" itens={l} chave={(i) => i.id} para={(i) => `/importacoes/${i.id}`} colunas={[{ titulo: 'Quando', cartao: 'titulo', ver: (i) => formatarDataHora(i.criadaEm) }, { titulo: 'Ano', ver: (i) => i.ano }, { titulo: 'Por', ver: (i) => i.autor }, { titulo: 'Novos', direita: true, ver: (i) => formatarNumero(i.resumo.criados) }, { titulo: 'Situação', cartao: 'canto', ver: (i) => <Selo tom={ESTADO[i.estado][1]}>{ESTADO[i.estado][0]}</Selo> }]} /> : <Vazio titulo="Nenhuma importação ainda" />}</Consulta></Secao>
      </div>
    </Pagina>
  );
}
export function VerImportacao() {
  const { id = '' } = useParams();
  const [ritmo, setRitmo] = useState<number | false>(2000);
  const q = useApi('importacoes.obter', { params: { id } }, { intervalo: ritmo });
  const andando = q.data ? ['simulando', 'gravando'].includes(q.data.estado) : true;
  if ((ritmo === 2000) !== andando) setRitmo(andando ? 2000 : false);
  const { perguntar } = useDialogos();
  const { f, muda } = useFiltros({ aba: 'nomes' });
  const confirmar = useAcao('importacoes.confirmar', { sucesso: 'Gravando os dados' });
  const descartar = useAcao('importacoes.descartar', { sucesso: 'Importação descartada' });
  return <Consulta q={q}>{(i) => { const faltam = i.unificacoes.filter((g) => g.aceito == null).length; const p = { params: { id } }; return (
    <Pagina>
      <Cabecalho titulo={`Importação de ${i.ano}`} voltar={{ para: '/importacoes', texto: 'Importar planilhas' }} selo={<Selo tom={ESTADO[i.estado][1]}>{ESTADO[i.estado][0]}</Selo>} sub={`${i.autor}, ${formatarDataHora(i.criadaEm)}. ${i.arquivos.map((x) => `${NOME_MAPA[x.mapa]}: ${plural(x.linhas, 'linha', 'linhas')}`).join(', ')}`} acoes={i.estado === 'simulada' && <>
        <Botao carregando={descartar.enviando} onClick={() => void perguntar({ titulo: 'Descartar esta simulação?', texto: 'Nada foi gravado. Você pode enviar as planilhas de novo quando quiser.', acao: 'Descartar', perigo: true }).then((r) => r && descartar.enviar(p))}>Descartar</Botao>
        <Botao tom="principal" disabled={faltam > 0} carregando={confirmar.enviando} onClick={() => void perguntar({ titulo: 'Gravar no sistema?', texto: `${plural(i.resumo.criados, 'registro novo', 'registros novos')} e ${plural(i.resumo.atualizados, 'atualizado', 'atualizados')}. ${i.resumo.revisar ? `${plural(i.resumo.revisar, 'linha fica', 'linhas ficam')} de fora para revisão.` : ''} Importar de novo o mesmo arquivo não duplica.`, acao: 'Gravar' }).then((r) => r && confirmar.enviar(p))}>Gravar no sistema</Botao></>} />
      {andando && <Recado titulo={i.estado === 'gravando' ? 'Gravando os dados…' : 'Lendo as planilhas…'}>Pode levar alguns minutos. Esta tela se atualiza sozinha.</Recado>}
      {i.erro && <Recado tom="vermelho" titulo="Não foi possível importar">{i.erro}</Recado>}
      {i.estado === 'confirmada' && <Recado tom="verde" titulo={`Importada em ${formatarDataHora(i.confirmadaEm)}`} />}
      {faltam > 0 && i.estado === 'simulada' && <Recado tom="amarelo" titulo={`${plural(faltam, 'nome para decidir', 'nomes para decidir')}`}>Diga se as grafias parecidas são a mesma pessoa ou empresa. Depois disso dá para gravar.</Recado>}
      {!andando && i.estado !== 'falhou' && <>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">{([['Novos', i.resumo.criados], ['Atualizados', i.resumo.atualizados], ['Sem mudança', i.resumo.ignorados], ['Para revisar', i.resumo.revisar], ['Avisos', i.resumo.problemas]] as const).map(([t, n]) => <div key={t} className="border-l-4 border-marca pl-3"><dt className="text-tinta2">{t}</dt><dd className="condensado text-2xl font-bold">{formatarNumero(n)}</dd></div>)}</dl>
        <Abas rotulo="Partes da importação" atual={f.aba as 'nomes'} aoMudar={(aba) => muda({ aba })} abas={[{ id: 'nomes', texto: 'Nomes parecidos', conta: i.unificacoes.length }, { id: 'linhas', texto: 'Linhas' } as unknown as { id: 'nomes'; texto: string }]} />
        {f.aba === 'nomes' ? <Unificacoes i={i} /> : <LinhasImportadas id={id} />}</>}
    </Pagina>); }}</Consulta>;
}
function Unificacoes({ i }: { i: ImportacaoDetalhe }) {
  const [so, setSo] = useState(true);
  const aberta = i.estado === 'simulada';
  const a = useAcao('importacoes.unificar', { sucesso: 'Nomes atualizados' });
  const lista = i.unificacoes.filter((g) => !aberta || !so || g.aceito == null);
  const pendentes = i.unificacoes.filter((g) => g.aceito == null);
  const corpo = (g: GrupoUnificacao, aceito: boolean, nome = g.nomeSugerido, grafias = g.grafias) => ({ id: g.id, aceito, nome, destinoId: g.destino?.id ?? null, grafias });
  if (!i.unificacoes.length) return <Vazio titulo="Nenhum nome parecido" />;
  return (
    <div className="grid gap-5">
      {aberta && <div className="flex flex-wrap items-center justify-between gap-3"><Marcar rotulo="Só os que faltam decidir" valor={so} aoMudar={setSo} />{pendentes.length > 1 && <Botao carregando={a.enviando} onClick={() => void a.enviar({ params: { id: i.id }, corpo: { grupos: pendentes.map((g) => corpo(g, true)) } })}>Aceitar as {pendentes.length} sugestões</Botao>}</div>}
      {lista.length === 0 && <Vazio titulo="Todos os nomes foram decididos" />}
      {(Object.keys(TIPO) as GrupoUnificacao['tipo'][]).map((t) => { const l = lista.filter((g) => g.tipo === t); return l.length ? <Secao key={t} titulo={TIPO[t]} semFolha><ul className="grid gap-2.5 lg:grid-cols-2">{l.map((g) => <Grupo key={g.id} g={g} aberta={aberta} enviando={a.enviando} decidir={(aceito, nome, grafias) => void a.enviar({ params: { id: i.id }, corpo: { grupos: [corpo(g, aceito, nome, grafias)] } })} />)}</ul></Secao> : null; })}
    </div>
  );
}
function Grupo({ g, aberta, enviando, decidir }: { g: GrupoUnificacao; aberta: boolean; enviando: boolean; decidir: (aceito: boolean, nome: string, grafias: string[]) => void }) {
  const [nome, setNome] = useState(g.nomeSugerido);
  const [grafias, setGrafias] = useState(g.grafias);
  return (
    <li className={juntar('grid content-start gap-3 rounded-[6px] border bg-folha p-4', g.aceito == null ? 'border-controle' : 'border-linha')}>
      <fieldset disabled={!aberta}><legend className="mb-1 text-tinta2">Aparecem nas planilhas como</legend>{g.grafias.map((x) => <Marcar key={x} rotulo={`"${x}"`} valor={grafias.includes(x)} aoMudar={(v) => setGrafias(v ? [...grafias, x] : grafias.filter((y) => y !== x))} />)}</fieldset>
      {g.destino ? <p>Será ligado ao cadastro <b>{g.destino.nome}</b>.</p> : <Texto rotulo="Cadastrar como" desligado={!aberta} max={200} valor={nome} aoMudar={setNome} />}
      <div className="flex flex-wrap items-center gap-2">{aberta ? <><Botao tom="principal" disabled={enviando || !grafias.length || !nome.trim()} onClick={() => decidir(true, nome, grafias)}>São a mesma</Botao><Botao disabled={enviando} onClick={() => decidir(false, nome, g.grafias)}>Manter separados</Botao></> : null}{g.aceito != null && <Selo tom={g.aceito ? 'verde' : 'neutro'}>{g.aceito ? 'Unificados' : 'Separados'}</Selo>}</div>
    </li>
  );
}
function LinhasImportadas({ id }: { id: string }) {
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros({ aba: 'linhas', q: '', situacao: '', comProblema: 'true' });
  const q = useApi('importacoes.linhas', { params: { id }, query: { q: f.q || undefined, situacao: (f.situacao || undefined) as LinhaImportacao['situacao'] | undefined, comProblema: f.comProblema === 'true' ? true : undefined, pagina, porPagina: 50 } }, { manter: true });
  return <div className="grid gap-4"><Filtros q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Código do escopo" ativos={ativos} limpar={limpar} total={q.data?.total} nomes={['linha', 'linhas']}><Selecao rotulo="Resultado" vazio="Todos" valor={f.situacao} opcoes={(Object.keys(SITUACAO) as LinhaImportacao['situacao'][]).map((s) => [s, SITUACAO[s][0]] as const)} aoMudar={(situacao) => muda({ situacao })} /><Marcar rotulo="Só com aviso" valor={f.comProblema === 'true'} aoMudar={(v) => muda({ comProblema: v ? 'true' : 'nao' })} /></Filtros>
    <ListaPaginada q={q} irPara={irPara} filtrando limpar={limpar} vazio={null}>{(itens) => <Lista rotulo="Linhas" itens={itens} chave={(l) => `${l.mapa}${l.linha}`} colunas={[{ titulo: 'Código', cartao: 'titulo', ver: (l) => <b>{l.codigo ?? 'Sem código'}</b> }, { titulo: 'Planilha', ver: (l) => `${NOME_MAPA[l.mapa]}, linha ${l.linha}` }, { titulo: 'Avisos', ver: (l) => (l.problemas.length ? <ul>{l.problemas.map((p, i) => <li key={i}>{p.mensagem}</li>)}</ul> : '') }, { titulo: 'Resultado', cartao: 'canto', ver: (l) => <Selo tom={SITUACAO[l.situacao][1]}>{SITUACAO[l.situacao][0]}</Selo> }]} />}</ListaPaginada></div>;
}
