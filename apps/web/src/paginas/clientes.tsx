import { type Cliente, dataSP, type Equipamento, formatarCpfCnpj, formatarData, ROTULO_TIPO_NR13, type TipoNr13, UFS, type Uf } from '@rrvm/shared';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { formatarTelefoneLink, novoId, opcoes } from '../nucleo/util.ts';
import { Botao, BotaoLink, Cabecalho, Consulta, Dados, ListaAvisos, Pagina, Secao, Selo, Vazio } from '../ui/basicos.tsx';
import { BarraSalvar, Formulario, Linhas, Marcar, Numero, Selecao, Texto } from '../ui/campos.tsx';
import { Dialogo, useDialogos } from '../ui/dialogos.tsx';
import { textoNr13 } from '../ui/dominio.tsx';
import { Filtros, Lista, ListaPaginada } from '../ui/lista.tsx';

export function Clientes() {
  const pode = usePode();
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros({ q: '', ativo: 'true', ordenar: 'razaoSocial', direcao: 'asc' });
  const query = { q: f.q || undefined, ativo: f.ativo === 'todos' ? undefined : f.ativo, ordenar: f.ordenar as 'razaoSocial', direcao: f.direcao as 'asc' };
  const q = useApi('clientes.listar', { query: { ...query, pagina } }, { manter: true });
  const novo = pode('clientes:alterar') && <BotaoLink para="/clientes/novo" tom="principal" icone="mais">Novo cliente</BotaoLink>;
  return (
    <Pagina>
      <Cabecalho titulo="Clientes" acoes={novo} />
      <Filtros q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Nome, CNPJ ou cidade" ativos={ativos} limpar={limpar} total={q.data?.total} nomes={['cliente', 'clientes']} csv={{ rota: 'clientes.csv', query }}>
        <Selecao rotulo="Situação" valor={f.ativo} opcoes={[['true', 'Ativos'], ['false', 'Inativos'], ['todos', 'Todos']]} aoMudar={(ativo) => muda({ ativo })} />
      </Filtros>
      <ListaPaginada q={q} irPara={irPara} filtrando={!!f.q || ativos > 0} limpar={limpar} vazio={<Vazio titulo="Nenhum cliente cadastrado" acao={novo}>O cadastro de cliente é o primeiro passo para criar uma proposta.</Vazio>}>{(itens) => (
        <Lista rotulo="Clientes" itens={itens} chave={(c) => c.id} para={(c) => `/clientes/${c.id}`} ordem={{ ordenar: f.ordenar, direcao: f.direcao, muda }} colunas={[
          { titulo: 'Cliente', ordem: 'razaoSocial', cartao: 'titulo', ver: (c) => <span className="whitespace-normal">{c.nomeFantasia ?? c.razaoSocial}</span> },
          { titulo: 'CNPJ ou CPF', ver: (c) => <span className="whitespace-nowrap">{formatarCpfCnpj(c.cpfCnpj)}</span> },
          { titulo: 'Cidade', ver: (c) => c.cidade && `${c.cidade}/${c.uf}` },
          { titulo: 'Contato', ver: (c) => c.contatoPrincipal },
          { titulo: 'Telefone', ver: (c) => c.telefone && <a className="relative whitespace-nowrap text-elo hover:underline" href={formatarTelefoneLink(c.telefone)}>{c.telefone}</a> },
          { titulo: 'Situação', cartao: 'canto', ver: (c) => (c.ativo ? <Selo tom="verde">Ativo</Selo> : <Selo>Inativo</Selo>) },
        ]} />
      )}</ListaPaginada>
    </Pagina>
  );
}

type FormCliente = { razaoSocial: string; nomeFantasia: string; cpfCnpj: string; observacao: string; ativo: boolean; enderecos: { id: string | null; k: string; rotulo: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: Uf | ''; cep: string; principal: boolean }[]; contatos: { id: string | null; k: string; nome: string; cargo: string; telefone: string; email: string; principal: boolean }[] };
const novoEndereco = (principal: boolean): FormCliente['enderecos'][number] => ({ id: null, k: novoId(), rotulo: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', cep: '', principal });
const novoContato = (principal: boolean): FormCliente['contatos'][number] => ({ id: null, k: novoId(), nome: '', cargo: '', telefone: '', email: '', principal });
const doCliente = (c?: Cliente): FormCliente => ({
  razaoSocial: c?.razaoSocial ?? '', nomeFantasia: c?.nomeFantasia ?? '', cpfCnpj: formatarCpfCnpj(c?.cpfCnpj), observacao: c?.observacao ?? '', ativo: c?.ativo ?? true,
  enderecos: c ? c.enderecos.map((e) => ({ ...e, k: e.id, rotulo: e.rotulo ?? '', numero: e.numero ?? '', complemento: e.complemento ?? '', bairro: e.bairro ?? '', cep: e.cep ?? '' })) : [novoEndereco(true)],
  contatos: c ? c.contatos.map((x) => ({ ...x, k: x.id, cargo: x.cargo ?? '', telefone: x.telefone ?? '', email: x.email ?? '' })) : [novoContato(true)],
});
function FormularioCliente({ inicial, aoDescartar }: { inicial?: Cliente; aoDescartar?: () => void }) {
  const [f, setF] = useState(() => doCliente(inicial));
  const muda = (p: Partial<FormCliente>) => setF((x) => ({ ...x, ...p }));
  const ir = useNavigate();
  const criar = useAcao('clientes.criar', { sucesso: 'Cliente cadastrado' });
  const salvar = useAcao('clientes.atualizar', { sucesso: 'Cliente salvo', aoDescartar });
  const enviar = async () => {
    const { ativo, enderecos, contatos, ...r } = f;
    const corpo = {
      ...r,
      // Linha em branco não é erro: só não vai.
      enderecos: enderecos.filter((e) => e.logradouro || e.cidade || e.id).map(({ k: _, ...e }) => ({ ...e, uf: e.uf as Uf })),
      contatos: contatos.filter((c) => c.nome || c.telefone || c.email || c.id).map(({ k: _, ...c }) => c),
    };
    const s = inicial ? await salvar.enviar({ params: { id: inicial.id }, corpo: { ...corpo, ativo, versao: inicial.versao } }) : await criar.enviar({ corpo });
    if (s) void ir(`/clientes/${s.id}`, { replace: true });
  };
  return (
    <Formulario erros={inicial ? salvar.erros : criar.erros} aoEnviar={() => void enviar()}>
      <Secao titulo="Dados da empresa"><div className="grid gap-4 sm:grid-cols-2">
        <Texto rotulo="Razão social" nome="razaoSocial" obrigatorio max={200} valor={f.razaoSocial} aoMudar={(razaoSocial) => muda({ razaoSocial })} />
        <Texto rotulo="Nome fantasia" nome="nomeFantasia" max={200} valor={f.nomeFantasia} aoMudar={(nomeFantasia) => muda({ nomeFantasia })} ajuda="Se houver, é o nome que aparece nas listas." />
        <Texto rotulo="CNPJ ou CPF" nome="cpfCnpj" max={18} valor={f.cpfCnpj} aoMudar={(cpfCnpj) => muda({ cpfCnpj })} />
        {inicial && <div className="self-end"><Marcar rotulo="Cliente ativo" ajuda="Inativo não aparece em proposta nova." valor={f.ativo} aoMudar={(ativo) => muda({ ativo })} /></div>}
        <Texto className="sm:col-span-2" rotulo="Observação" nome="observacao" linhas={3} max={2000} valor={f.observacao} aoMudar={(observacao) => muda({ observacao })} />
      </div></Secao>
      <Secao titulo="Endereços"><Linhas itens={f.enderecos} chave={(e) => e.k} aoMudar={(enderecos) => muda({ enderecos })} novo={() => novoEndereco(!f.enderecos.length)} textoNovo="Outro endereço" vazio="Nenhum endereço.">{(e, m, i) => (
        <div className="grid grid-cols-6 gap-3 lg:grid-cols-12">
          <Texto className="col-span-6 lg:col-span-3" rotulo="Nome do local" exemplo="Ex.: Fábrica 2" nome={`enderecos.${i}.rotulo`} max={60} valor={e.rotulo} aoMudar={(rotulo) => m({ rotulo })} />
          <Texto className="col-span-6 lg:col-span-5" rotulo="Rua ou avenida" obrigatorio nome={`enderecos.${i}.logradouro`} max={200} valor={e.logradouro} aoMudar={(logradouro) => m({ logradouro })} />
          <Texto className="col-span-2" rotulo="Número" nome={`enderecos.${i}.numero`} max={20} valor={e.numero} aoMudar={(numero) => m({ numero })} />
          <Texto className="col-span-4 lg:col-span-2" rotulo="Complemento" nome={`enderecos.${i}.complemento`} max={100} valor={e.complemento} aoMudar={(complemento) => m({ complemento })} />
          <Texto className="col-span-6 lg:col-span-4" rotulo="Bairro" nome={`enderecos.${i}.bairro`} max={100} valor={e.bairro} aoMudar={(bairro) => m({ bairro })} />
          <Texto className="col-span-6 lg:col-span-4" rotulo="Cidade" obrigatorio nome={`enderecos.${i}.cidade`} max={100} valor={e.cidade} aoMudar={(cidade) => m({ cidade })} />
          <Selecao className="col-span-3 lg:col-span-2" rotulo="UF" obrigatorio nome={`enderecos.${i}.uf`} valor={e.uf} opcoes={UFS.map((u) => [u, u] as const)} aoMudar={(uf) => m({ uf })} />
          <Texto className="col-span-3 lg:col-span-2" rotulo="CEP" nome={`enderecos.${i}.cep`} modo="numeric" max={9} valor={e.cep} aoMudar={(cep) => m({ cep })} />
          <div className="col-span-6 lg:col-span-12"><Marcar rotulo="Endereço principal" valor={e.principal} aoMudar={(v) => muda({ enderecos: f.enderecos.map((x) => ({ ...x, principal: x.k === e.k ? v : v ? false : x.principal })) })} /></div>
        </div>)}</Linhas></Secao>
      <Secao titulo="Contatos"><Linhas itens={f.contatos} chave={(e) => e.k} aoMudar={(contatos) => muda({ contatos })} novo={() => novoContato(!f.contatos.length)} textoNovo="Outro contato" vazio="Nenhum contato.">{(c, m, i) => (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Texto rotulo="Nome" obrigatorio nome={`contatos.${i}.nome`} max={120} valor={c.nome} aoMudar={(nome) => m({ nome })} /><Texto rotulo="Cargo" nome={`contatos.${i}.cargo`} max={100} valor={c.cargo} aoMudar={(cargo) => m({ cargo })} />
          <Texto rotulo="Telefone" tipo="tel" nome={`contatos.${i}.telefone`} max={40} valor={c.telefone} aoMudar={(telefone) => m({ telefone })} /><Texto rotulo="E-mail" tipo="email" nome={`contatos.${i}.email`} max={200} valor={c.email} aoMudar={(email) => m({ email })} />
          <Marcar rotulo="Contato principal" valor={c.principal} aoMudar={(v) => muda({ contatos: f.contatos.map((x) => ({ ...x, principal: x.k === c.k ? v : v ? false : x.principal })) })} />
        </div>)}</Linhas></Secao>
      <BarraSalvar enviando={criar.enviando || salvar.enviando} texto={inicial ? 'Salvar cliente' : 'Cadastrar cliente'} aoVoltar={() => void ir(-1)} />
    </Formulario>
  );
}
export const NovoCliente = () => <Pagina><Cabecalho titulo="Novo cliente" voltar={{ para: '/clientes', texto: 'Clientes' }} /><FormularioCliente /></Pagina>;
export function EditarCliente() {
  const { id = '' } = useParams();
  const q = useApi('clientes.obter', { params: { id } });
  const [vez, setVez] = useState(0);
  return <Pagina><Cabecalho titulo="Editar cliente" voltar={{ para: `/clientes/${id}`, texto: 'Voltar ao cliente' }} /><Consulta q={q}>{(c) => <FormularioCliente key={vez} inicial={c} aoDescartar={() => setVez(vez + 1)} />}</Consulta></Pagina>;
}
export function VerCliente() {
  const { id = '' } = useParams();
  const pode = usePode();
  const ir = useNavigate();
  const { perguntar } = useDialogos();
  const q = useApi('clientes.obter', { params: { id } });
  const excluir = useAcao('clientes.excluir', { sucesso: 'Cliente excluído' });
  const altera = pode('clientes:alterar');
  return <Consulta q={q}>{(c) => (
    <Pagina>
      <Cabecalho titulo={c.nomeFantasia ?? c.razaoSocial} sub={c.nomeFantasia ? c.razaoSocial : undefined} selo={!c.ativo && <Selo>Inativo</Selo>} voltar={{ para: '/clientes', texto: 'Clientes' }} acoes={<>
        {altera && <BotaoLink para={`/clientes/${id}/editar`} icone="editar">Editar</BotaoLink>}
        {pode('precos:alterar') && c.ativo && <BotaoLink para={`/propostas/nova?cliente=${id}`} tom="principal" icone="mais">Nova proposta</BotaoLink>}</>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Secao titulo="Cadastro"><Dados colunas={2} itens={[['CNPJ ou CPF', formatarCpfCnpj(c.cpfCnpj)], ['Cliente desde', formatarData(dataSP(c.criadoEm))], ['Observação', c.observacao]]} />
          {altera && c.excluivel && <Botao className="mt-4" icone="lixo" carregando={excluir.enviando} onClick={() => void perguntar({ titulo: 'Excluir este cliente?', texto: 'Ele não tem proposta, OS nem nota. A exclusão não pode ser desfeita.', acao: 'Excluir cliente', perigo: true }).then(async (r) => { if (r && (await excluir.enviar({ params: { id } }))) void ir('/clientes'); })}>Excluir cliente</Botao>}</Secao>
        <Secao titulo="Contatos">{c.contatos.length ? <ul className="grid gap-3">{c.contatos.map((x) => <li key={x.id} className="flex flex-wrap justify-between gap-x-4"><p className="font-semibold">{x.nome} {x.principal && <Selo tom="azul">Principal</Selo>}<span className="block font-normal text-tinta2">{x.cargo}</span></p><p className="text-right">{x.telefone && <a href={formatarTelefoneLink(x.telefone)} className="inline-flex min-h-11 items-center text-elo hover:underline lg:min-h-8">{x.telefone}</a>}{x.email && <a href={`mailto:${x.email}`} className="flex min-h-11 items-center justify-end break-all text-elo hover:underline lg:min-h-8">{x.email}</a>}</p></li>)}</ul> : <p className="text-tinta2">Nenhum contato.</p>}</Secao>
        <Secao titulo="Endereços">{c.enderecos.length ? <ul className="grid gap-3">{c.enderecos.map((e) => <li key={e.id}><p className="font-semibold">{e.rotulo ?? 'Endereço'} {e.principal && <Selo tom="azul">Principal</Selo>}</p><p>{e.logradouro}{e.numero && `, ${e.numero}`}{e.complemento && `, ${e.complemento}`}{e.bairro && `, ${e.bairro}`}</p><p className="text-tinta2">{e.cidade}/{e.uf}{e.cep && `, CEP ${e.cep}`}</p></li>)}</ul> : <p className="text-tinta2">Nenhum endereço.</p>}</Secao>
        <Secao titulo="Histórico comercial"><div className="flex flex-wrap gap-2">{pode('precos:ler') && <BotaoLink para={`/propostas?clienteId=${id}`} icone="proposta">Propostas</BotaoLink>}<BotaoLink para={`/os?clienteId=${id}`} icone="os">Ordens de serviço</BotaoLink>{pode('notas:ler') && <BotaoLink para={`/notas?clienteId=${id}`} icone="nota">Notas</BotaoLink>}</div></Secao>
      </div>
      <Equipamentos clienteId={id} altera={altera} />
    </Pagina>)}</Consulta>;
}
function Equipamentos({ clienteId, altera }: { clienteId: string; altera: boolean }) {
  const q = useApi('equipamentos.listar', { params: { id: clienteId } });
  const [aberto, setAberto] = useState<Equipamento | 'novo' | null>(null);
  return (
    <Secao titulo="Equipamentos" semFolha acoes={altera && <Botao icone="mais" onClick={() => setAberto('novo')}>Novo equipamento</Botao>}>
      <Consulta q={q} linhas={2}>{(l) => l.length === 0 ? <Vazio titulo="Nenhum equipamento">Com o equipamento cadastrado, o técnico escolhe na lista em vez de digitar.</Vazio> : (
        <ul className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">{l.map((e) => (
          <li key={e.id} className="grid content-start gap-1.5 rounded-[6px] border border-linha bg-folha p-4">
            <div className="flex items-start justify-between gap-2"><p className="font-semibold">{e.nome} {!e.ativo && <Selo>Inativo</Selo>}</p>{altera && <Botao tom="discreto" className="-mt-1.5 -mr-2" onClick={() => setAberto(e)}>Editar</Botao>}</div>
            <p className="text-tinta2">{[e.marca, e.modelo, e.serie && `série ${e.serie}`, e.patrimonio && `patrimônio ${e.patrimonio}`].filter(Boolean).join(', ') || 'Sem detalhes'}</p>
            {e.nr13 && <p>{textoNr13(e.nr13)}{(e.nr13.proximaInspecaoExterna || e.nr13.proximaInspecaoInterna) && <span className="block text-tinta2">Próxima inspeção: {[e.nr13.proximaInspecaoExterna && `externa ${formatarData(e.nr13.proximaInspecaoExterna)}`, e.nr13.proximaInspecaoInterna && `interna ${formatarData(e.nr13.proximaInspecaoInterna)}`].filter(Boolean).join(', ')}</span>}</p>}
            <ListaAvisos avisos={e.avisos} />
          </li>))}</ul>)}</Consulta>
      {aberto && <FormularioEquipamento clienteId={clienteId} inicial={aberto === 'novo' ? undefined : aberto} fechar={() => setAberto(null)} />}
    </Secao>
  );
}
function FormularioEquipamento({ clienteId, inicial: e, fechar }: { clienteId: string; inicial?: Equipamento; fechar: () => void }) {
  const [f, setF] = useState({ nome: e?.nome ?? '', serie: e?.serie ?? '', marca: e?.marca ?? '', modelo: e?.modelo ?? '', patrimonio: e?.patrimonio ?? '', acessorios: e?.acessorios ?? '', ativo: e?.ativo ?? true });
  const [n, setN] = useState(e?.nr13 ?? null);
  const criar = useAcao('equipamentos.criar', { sucesso: 'Equipamento cadastrado' });
  const salvar = useAcao('equipamentos.atualizar', { sucesso: 'Equipamento salvo', aoDescartar: fechar });
  const { ativo, ...dados } = f;
  const enviar = async () => { const r = e ? await salvar.enviar({ params: { id: e.id }, corpo: { ...dados, nr13: n, ativo, versao: e.versao } }) : await criar.enviar({ params: { id: clienteId }, corpo: { ...dados, nr13: n } }); if (r) fechar(); };
  return (
    <Dialogo aberto largo titulo={e ? 'Editar equipamento' : 'Novo equipamento'} aoFechar={fechar}>
      <Formulario erros={e ? salvar.erros : criar.erros} aoEnviar={() => void enviar()} className="gap-4">
        <div className="grid grid-cols-2 gap-3"><Texto className="col-span-2" rotulo="Equipamento" obrigatorio nome="nome" max={200} valor={f.nome} aoMudar={(nome) => setF({ ...f, nome })} />
          {([['marca', 'Marca'], ['modelo', 'Modelo'], ['serie', 'Número de série'], ['patrimonio', 'Patrimônio']] as const).map(([k, t]) => <Texto key={k} rotulo={t} nome={k} max={100} valor={f[k]} aoMudar={(v) => setF({ ...f, [k]: v })} />)}
          <Texto className="col-span-2" rotulo="Acessórios" nome="acessorios" max={500} valor={f.acessorios} aoMudar={(acessorios) => setF({ ...f, acessorios })} /></div>
        <Marcar rotulo="Sujeito à NR-13" ajuda="Caldeira, vaso de pressão, tubulação ou tanque" valor={!!n} aoMudar={(v) => setN(v ? { tipo: 'caldeira', categoria: null, pmta: null, ano: null, fluidoClasse: null, proximaInspecaoExterna: null, proximaInspecaoInterna: null } : null)} />
        {n && <div className="grid grid-cols-2 gap-3 border-l-4 border-marca pl-4">
          <Selecao rotulo="Tipo" nome="nr13.tipo" valor={n.tipo} opcoes={opcoes(ROTULO_TIPO_NR13)} aoMudar={(tipo: TipoNr13) => setN({ ...n, tipo })} /><Texto rotulo="Categoria" nome="nr13.categoria" max={20} valor={n.categoria} aoMudar={(v) => setN({ ...n, categoria: v || null })} />
          <Texto rotulo="PMTA" nome="nr13.pmta" ajuda="Pressão máxima de trabalho, com a unidade" max={40} valor={n.pmta} aoMudar={(v) => setN({ ...n, pmta: v || null })} /><Numero rotulo="Ano de fabricação" nome="nr13.ano" valor={n.ano} aoMudar={(ano) => setN({ ...n, ano })} />
          <Texto className="col-span-2" rotulo="Fluido e classe" nome="nr13.fluidoClasse" max={100} valor={n.fluidoClasse} aoMudar={(v) => setN({ ...n, fluidoClasse: v || null })} />
          <Texto rotulo="Próxima inspeção externa" tipo="date" nome="nr13.proximaInspecaoExterna" valor={n.proximaInspecaoExterna} aoMudar={(v) => setN({ ...n, proximaInspecaoExterna: v || null })} /><Texto rotulo="Próxima inspeção interna" tipo="date" nome="nr13.proximaInspecaoInterna" valor={n.proximaInspecaoInterna} aoMudar={(v) => setN({ ...n, proximaInspecaoInterna: v || null })} />
          <p className="col-span-2 text-tinta2">As datas são definidas pelo Profissional Legalmente Habilitado (PLH). O sistema só avisa quando estiverem perto.</p>
        </div>}
        {e && <Marcar rotulo="Equipamento ativo" valor={ativo} aoMudar={(v) => setF({ ...f, ativo: v })} />}
        <div className="flex justify-end gap-2"><Botao onClick={fechar}>Voltar</Botao><Botao type="submit" tom="principal" carregando={criar.enviando || salvar.enviando}>Salvar equipamento</Botao></div>
      </Formulario>
    </Dialogo>
  );
}
