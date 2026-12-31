import { detalheEquipamento, type Equipamento, type EquipamentoCampo, type EquipamentoRef, nomeEquipamento, normalizarTexto, ROTULO_TIPO_NR13, type TipoNr13 } from '@rrvm/shared';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { opcoes, plural } from '../nucleo/util.ts';
import { Botao, Carregando, Elo } from './basicos.tsx';
import { Formulario, Marcar, Numero, Selecao, Texto, useErro } from './campos.tsx';
import { Dialogo } from './dialogos.tsx';

/** Marca os equipamentos do cliente. `jaEscolhidos` traz os que podem ter ficado inativos e não vêm mais na lista. */
export function EscolherEquipamentos({ clienteId, valor, aoMudar, jaEscolhidos = [], nome }: { clienteId: string; valor: string[]; aoMudar: (ids: string[]) => void; jaEscolhidos?: EquipamentoRef[]; nome?: string }) {
  const pode = usePode();
  const q = useApi('equipamentos.listar', { params: { id: clienteId }, query: { ativo: true } });
  const [busca, setBusca] = useState('');
  const [novo, setNovo] = useState(false);
  const erro = useErro(nome);
  if (!q.data) return q.isError ? <p className="text-vermelho">Não foi possível ler os equipamentos do cliente. Recarregue a página.</p> : <Carregando />;
  const lista: EquipamentoRef[] = [...q.data, ...jaEscolhidos.filter((x) => !q.data.some((e) => e.id === x.id))];
  const termo = normalizarTexto(busca);
  const visiveis = lista.filter((e) => !termo || normalizarTexto([e.nome, e.serie, e.marca, e.modelo, e.patrimonio].filter(Boolean).join(' ')).includes(termo));
  const todos = visiveis.length > 0 && visiveis.every((e) => valor.includes(e.id));
  return (
    <div className="grid gap-3">
      {lista.length === 0 ? <p className="text-tinta2">Este cliente ainda não tem equipamento cadastrado.</p> : <>
        {lista.length > 8 && <Texto rotulo="Procurar equipamento" valor={busca} aoMudar={setBusca} exemplo="Nome, série ou patrimônio" />}
        <ul className="max-h-80 overflow-y-auto rounded-[4px] border border-linha">{visiveis.map((e) => (
          <li key={e.id} className="border-b border-linha px-3 py-1 last:border-0"><Marcar rotulo={e.nome} ajuda={detalheEquipamento(e) || undefined} valor={valor.includes(e.id)} aoMudar={(v) => aoMudar(v ? [...valor, e.id] : valor.filter((x) => x !== e.id))} /></li>))}
          {!visiveis.length && <li className="px-3 py-3 text-tinta2">Nenhum equipamento com esse texto.</li>}</ul>
      </>}
      {erro && <p className="font-medium text-vermelho">{erro}</p>}
      <div className="flex flex-wrap items-center gap-3">
        {visiveis.length > 1 && <Botao onClick={() => aoMudar(todos ? valor.filter((id) => !visiveis.some((e) => e.id === id)) : [...new Set([...valor, ...visiveis.map((e) => e.id)])])}>{todos ? 'Desmarcar todos' : 'Marcar todos'}</Botao>}
        {pode('clientes:alterar') && <Botao icone="mais" onClick={() => setNovo(true)}>Cadastrar equipamento</Botao>}
        {lista.length > 0 && <span className="text-tinta2">{valor.length ? plural(valor.length, 'escolhido', 'escolhidos') : 'Nenhum escolhido'}</span>}
      </div>
      {/* Fora do formulário da página: um <form> não pode ficar dentro de outro. */}
      {novo && createPortal(<FormularioEquipamento clienteId={clienteId} fechar={() => setNovo(false)} aoSalvar={(e) => aoMudar([...valor, e.id])} />, document.body)}
    </div>
  );
}
export const ListaEquipamentos = ({ lista, elo }: { lista: EquipamentoRef[]; elo?: boolean }) => (
  <ul className="grid gap-2">{lista.map((e) => <li key={e.id}>{elo ? <Elo para={`/equipamentos/${e.id}`}>{e.nome}</Elo> : <span className="font-medium">{e.nome}</span>}{detalheEquipamento(e) && <span className="block text-tinta2">{detalheEquipamento(e)}</span>}</li>)}</ul>
);
export const resumoEquipamentos = (l: EquipamentoRef[]) => l.map(nomeEquipamento).join('; ');

/** inicial: editar. sugestao: já preenchido com o que o técnico digitou em campo. */
export function FormularioEquipamento({ clienteId, inicial: e, sugestao, fechar, aoSalvar }: { clienteId: string; inicial?: Equipamento; sugestao?: EquipamentoCampo; fechar: () => void; aoSalvar?: (e: Equipamento) => void }) {
  const d = e ?? sugestao;
  const [f, setF] = useState({ nome: d?.nome ?? '', serie: d?.serie ?? '', marca: d?.marca ?? '', modelo: d?.modelo ?? '', patrimonio: d?.patrimonio ?? '', acessorios: d?.acessorios ?? '', ativo: e?.ativo ?? true });
  const [n, setN] = useState(e?.nr13 ?? null);
  const criar = useAcao('equipamentos.criar', { sucesso: 'Equipamento cadastrado' });
  const salvar = useAcao('equipamentos.atualizar', { sucesso: 'Equipamento salvo', aoDescartar: fechar });
  const { ativo, ...dados } = f;
  const enviar = async () => { const r = e ? await salvar.enviar({ params: { id: e.id }, corpo: { ...dados, nr13: n, ativo, versao: e.versao } }) : await criar.enviar({ params: { id: clienteId }, corpo: { ...dados, nr13: n, origemRegistroId: sugestao?.id ?? null } }); if (r) { aoSalvar?.(r); fechar(); } };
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
