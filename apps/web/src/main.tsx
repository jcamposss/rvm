import { QueryClientProvider } from '@tanstack/react-query';
import type { Permissao } from '@rrvm/shared';
import { type ComponentType, lazy, type ReactNode, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import './estilos.css';
import { clienteConsultas } from './nucleo/consulta.ts';
import { ProvedorSessao, soCampo, useAcesso, usePode, useSessao } from './nucleo/sessao.tsx';
import { Entrar, EntrarDeNovo, SemServidor, TrocarSenha } from './paginas/acesso.tsx';
import { SemAcesso, Vazio } from './ui/basicos.tsx';
import { ProvedorDialogos } from './ui/dialogos.tsx';
import { Moldura, MolduraSimples } from './ui/moldura.tsx';
import { Limite } from './ui/limite.tsx';

/** Cada área é um arquivo separado, baixado só quando alguém abre. */
const parte = <M, K extends keyof M>(carregar: () => Promise<M>, nome: K) => lazy(async () => ({ default: (await carregar())[nome] as ComponentType }));
const inicio = () => import('./paginas/inicio.tsx');
const clientes = () => import('./paginas/clientes.tsx');
const equipamento = () => import('./paginas/equipamento.tsx');
const servicos = () => import('./paginas/servicos.tsx');
const propostas = () => import('./paginas/propostas.tsx');
const os = () => import('./paginas/os.tsx');
const escopo = () => import('./paginas/escopo.tsx');
const planejamento = () => import('./paginas/planejamento.tsx');
const agenda = () => import('./paginas/agenda.tsx');
const atendimento = () => import('./paginas/atendimento.tsx');
const equipe = () => import('./paginas/equipe.tsx');
const campo = () => import('./campo/telas.tsx');
const suporte = () => import('./paginas/suporte.tsx');
const controladoria = () => import('./paginas/controladoria.tsx');
const custos = () => import('./paginas/custos.tsx');
const qualidade = () => import('./paginas/qualidade.tsx');
const admin = () => import('./paginas/administracao.tsx');
const importador = () => import('./paginas/importador.tsx');

/** O terceiro valor é o que o perfil precisa para abrir a tela pelo endereço. A API confere de novo em cada pedido. */
const TELAS: [string, ComponentType, Permissao?][] = [
  ['clientes', parte(clientes, 'Clientes'), 'clientes:ler'], ['clientes/novo', parte(clientes, 'NovoCliente'), 'clientes:alterar'], ['clientes/:id', parte(clientes, 'VerCliente'), 'clientes:ler'], ['clientes/:id/editar', parte(clientes, 'EditarCliente'), 'clientes:alterar'],
  ['equipamentos/:id', parte(equipamento, 'VerEquipamento'), 'clientes:ler'],
  ['servicos', parte(servicos, 'Servicos'), 'catalogo:ler'], ['servicos/novo', parte(servicos, 'NovoServico'), 'catalogo:alterar'], ['servicos/:id', parte(servicos, 'EditarServico'), 'catalogo:ler'],
  ['propostas', parte(propostas, 'Propostas'), 'precos:ler'], ['propostas/nova', parte(propostas, 'NovaProposta'), 'precos:alterar'], ['propostas/:id', parte(propostas, 'VerProposta'), 'precos:ler'], ['propostas/:id/editar', parte(propostas, 'EditarProposta'), 'precos:alterar'], ['propostas/:id/revisoes/:revisao', parte(propostas, 'VerRevisao'), 'precos:ler'],
  ['os', parte(os, 'ListaOs'), 'escopos:ler'], ['os/:id', parte(os, 'VerOs'), 'escopos:ler'], ['escopos/:id', parte(escopo, 'VerEscopo'), 'escopos:ler'], ['escopos/:id/editar', parte(escopo, 'EditarEscopo'), 'escopos:alterar'],
  ['planejamento', parte(planejamento, 'Planejamento'), 'escopos:ler'], ['agenda', parte(agenda, 'Agenda'), 'agenda:ler'], ['equipe', parte(equipe, 'Equipe'), 'agenda:ler'],
  ['atendimentos/novo', parte(atendimento, 'NovoAtendimento'), 'agenda:alterar'], ['atendimentos/:id', parte(atendimento, 'VerAtendimento'), 'execucao:ler'], ['atendimentos/:id/editar', parte(atendimento, 'EditarAtendimento'), 'agenda:alterar'],
  ['suporte', parte(suporte, 'Suporte'), 'documentos:ler'], ['documentos', parte(suporte, 'Documentos'), 'documentos:ler'], ['documentos/:id', parte(suporte, 'VerDocumento'), 'documentos:ler'],
  ['faturamento', parte(controladoria, 'Faturamento'), 'escopo_valor:ler'], ['notas', parte(controladoria, 'Notas'), 'notas:ler'], ['notas/nova', parte(controladoria, 'NovaNota'), 'notas:alterar'], ['notas/:id', parte(controladoria, 'VerNota'), 'notas:ler'], ['notas/:id/editar', parte(controladoria, 'EditarNota'), 'notas:alterar'], ['despesas', parte(controladoria, 'Despesas'), 'apontamentos:ler'],
  ['custos', parte(custos, 'Custos'), 'custos:ler'], ['custos/tarifas', parte(custos, 'Tarifas'), 'custos:ler'], ['custos/os/:id', parte(custos, 'CustoDaOs'), 'custos:ler'], ['custos/:id', parte(custos, 'CustoDoEscopo'), 'custos:ler'],
  ['indicadores', parte(qualidade, 'Indicadores'), 'indicadores:ler'], ['indicadores/:codigo', parte(qualidade, 'VerIndicador'), 'indicadores:ler'], ['meta-vendas', parte(qualidade, 'MetaVendas'), 'meta_vendas:ler'],
  ['usuarios', parte(admin, 'Usuarios'), 'administracao:ler'], ['configuracao', parte(admin, 'Configuracao'), 'administracao:ler'], ['auditoria', parte(admin, 'Auditoria'), 'auditoria:ler'], ['notificacoes', parte(admin, 'Notificacoes')],
  ['importacoes', parte(importador, 'Importacoes'), 'administracao:ler'], ['importacoes/:id', parte(importador, 'VerImportacao'), 'administracao:ler'],
  ['campo', parte(campo, 'ListaCampo')], ['campo/:id', parte(campo, 'AtendimentoCampo')], ['senha', TrocarSenha],
];
const Porta = ({ exige, children }: { exige?: Permissao; children: ReactNode }) => (!usePode()(exige ?? []) && exige ? <SemAcesso /> : <>{children}</>);
const Inicio = parte(inicio, 'Inicio');
const Raiz = () => (soCampo(useSessao().perfis) ? <Navigate to="/campo" replace /> : <Inicio />);
const NaoExiste = () => <Vazio titulo="Esta página não existe">O endereço pode ter mudado. Use o menu ou a busca para achar o que precisa.</Vazio>;

function Sistema() {
  const { estado } = useAcesso();
  if (estado.fase === 'carregando') return <div className="grid min-h-dvh place-content-center text-tinta2" role="status">Abrindo o sistema…</div>;
  if (estado.fase === 'sem_servidor') return <SemServidor />;
  if (estado.fase === 'fora') return <Entrar />;
  if (estado.sessao.trocarSenha) return <><MolduraSimples><TrocarSenha /></MolduraSimples>{estado.expirou && <EntrarDeNovo sessao={estado.sessao} />}</>;
  return (
    <>
    {/* A chave troca a tela inteira se entrar outra pessoa. */}
    <Routes key={estado.sessao.id}><Route element={<Moldura />}>
      <Route index element={<Raiz />} />
      {TELAS.map(([caminho, Tela, exige]) => <Route key={caminho} path={caminho} element={<Limite key={caminho}><Porta exige={exige}><Tela /></Porta></Limite>} />)}
      <Route path="*" element={<NaoExiste />} />
    </Route></Routes>
    {estado.expirou && <EntrarDeNovo sessao={estado.sessao} />}
    </>
  );
}
createRoot(document.getElementById('root')!).render(
  <StrictMode><QueryClientProvider client={clienteConsultas}><BrowserRouter><ProvedorDialogos><ProvedorSessao><Suspense><Sistema /></Suspense></ProvedorSessao></ProvedorDialogos></BrowserRouter></QueryClientProvider></StrictMode>,
);
if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));
