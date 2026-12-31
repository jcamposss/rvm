import {
  acoesPossiveis, calcularProposta, type Desconto, type EstadoProposta, formatarData, formatarDataHora, formatarReais, hojeSP, MAQUINA_PROPOSTA, mesDe, type Natureza, previstoPelaQuantidade, type Proposta, type PropostaCalculada, type Quantidades, retiradasDoEscopo,
  ROTULO_ESTADO_PROPOSTA, ROTULO_NATUREZA, ROTULO_TIPO_PROPOSTA, type Servico, somaDocumentos, somarMeses, tecnicoPelaQuantidade, textoRetiradas, type TipoProposta,
} from '@rrvm/shared';
import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { formatarMes, formatarQuantidade, novoId, opcoes, plural } from '../nucleo/util.ts';
import { Botao, BotaoLink, Cabecalho, Consulta, Dados, Elo, ListaAvisos, Pagina, Recado, Secao, Vazio } from '../ui/basicos.tsx';
import { buscarClientes } from '../ui/buscas.ts';
import { BarraSalvar, BuscaOpcao, CampoDesconto, Dinheiro, Formulario, Linhas, Numero, type OpcaoBusca, Selecao, Texto } from '../ui/campos.tsx';
import { Dialogo, useDialogos } from '../ui/dialogos.tsx';
import { CamposQuantidades, SeloProposta, textoQuantidades } from '../ui/dominio.tsx';
import { EscolherEquipamentos, resumoEquipamentos } from '../ui/equipamentos.tsx';
import { Filtros, Lista, ListaPaginada } from '../ui/lista.tsx';
import { abrirTecnico, EditorTecnico, fecharTecnico, type FormTecnico, QuadroTecnico } from '../ui/modelo.tsx';

const lista = { para: '/propostas', texto: 'Propostas' };
export function Propostas() {
  const pode = usePode();
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros({ q: '', estado: '', tipo: '', vencida: '', de: '', ate: '', clienteId: '', ordenar: 'numero', direcao: 'desc' });
  const query = { q: f.q || undefined, estado: f.estado || undefined, tipo: (f.tipo || undefined) as TipoProposta | undefined, vencida: f.vencida || undefined, de: f.de || undefined, ate: f.ate || undefined, clienteId: f.clienteId || undefined, ordenar: f.ordenar as 'numero', direcao: f.direcao as 'desc' };
  const q = useApi('propostas.listar', { query: { ...query, pagina } }, { manter: true });
  const nova = pode('precos:alterar') && <BotaoLink para="/propostas/nova" tom="principal" icone="mais">Nova proposta</BotaoLink>;
  return (
    <Pagina>
      <Cabecalho titulo="Propostas" acoes={nova} />
      <Filtros q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Número ou cliente" ativos={ativos} limpar={limpar} total={q.data?.total} nomes={['proposta', 'propostas']} csv={{ rota: 'propostas.csv', query }}>
        <Selecao rotulo="Situação" vazio="Todas" valor={f.vencida ? 'vencida' : f.estado} opcoes={[...opcoes(ROTULO_ESTADO_PROPOSTA), ['vencida', 'Vencida sem resposta']] as [EstadoProposta | 'vencida', string][]} aoMudar={(e) => muda(e === 'vencida' ? { estado: 'enviada', vencida: 'true' } : { estado: e, vencida: '' })} />
        <Selecao rotulo="Tipo" vazio="Todos" valor={f.tipo} opcoes={opcoes(ROTULO_TIPO_PROPOSTA)} aoMudar={(tipo) => muda({ tipo })} />
        <Texto rotulo="Criada desde" tipo="date" valor={f.de} aoMudar={(de) => muda({ de })} /><Texto rotulo="Criada até" tipo="date" valor={f.ate} aoMudar={(ate) => muda({ ate })} />
      </Filtros>
      <ListaPaginada q={q} irPara={irPara} filtrando={!!f.q || ativos > 0} limpar={limpar} vazio={<Vazio titulo="Nenhuma proposta ainda" acao={nova}>Uma proposta aprovada vira ordem de serviço e escopos automaticamente.</Vazio>}>{(itens) => (
        <Lista rotulo="Propostas" itens={itens} chave={(p) => p.id} para={(p) => `/propostas/${p.id}`} ordem={{ ordenar: f.ordenar, direcao: f.direcao, muda }} colunas={[
          { titulo: 'Número', ordem: 'numero', cartao: 'titulo', ver: (p) => `${p.numero}${p.revisao > 1 ? `, revisão ${p.revisao}` : ''}` },
          { titulo: 'Cliente', ordem: 'cliente', ver: (p) => <span className="font-medium">{p.cliente.nome}</span> },
          { titulo: 'Tipo', larga: true, ver: (p) => ROTULO_TIPO_PROPOSTA[p.tipo] }, { titulo: 'Itens', larga: true, direita: true, ver: (p) => p.qtdItens },
          { titulo: 'Validade', ordem: 'validade', ver: (p) => formatarData(p.validade) }, { titulo: 'Situação', cartao: 'canto', ver: (p) => <SeloProposta estado={p.estado} vencida={p.vencida} /> },
          { titulo: 'Total', direita: true, ver: (p) => <span className="font-semibold whitespace-nowrap">{formatarReais(p.totalCentavos)}</span> },
        ]} />)}</ListaPaginada>
    </Pagina>
  );
}

/** Subtotal, desconto e total aparecem sempre os três, mesmo sem desconto. */
function Totais({ t, meses }: { t: Pick<PropostaCalculada, 'subtotalCentavos' | 'descontoCentavos' | 'totalMensalCentavos' | 'totalCentavos'>; meses: number | null }) {
  return (
    <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-y-1.5 text-right [&_dd]:pl-6 [&_dt]:text-left">
      <dt className="text-tinta2">Subtotal</dt><dd>{formatarReais(t.subtotalCentavos)}</dd>
      <dt className="text-tinta2">Desconto</dt><dd>{t.descontoCentavos ? `− ${formatarReais(t.descontoCentavos)}` : formatarReais(0)}</dd>
      {meses != null && <><dt className="border-t border-linha pt-1.5">Total por mês</dt><dd className="border-t border-linha pt-1.5 font-semibold">{formatarReais(t.totalMensalCentavos)}</dd></>}
      <dt className="border-t-2 border-tinta pt-1.5 font-bold">Total{meses != null && ` de ${plural(meses, 'mês', 'meses')}`}</dt><dd className="condensado border-t-2 border-tinta pt-1 text-2xl leading-tight font-bold">{formatarReais(t.totalCentavos)}</dd>
    </dl>
  );
}

type Item = { k: string; id: string | null; servicoId: string; descricao: string; quantidadeMilesimos: number | null; unitarioCentavos: number | null; desconto: Desconto | null; natureza: Natureza; municipioExecucao: string; previsto: Quantidades | null; diasPlanejados: number | null; /** null = o do serviço. */ escopo: FormTecnico | null; motivoEscopo: string; equipamentoIds: string[] };
const novoItem = (): Item => ({ k: novoId(), id: null, servicoId: '', descricao: '', quantidadeMilesimos: 1000, unitarioCentavos: null, desconto: null, natureza: 'servico', municipioExecucao: '', previsto: null, diasPlanejados: null, escopo: null, motivoEscopo: '', equipamentoIds: [] });
/** O escopo do item: vem do serviço; ajustar vale só para esta proposta. */
function EscopoDoItem({ i, s, m, n }: { i: Item; s: Servico; m: (p: Partial<Item>) => void; n: number }) {
  const tecnico = i.escopo ? fecharTecnico(i.escopo) : s.modelo;
  const falta = textoRetiradas(retiradasDoEscopo(s.modelo, tecnico));
  return (
    <details open={!!i.escopo || undefined}><summary className="inline-flex min-h-11 items-center font-semibold text-elo lg:min-h-8">Escopo para o Planejamento e o técnico{i.escopo && ' (ajustado)'}</summary>
      <div className="grid gap-5 pt-2">
        {!i.escopo ? <>
          <QuadroTecnico m={tecnicoPelaQuantidade(s.modelo, i.quantidadeMilesimos ?? 1000)} />
          <div><Botao icone="editar" onClick={() => m({ escopo: abrirTecnico(s.modelo) })}>Ajustar só nesta proposta</Botao></div>
        </> : <>
          <EditorTecnico f={i.escopo} muda={(p) => m({ escopo: { ...i.escopo!, ...p } })} prefixo={`itens.${n}.escopo.`} porUnidade />
          {falta && <Recado tom="amarelo" titulo="Você tirou itens de segurança ou obrigatórios">Saiu {falta}.<div className="mt-3"><Texto rotulo="Por que saiu?" obrigatorio nome={`itens.${n}.motivoEscopo`} linhas={2} max={500} valor={i.motivoEscopo} aoMudar={(motivoEscopo) => m({ motivoEscopo })} ajuda="O Planejamento vê este motivo no histórico do escopo." /></div></Recado>}
          <div><Botao onClick={() => m({ escopo: null, motivoEscopo: '' })}>Voltar ao escopo do serviço</Botao></div>
        </>}
      </div></details>
  );
}
function Editor({ inicial: p, clienteInicial, aoDescartar }: { inicial?: Proposta; clienteInicial?: OpcaoBusca | null; aoDescartar?: () => void }) {
  const ir = useNavigate();
  const [cliente, setCliente] = useState<OpcaoBusca | null>(p ? p.cliente : (clienteInicial ?? null));
  const [f, setF] = useState({ contatoId: p?.contatoId ?? '', enderecoId: p?.enderecoId ?? '', tipo: (p?.tipo ?? 'SPOT') as TipoProposta, validade: p?.validade ?? '', mesInicial: p?.contrato?.mesInicial ?? somarMeses(mesDe(hojeSP()), 1), meses: (p?.contrato?.meses ?? 12) as number | null, observacao: p?.observacao ?? '', condicoes: p?.condicoes ?? '' });
  const [desconto, setDesconto] = useState<Desconto | null>(p?.desconto ?? null);
  const [itens, setItens] = useState<Item[]>(() => p?.itens.map((i) => ({ k: i.id, id: i.id, servicoId: i.servico.id, descricao: i.descricao ?? '', quantidadeMilesimos: i.quantidadeMilesimos, unitarioCentavos: i.unitarioCentavos, desconto: i.desconto, natureza: i.natureza, municipioExecucao: i.municipioExecucao ?? '', previsto: i.previsto, diasPlanejados: i.diasPlanejados, escopo: i.escopo && abrirTecnico(i.escopo), motivoEscopo: i.motivoEscopo ?? '', equipamentoIds: (i.equipamentos ?? []).map((e) => e.id) })) ?? [novoItem()]);
  const muda = (x: Partial<typeof f>) => setF((v) => ({ ...v, ...x }));
  const servicos = useApi('servicos.listar', { query: { ativo: true } });
  const dadosCliente = useApi('clientes.obter', { params: { id: cliente?.id ?? '' } }, { ativo: !!cliente });
  const criar = useAcao('propostas.criar', { sucesso: (r) => `Proposta ${r.numero} criada` });
  const salvar = useAcao('propostas.atualizar', { sucesso: 'Proposta salva', aoDescartar });
  const meses = f.tipo === 'CONTRATO' ? (f.meses ?? 1) : 1;
  const conta = useMemo(() => {
    const l = itens.map((i) => ({ quantidadeMilesimos: i.quantidadeMilesimos ?? 0, unitarioCentavos: i.unitarioCentavos ?? 0, desconto: i.desconto }));
    try { return { t: calcularProposta(l, desconto, meses), erro: null }; } catch (e) { return { t: calcularProposta(l.map((i) => ({ ...i, desconto: null })), null, meses), erro: e instanceof Error ? e.message : 'Desconto maior que o valor' }; }
  }, [itens, desconto, meses]);
  const opcoesServico = (servicos.data ?? []).map((s) => [s.id, s.nome] as const);
  const enviar = async () => {
    if (conta.erro) return;
    const { mesInicial, meses: n, ...r } = f;
    const corpo = { ...r, contatoId: f.contatoId || null, enderecoId: f.enderecoId || null, validade: f.validade || null, clienteId: cliente?.id ?? '', contrato: f.tipo === 'CONTRATO' ? { mesInicial, meses: n ?? 0 } : null, desconto, itens: itens.map(({ k: _, ...i }) => ({ ...i, escopo: i.escopo && fecharTecnico(i.escopo), quantidadeMilesimos: i.quantidadeMilesimos ?? 0, unitarioCentavos: i.unitarioCentavos as number })) };
    const x = p ? await salvar.enviar({ params: { id: p.id }, corpo: { ...corpo, versao: p.versao } }) : await criar.enviar({ corpo });
    if (x) void ir(`/propostas/${x.id}`, { replace: true });
  };
  return (
    <Formulario erros={p ? salvar.erros : criar.erros} aoEnviar={() => void enviar()}>
      <Secao titulo="Cliente e condições"><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <BuscaOpcao className="md:col-span-2" rotulo="Cliente" obrigatorio nome="clienteId" valor={cliente} buscar={buscarClientes} aoMudar={(c) => { setCliente(c); muda({ contatoId: '', enderecoId: '' }); if (c?.id !== cliente?.id) setItens((l) => l.map((i) => ({ ...i, equipamentoIds: [] }))); }} />
        <Selecao rotulo="Contato" nome="contatoId" vazio="Nenhum" desligado={!cliente} valor={f.contatoId} opcoes={(dadosCliente.data?.contatos ?? []).map((c) => [c.id, c.nome] as const)} aoMudar={(contatoId) => muda({ contatoId })} />
        <Selecao rotulo="Local do serviço" nome="enderecoId" vazio="Nenhum" desligado={!cliente} valor={f.enderecoId} opcoes={(dadosCliente.data?.enderecos ?? []).map((e) => [e.id, `${e.rotulo ? `${e.rotulo}, ` : ''}${e.logradouro}, ${e.cidade}`] as const)} aoMudar={(enderecoId) => muda({ enderecoId })} />
        <Selecao rotulo="Tipo" nome="tipo" valor={f.tipo} opcoes={[['SPOT', 'Spot (serviço avulso)'], ['CONTRATO', 'Contrato mensal']]} aoMudar={(tipo) => muda({ tipo })} />
        <Texto rotulo="Válida até" tipo="date" nome="validade" min={hojeSP()} valor={f.validade} aoMudar={(validade) => muda({ validade })} ajuda="Obrigatória para enviar." />
        {f.tipo === 'CONTRATO' && <><Texto rotulo="Primeiro mês" tipo="month" nome="contrato.mesInicial" valor={f.mesInicial} aoMudar={(mesInicial) => muda({ mesInicial })} /><Numero rotulo="Quantidade de meses" nome="contrato.meses" valor={f.meses} aoMudar={(n) => muda({ meses: n })} /></>}
      </div></Secao>
      <Secao titulo="Itens" sub={f.tipo === 'CONTRATO' ? 'Valores por mês. Cada item vira um escopo por mês.' : 'Cada item vira um escopo.'}>
        <Linhas itens={itens} mover chave={(i) => i.k} aoMudar={setItens} novo={novoItem} textoNovo="Incluir item" vazio="Nenhum item.">{(i, m, n) => { const s = servicos.data?.find((x) => x.id === i.servicoId); const c = conta.t.itens[n]; return (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_6.5rem_9rem_12rem_8rem]">
              <Selecao className="col-span-2 lg:col-span-1" rotulo={`Serviço ${n + 1}`} nome={`itens.${n}.servicoId`} valor={i.servicoId} opcoes={s || !i.servicoId || !p ? opcoesServico : [[i.servicoId, p.itens.find((x) => x.id === i.id)?.servico.nome ?? 'Serviço inativo'], ...opcoesServico]}
                aoMudar={(servicoId) => { const x = servicos.data?.find((y) => y.id === servicoId); m({ servicoId, natureza: x?.natureza ?? i.natureza, unitarioCentavos: x?.precoPadraoCentavos ?? i.unitarioCentavos, previsto: null, diasPlanejados: null, escopo: null, motivoEscopo: '' }); }} />
              <Numero rotulo="Quantidade" escala={1000} nome={`itens.${n}.quantidadeMilesimos`} valor={i.quantidadeMilesimos} aoMudar={(quantidadeMilesimos) => m({ quantidadeMilesimos })} />
              <Dinheiro rotulo="Valor unitário" nome={`itens.${n}.unitarioCentavos`} valor={i.unitarioCentavos} aoMudar={(unitarioCentavos) => m({ unitarioCentavos })} />
              <CampoDesconto rotulo="Desconto" nome={`itens.${n}.desconto.valor`} valor={i.desconto} aoMudar={(d) => m({ desconto: d })} />
              <div className="self-center text-right lg:pt-6"><span className="block text-[0.8125rem] text-tinta2 lg:hidden">Total do item</span><span className="font-semibold">{formatarReais(c ? c.subtotalCentavos - c.descontoItemCentavos : 0)}</span></div>
            </div>
            <details open={!!i.descricao || undefined}><summary className="inline-flex min-h-11 items-center font-semibold text-elo lg:min-h-8">Descrição, local e quantidades previstas</summary>
              <div className="grid gap-3 pt-2 lg:grid-cols-2"><Texto className="lg:row-span-2" rotulo="Descrição para o cliente" linhas={4} nome={`itens.${n}.descricao`} max={1000} valor={i.descricao} aoMudar={(descricao) => m({ descricao })} />
                <div className="grid grid-cols-2 gap-3"><Texto rotulo="Município de execução" nome={`itens.${n}.municipioExecucao`} max={120} valor={i.municipioExecucao} aoMudar={(municipioExecucao) => m({ municipioExecucao })} /><Selecao rotulo="Natureza" valor={i.natureza} opcoes={opcoes(ROTULO_NATUREZA)} aoMudar={(natureza) => m({ natureza })} /></div>
                <div className="grid gap-3"><CamposQuantidades rotulo="Documentos previstos" nome={`itens.${n}.previsto`} valor={i.previsto ?? (s && previstoPelaQuantidade(s.modelo, i.quantidadeMilesimos ?? 1000)) ?? {}} aoMudar={(previsto) => m({ previsto })} />{i.previsto && s && textoQuantidades(i.previsto) !== textoQuantidades(previstoPelaQuantidade(s.modelo, i.quantidadeMilesimos ?? 1000)) && <p className="flex flex-wrap items-center gap-x-3 text-tinta2">Diferente do calculado pela quantidade. <Botao onClick={() => m({ previsto: null })}>Usar o calculado</Botao></p>}<Numero className="max-w-40" rotulo="Dias planejados" nome={`itens.${n}.diasPlanejados`} valor={i.diasPlanejados ?? s?.modelo.diasPlanejados ?? null} aoMudar={(diasPlanejados) => m({ diasPlanejados })} /></div></div></details>
            {cliente && <details open={i.equipamentoIds.length > 0 || undefined}><summary className="inline-flex min-h-11 items-center font-semibold text-elo lg:min-h-8">Equipamentos do cliente{i.equipamentoIds.length > 0 && ` (${i.equipamentoIds.length})`}</summary>
              <div className="grid gap-3 pt-2"><p className="text-tinta2">Quais equipamentos este serviço atende. Chegam escolhidos ao Planejamento e ao técnico, e a visita entra no histórico de cada um.</p>
                <EscolherEquipamentos key={cliente.id} clienteId={cliente.id} nome={`itens.${n}.equipamentoIds`} valor={i.equipamentoIds} aoMudar={(equipamentoIds) => m({ equipamentoIds })} jaEscolhidos={p?.cliente.id === cliente.id ? p.itens.flatMap((x) => (x.id === i.id ? (x.equipamentos ?? []) : [])) : []} />
                {i.equipamentoIds.length > 0 && i.quantidadeMilesimos !== i.equipamentoIds.length * 1000 && <p className="flex flex-wrap items-center gap-x-3 text-tinta2">A quantidade cotada é {formatarQuantidade(i.quantidadeMilesimos ?? 0)}. <Botao onClick={() => m({ quantidadeMilesimos: i.equipamentoIds.length * 1000 })}>Usar {i.equipamentoIds.length}</Botao></p>}</div></details>}
            {s && <EscopoDoItem i={i} s={s} m={m} n={n} />}
          </div>); }}</Linhas>
        <div className="mt-5 grid items-end gap-5 border-t border-linha pt-5 md:grid-cols-2"><div className="max-w-xs self-start"><CampoDesconto rotulo="Desconto na proposta inteira" nome="desconto.valor" valor={desconto} aoMudar={setDesconto} />{conta.erro && <p role="alert" className="mt-2 font-semibold text-vermelho">{conta.erro}. Reduza o desconto para salvar.</p>}</div>
          <div aria-live="polite"><Totais t={conta.t} meses={f.tipo === 'CONTRATO' ? meses : null} /></div></div>
      </Secao>
      <Secao titulo="Textos"><div className="grid gap-4 lg:grid-cols-2"><Texto rotulo="Condições comerciais" nome="condicoes" linhas={5} max={4000} valor={f.condicoes} aoMudar={(condicoes) => muda({ condicoes })} exemplo="Prazo, forma de pagamento, o que não está incluído" /><Texto rotulo="Observação interna" nome="observacao" linhas={5} max={2000} valor={f.observacao} aoMudar={(observacao) => muda({ observacao })} /></div></Secao>
      <BarraSalvar enviando={criar.enviando || salvar.enviando} texto="Salvar rascunho" desligado={!!conta.erro} aoVoltar={() => void ir(-1)} />
    </Formulario>
  );
}
export function NovaProposta() {
  const [b] = useSearchParams();
  const id = b.get('cliente');
  const c = useApi('clientes.obter', { params: { id: id ?? '' } }, { ativo: !!id });
  return <Pagina><Cabecalho titulo="Nova proposta" voltar={lista} />{id ? <Consulta q={c}>{(x) => <Editor clienteInicial={{ id: x.id, nome: x.nomeFantasia ?? x.razaoSocial }} />}</Consulta> : <Editor />}</Pagina>;
}
export function EditarProposta() {
  const { id = '' } = useParams();
  const q = useApi('propostas.obter', { params: { id } });
  const [vez, setVez] = useState(0);
  return <Consulta q={q}>{(p) => <Pagina><Cabecalho titulo={`Editar proposta ${p.numero}`} selo={<SeloProposta estado={p.estado} />} voltar={{ para: `/propostas/${id}`, texto: 'Voltar à proposta' }} />{p.estado === 'rascunho' ? <Editor key={vez} inicial={p} aoDescartar={() => setVez(vez + 1)} /> : <Recado tom="amarelo" titulo="Só o rascunho pode ser editado">Abra a proposta e crie uma nova revisão.</Recado>}</Pagina>}</Consulta>;
}

function Conteudo({ p }: { p: Proposta }) {
  return (
    <>
      <Secao titulo="Itens">
        <Itens p={p} />
        <div className="mt-4 border-t border-linha pt-4"><Totais t={p} meses={p.contrato?.meses ?? null} /></div>
      </Secao>
      {(p.condicoes || p.observacao) && <Secao titulo="Textos"><Dados colunas={2} itens={[['Condições comerciais', p.condicoes], ['Observação interna', p.observacao]]} /></Secao>}
    </>
  );
}
const Itens = ({ p }: { p: Proposta }) => (
  <ul>{p.itens.map((i) => { const docs = i.escopoPronto?.previsto ?? i.previsto, dias = i.escopoPronto?.diasPlanejados ?? i.diasPlanejados; return (
    <li key={i.id} className="grid gap-x-6 gap-y-1 border-t border-linha py-3 first:border-0 first:pt-0 sm:grid-cols-[1fr_auto]">
      <div><p className="font-semibold">{i.servico.nome}</p>{i.descricao && <p className="max-w-prose whitespace-pre-line">{i.descricao}</p>}<p className="text-tinta2">{[i.municipioExecucao, docs && somaDocumentos(docs) != null && textoQuantidades(docs), dias != null && plural(dias, 'dia', 'dias')].filter(Boolean).join('. ')}</p>{!!i.equipamentos?.length && <p className="text-tinta2">Equipamentos: {resumoEquipamentos(i.equipamentos)}</p>}</div>
      <div className="sm:text-right"><p className="text-tinta2">{formatarQuantidade(i.quantidadeMilesimos)} × {formatarReais(i.unitarioCentavos)}{i.descontoItemCentavos > 0 && `, menos ${formatarReais(i.descontoItemCentavos)}`}</p><p className="font-semibold">{formatarReais(i.subtotalCentavos - i.descontoItemCentavos)}</p></div>
      {i.escopoPronto && !p.os && <details className="sm:col-span-2"><summary className="inline-flex min-h-11 items-center font-semibold text-elo lg:min-h-8">Ver o escopo que será criado{i.escopo && ' (ajustado nesta proposta)'}</summary><div className="grid gap-4 pt-2">{i.motivoEscopo && <Recado tom="amarelo" titulo="Motivo do que foi tirado do escopo">{i.motivoEscopo}</Recado>}<QuadroTecnico m={i.escopoPronto} /></div></details>}
    </li>); })}</ul>
);
export function VerProposta() {
  const { id = '' } = useParams();
  const pode = usePode();
  const ir = useNavigate();
  const { perguntar } = useDialogos();
  const q = useApi('propostas.obter', { params: { id } });
  const enviar = useAcao('propostas.enviar', { sucesso: 'Envio registrado' });
  const aprovar = useAcao('propostas.aprovar', { sucesso: (r) => (r.os ? `Proposta aprovada. ${r.os.numero} criada` : 'Proposta aprovada') });
  const recusar = useAcao('propostas.recusar', { sucesso: 'Recusa registrada' });
  const revisar = useAcao('propostas.novaRevisao', { sucesso: 'Nova revisão aberta para edição' });
  const cancelar = useAcao('propostas.cancelar', { sucesso: 'Proposta cancelada' });
  const encerrar = useAcao('propostas.encerrarContrato', { sucesso: 'Contrato encerrado' });
  const [encerrando, setEncerrando] = useState<{ aPartirDe: string; motivo: string } | null>(null);
  return <Consulta q={q}>{(p) => {
    const a = acoesPossiveis(MAQUINA_PROPOSTA, p.estado);
    const edita = pode('precos:alterar'), decide = pode('proposta_decisao:alterar');
    const versao = { params: { id }, corpo: { versao: p.versao } };
    return (
      <Pagina>
        <Cabecalho titulo={`Proposta ${p.numero}`} voltar={lista} selo={<SeloProposta estado={p.estado} vencida={p.vencida} />} sub={<Elo para={`/clientes/${p.cliente.id}`}>{p.cliente.nome}</Elo>} acoes={<>
          {edita && p.estado === 'rascunho' && <BotaoLink para={`/propostas/${id}/editar`} icone="editar">Editar</BotaoLink>}
          {edita && a.includes('enviar') && <Botao tom="principal" carregando={enviar.enviando} onClick={() => void perguntar({ titulo: 'Registrar o envio ao cliente', texto: 'O sistema só anota a data. Envie a proposta pelo seu e-mail.', acao: 'Registrar envio', data: { rotulo: 'Enviada em' } }).then((r) => r && enviar.enviar({ params: { id }, corpo: { versao: p.versao, data: r.data } }))}>Marcar como enviada</Botao>}
          {edita && a.includes('nova_revisao') && <Botao carregando={revisar.enviando} onClick={() => void perguntar({ titulo: 'Criar nova revisão?', texto: 'A versão atual fica guardada e a proposta volta a rascunho.', acao: 'Criar revisão' }).then(async (r) => { if (r && (await revisar.enviar(versao))) void ir(`/propostas/${id}/editar`); })}>Nova revisão</Botao>}
          {decide && a.includes('recusar') && <Botao carregando={recusar.enviando} onClick={() => void perguntar({ titulo: 'O cliente recusou?', acao: 'Registrar recusa', motivo: 'obrigatorio', rotuloMotivo: 'Por que recusou?' }).then((r) => r && recusar.enviar({ params: { id }, corpo: { versao: p.versao, motivo: r.motivo! } }))}>Recusar</Botao>}
          {decide && a.includes('aprovar') && <Botao tom="principal" icone="certo" carregando={aprovar.enviando} onClick={() => void perguntar({ titulo: 'Aprovar a proposta?', texto: `Serão criados 1 ordem de serviço e ${plural(p.itens.length * (p.contrato?.meses ?? 1), 'escopo', 'escopos')}, no valor de ${formatarReais(p.totalCentavos)}.`, acao: 'Aprovar' }).then((r) => r && aprovar.enviar(versao))}>Aprovar</Botao>}
          {p.os && <BotaoLink para={`/os/${p.os.id}`} tom="principal" icone="os">Abrir {p.os.numero}</BotaoLink>}
        </>} />
        <ListaAvisos avisos={p.avisos} />
        {p.motivo && <Recado tom="vermelho" titulo={p.estado === 'recusada' ? 'Motivo da recusa' : 'Motivo do cancelamento'}>{p.motivo}</Recado>}
        <Secao><Dados colunas={4} itens={[['Tipo', p.contrato ? `Contrato de ${plural(p.contrato.meses, 'mês', 'meses')}, a partir de ${formatarMes(p.contrato.mesInicial).toLowerCase()}` : 'Spot'], ['Validade', formatarData(p.validade)], ['Enviada em', p.enviadaEm ? formatarData(p.enviadaEm) : 'Ainda não'], ['Decidida em', p.decididaEm ? formatarDataHora(p.decididaEm) : 'Ainda não'], ['Criada por', p.autor], ['Criada em', formatarDataHora(p.criadoEm)], ['Revisão', p.revisao]]} /></Secao>
        <Conteudo p={p} />
        {p.revisoes.some((r) => r.revisao !== p.revisao) && <Secao titulo="Revisões anteriores"><ul>{p.revisoes.filter((r) => r.revisao !== p.revisao).map((r) => <li key={r.revisao} className="flex flex-wrap items-center justify-between gap-3 border-t border-linha py-2 first:border-0"><span><Elo para={`/propostas/${id}/revisoes/${r.revisao}`}>Revisão {r.revisao}</Elo> <span className="text-tinta2">{formatarDataHora(r.criadaEm)}</span></span><span className="flex items-center gap-3"><SeloProposta estado={r.estado} />{formatarReais(r.totalCentavos)}</span></li>)}</ul></Secao>}
        {decide && (a.includes('cancelar') || p.contrato) && <div className="flex flex-wrap gap-2 border-t border-linha pt-4">
          {p.estado === 'aprovada' && p.contrato && <Botao onClick={() => setEncerrando({ aPartirDe: somarMeses(mesDe(hojeSP()), 1), motivo: '' })}>Encerrar contrato</Botao>}
          {a.includes('cancelar') && <Botao carregando={cancelar.enviando} onClick={() => void perguntar({ titulo: 'Cancelar a proposta?', texto: p.estado === 'aprovada' ? 'Os escopos também serão cancelados. Só é possível se nada foi executado, documentado ou faturado.' : 'Ela sai das listas de trabalho, mas continua no histórico.', acao: 'Cancelar proposta', perigo: true, motivo: 'obrigatorio' }).then((r) => r && cancelar.enviar({ params: { id }, corpo: { versao: p.versao, motivo: r.motivo! } }))}>Cancelar proposta</Botao>}
        </div>}
        <Dialogo aberto={!!encerrando} titulo="Encerrar contrato" aoFechar={() => setEncerrando(null)}>{encerrando && <Formulario erros={encerrar.erros} className="gap-4" aoEnviar={() => void encerrar.enviar({ params: { id }, corpo: { versao: p.versao, ...encerrando } }).then((r) => r && setEncerrando(null))}>
          <p>Cancela os meses que ainda não tiveram execução, a partir do mês escolhido. O valor vendido não muda.</p>
          <Texto rotulo="A partir de" tipo="month" nome="aPartirDe" valor={encerrando.aPartirDe} aoMudar={(aPartirDe) => setEncerrando({ ...encerrando, aPartirDe })} /><Texto rotulo="Motivo" nome="motivo" linhas={3} max={500} valor={encerrando.motivo} aoMudar={(motivo) => setEncerrando({ ...encerrando, motivo })} />
          <Botao type="submit" tom="perigo" carregando={encerrar.enviando}>Encerrar contrato</Botao></Formulario>}</Dialogo>
      </Pagina>);
  }}</Consulta>;
}
export function VerRevisao() {
  const { id = '', revisao = '' } = useParams();
  const q = useApi('propostas.obterRevisao', { params: { id, revisao } });
  return <Consulta q={q}>{(r) => <Pagina><Cabecalho titulo={`Proposta ${r.numero}, revisão ${r.revisao}`} voltar={{ para: `/propostas/${id}`, texto: 'Voltar à versão atual' }} /><Recado tom="amarelo">Versão guardada em {formatarDataHora(r.criadaEm)}. Só para consulta.</Recado><Conteudo p={r.conteudo} /></Pagina>}</Consulta>;
}
