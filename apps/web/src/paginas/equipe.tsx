import type { Profissional, Veiculo } from '@rrvm/shared';
import { useState } from 'react';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { Botao, Cabecalho, Consulta, Pagina, Secao, Selo, Vazio } from '../ui/basicos.tsx';
import { Formulario, Marcar, Texto } from '../ui/campos.tsx';
import { Dialogo } from '../ui/dialogos.tsx';
import { Lista } from '../ui/lista.tsx';

export function Equipe() {
  const altera = usePode()('agenda:alterar');
  const p = useApi('profissionais.listar', { query: {} });
  const v = useApi('veiculos.listar', { query: {} });
  const [pessoa, setPessoa] = useState<Profissional | 'nova' | null>(null);
  const [carro, setCarro] = useState<Veiculo | 'novo' | null>(null);
  return (
    <Pagina>
      <Cabecalho titulo="Equipe e veículos" sub="Quem e o que pode ser escalado para uma visita." />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Secao titulo="Profissionais" semFolha acoes={altera && <Botao icone="mais" onClick={() => setPessoa('nova')}>Novo profissional</Botao>}><Consulta q={p}>{(l) => l.length ? <Lista rotulo="Profissionais" itens={l} chave={(x) => x.id} acoes={altera ? (x) => <Botao tom="discreto" aria-label={`Editar ${x.nome}`} onClick={() => setPessoa(x)}>Editar</Botao> : undefined} colunas={[{ titulo: 'Nome', cartao: 'titulo', ver: (x) => <span className="font-semibold">{x.nome}</span> }, { titulo: 'Função', ver: (x) => x.funcao }, { titulo: 'Registro', ver: (x) => x.registro }, { titulo: 'Usa o sistema', ver: (x) => (x.temAcesso ? 'Sim' : 'Não') }, { titulo: 'Situação', cartao: 'canto', ver: (x) => <Selo tom={x.ativo ? 'verde' : 'neutro'}>{x.ativo ? 'Ativo' : 'Inativo'}</Selo> }]} /> : <Vazio titulo="Nenhum profissional cadastrado" />}</Consulta></Secao>
        <Secao titulo="Veículos" semFolha acoes={altera && <Botao icone="mais" onClick={() => setCarro('novo')}>Novo veículo</Botao>}><Consulta q={v}>{(l) => l.length ? <Lista rotulo="Veículos" itens={l} chave={(x) => x.id} acoes={altera ? (x) => <Botao tom="discreto" aria-label={`Editar ${x.descricao}`} onClick={() => setCarro(x)}>Editar</Botao> : undefined} colunas={[{ titulo: 'Veículo', cartao: 'titulo', ver: (x) => <span className="font-semibold">{x.descricao}</span> }, { titulo: 'Placa', ver: (x) => x.placa }, { titulo: 'Situação', cartao: 'canto', ver: (x) => <Selo tom={x.ativo ? 'verde' : 'neutro'}>{x.ativo ? 'Ativo' : 'Inativo'}</Selo> }]} /> : <Vazio titulo="Nenhum veículo cadastrado" />}</Consulta></Secao>
      </div>
      {pessoa && <EditarPessoa p={pessoa === 'nova' ? undefined : pessoa} fechar={() => setPessoa(null)} />}
      {carro && <EditarCarro v={carro === 'novo' ? undefined : carro} fechar={() => setCarro(null)} />}
    </Pagina>
  );
}
function EditarPessoa({ p, fechar }: { p?: Profissional; fechar: () => void }) {
  const [f, setF] = useState({ nome: p?.nome ?? '', funcao: p?.funcao ?? '', registro: p?.registro ?? '' });
  const [ativo, setAtivo] = useState(p?.ativo ?? true);
  const criar = useAcao('profissionais.criar', { sucesso: 'Profissional cadastrado' });
  const salvar = useAcao('profissionais.atualizar', { sucesso: 'Profissional salvo', aoDescartar: fechar });
  const enviar = async () => { if (p ? await salvar.enviar({ params: { id: p.id }, corpo: { ...f, ativo, versao: p.versao } }) : await criar.enviar({ corpo: f })) fechar(); };
  return <Dialogo aberto titulo={p ? 'Editar profissional' : 'Novo profissional'} aoFechar={fechar}><Formulario erros={p ? salvar.erros : criar.erros} className="gap-4" aoEnviar={() => void enviar()}><Texto rotulo="Nome completo" obrigatorio nome="nome" max={120} valor={f.nome} aoMudar={(nome) => setF({ ...f, nome })} /><Texto rotulo="Função" nome="funcao" max={100} valor={f.funcao} aoMudar={(funcao) => setF({ ...f, funcao })} /><Texto rotulo="Registro no conselho" nome="registro" max={60} valor={f.registro} aoMudar={(registro) => setF({ ...f, registro })} />{p && <Marcar rotulo="Ativo" ajuda="Inativo não pode ser escalado, mas continua no histórico." valor={ativo} aoMudar={setAtivo} />}<Botao type="submit" tom="principal" carregando={criar.enviando || salvar.enviando}>Salvar profissional</Botao></Formulario></Dialogo>;
}
function EditarCarro({ v, fechar }: { v?: Veiculo; fechar: () => void }) {
  const [f, setF] = useState({ descricao: v?.descricao ?? '', placa: v?.placa ?? '' });
  const [ativo, setAtivo] = useState(v?.ativo ?? true);
  const criar = useAcao('veiculos.criar', { sucesso: 'Veículo cadastrado' });
  const salvar = useAcao('veiculos.atualizar', { sucesso: 'Veículo salvo', aoDescartar: fechar });
  const enviar = async () => { if (v ? await salvar.enviar({ params: { id: v.id }, corpo: { ...f, ativo, versao: v.versao } }) : await criar.enviar({ corpo: f })) fechar(); };
  return <Dialogo aberto titulo={v ? 'Editar veículo' : 'Novo veículo'} aoFechar={fechar}><Formulario erros={v ? salvar.erros : criar.erros} className="gap-4" aoEnviar={() => void enviar()}><Texto rotulo="Descrição" obrigatorio nome="descricao" exemplo="Ex.: furgão branco" max={120} valor={f.descricao} aoMudar={(descricao) => setF({ ...f, descricao })} /><Texto rotulo="Placa" nome="placa" max={10} valor={f.placa} aoMudar={(placa) => setF({ ...f, placa })} />{v && <Marcar rotulo="Ativo" valor={ativo} aoMudar={setAtivo} />}<Botao type="submit" tom="principal" carregando={criar.enviando || salvar.enviando}>Salvar veículo</Botao></Formulario></Dialogo>;
}
