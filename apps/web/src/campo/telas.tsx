import {
  type CampoAtendimento, type CampoLista, equipamentosDaVisita, type EquipamentoRef, formatarDataHora, hojeSP, pendenciasParaConcluir, type RegistroCampo, somarDias,
} from '@rrvm/shared';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api, ErroApi } from '../api.ts';
import { useApi } from '../nucleo/consulta.ts';
import { diferencas } from '../nucleo/rotulos.ts';
import { useFiltros, useMidia, useTitulo } from '../nucleo/filtros.ts';
import { useSessao } from '../nucleo/sessao.tsx';
import { doCampoDataHora, formatarHora, iguais, juntar, paraCampoDataHora, plural } from '../nucleo/util.ts';
import { Alternar, Botao, BotaoArquivo, Cabecalho, Carregando, Consulta, Falha, Pagina, Recado, Selo, Vazio } from '../ui/basicos.tsx';
import { Texto } from '../ui/campos.tsx';
import { Dialogo, TabelaDiferencas, useDialogos } from '../ui/dialogos.tsx';
import { periodoAtendimento, SeloAtendimento } from '../ui/dominio.tsx';
import { Icone, type NomeIcone } from '../ui/icones.tsx';
import type { Envio } from './armazem.ts';
import { estadoLocal } from './fila.ts';
import { SecaoAssinaturas, SecaoAvarias, SecaoChecklist, SecaoDocumentos, SecaoEquipamento, SecaoFotos, SecaoHoras, SecaoLocal, SecaoServico, SecaoTestes } from './secoes.tsx';
import { type EstadoEnvio, fila, useAtendimentoCampo, useEnvios } from './uso.ts';

export type Campo = ReturnType<typeof useAtendimentoCampo>;
export type PropsSecao = { c: Campo; d: CampoAtendimento; /** Pode mexer no registro agora. */ edita: boolean };

/* ---------- Lista ---------- */
export function ListaCampo() {
  const { f, muda } = useFiltros({ situacao: 'abertos' });
  const abertos = f.situacao === 'abertos';
  const q = useApi('campo.listar', { query: { situacao: abertos ? 'abertos' : 'concluidos' } }, { intervalo: 120_000 });
  const [copia, setCopia] = useState<CampoLista[] | null>(null);
  const { envios } = useEnvios();
  useEffect(() => {
    if (!q.data || !abertos) return;
    void fila.guardarLista(q.data);
    // Baixa os atendimentos próximos para abrirem mesmo sem internet depois.
    void (async () => { for (const a of q.data.filter((x) => x.dataInicio <= somarDias(hojeSP(), 3)).slice(0, 10)) try { await fila.receber(await api('campo.obter', { params: { id: a.id } })); } catch { return; } })();
  }, [q.data, abertos]);
  useEffect(() => { if (q.isError) void fila.lista().then((l) => setCopia(l?.itens ?? null)); }, [q.isError]);
  const itens = q.data ?? (abertos ? copia : null);
  const hoje = hojeSP();
  const grupos: [string, CampoLista[]][] = abertos && itens ? [
    ['Em andamento', itens.filter((a) => a.estado !== 'encaminhado')],
    ['Atrasados', itens.filter((a) => a.estado === 'encaminhado' && a.dataFim < hoje)],
    ['Hoje', itens.filter((a) => a.estado === 'encaminhado' && a.dataInicio <= hoje && a.dataFim >= hoje)],
    ['Próximos dias', itens.filter((a) => a.dataInicio > hoje && a.estado === 'encaminhado')],
  ] : [['Concluídos', itens ?? []]];
  return (
    <Pagina>
      <Cabecalho titulo="Meus atendimentos" acoes={<Alternar rotulo="Situação" atual={f.situacao} aoMudar={(situacao) => muda({ situacao })} opcoes={[['abertos', 'Abertos'], ['concluidos', 'Concluídos']]} />} />
      {q.isError && copia && <Recado tom="amarelo" titulo="Sem internet">Mostrando a lista guardada neste aparelho. O que você registrar será enviado quando a conexão voltar.</Recado>}
      {!itens ? <Consulta q={q}>{() => null}</Consulta> : itens.length === 0 ? <Vazio titulo={abertos ? 'Nenhum atendimento para você' : 'Nada concluído ainda'}>{abertos ? 'Quando o Planejamento encaminhar um atendimento, ele aparece aqui.' : 'Os atendimentos que você concluir ficam guardados aqui.'}</Vazio>
        : grupos.filter(([, l]) => l.length).map(([t, l]) => (
          <section key={t} aria-label={t} className="grid gap-2.5"><h2>{t}</h2><ul className="grid gap-2.5 lg:grid-cols-2 xl:grid-cols-3">{l.map((a) => { const meus = envios.filter((e) => e.atendimentoId === a.id); return (
            <li key={a.id} className="relative rounded-[6px] border border-linha bg-folha p-4">
              <div className="flex items-start justify-between gap-3"><p className="condensado text-xl font-bold">{periodoAtendimento(a)}</p><SeloAtendimento estado={estadoLocal(a.estado, meus)} /></div>
              <Link to={`/campo/${a.id}`} className="mt-1 block text-[1.0625rem] font-semibold text-elo after:absolute after:inset-0">{a.cliente.nome}</Link>
              <p>{[...new Set(a.escopos.map((e) => e.servico))].join(', ')}</p>
              <p className="text-tinta2">{[a.cidade, a.os.numero, a.papel === 'auxiliar' && `com ${a.responsavel.nome}`].filter(Boolean).join(', ')}</p>
              {meus.length > 0 && <p className="mt-2 flex items-center gap-1.5 font-semibold text-amarelo"><Icone nome="aparelho" tam={18} />{plural(meus.length, 'envio pendente', 'envios pendentes')} neste aparelho</p>}
            </li>); })}</ul></section>
        ))}
    </Pagina>
  );
}

/* ---------- Situação do envio ---------- */
const ENVIO: Record<EstadoEnvio, { texto: string; icone: NomeIcone; cor: string }> = {
  enviado: { texto: 'Tudo enviado', icone: 'certo', cor: 'text-verde' }, aparelho: { texto: 'Salvo no aparelho', icone: 'aparelho', cor: 'text-amarelo' },
  enviando: { texto: 'Enviando…', icone: 'nuvem', cor: 'text-azul' }, atencao: { texto: 'Precisa de você', icone: 'alerta', cor: 'text-vermelho' },
};
const NOME_ENVIO: Record<Envio['tipo'], string> = {
  iniciar: 'início do atendimento', pausar: 'pausa', retomar: 'retomada', naoRealizado: 'aviso de não realizado', registro: 'registro do serviço', foto: 'foto', removerFoto: 'remoção de foto', ocorrencia: 'ocorrência',
  apontamento: 'horas e despesas', assinar: 'assinatura', dispensar: 'dispensa de assinatura', concluir: 'conclusão',
};
function PainelEnvio({ c }: { c: Campo }) {
  const [ver, setVer] = useState(false);
  const p = c.problema;
  const x = p?.problema;
  if (!p || !x) return c.situacao === 'sem_sessao' ? <Recado tom="vermelho" titulo="Sua sessão terminou">O que você registrou está guardado no aparelho. Entre de novo para enviar.</Recado> : null;
  const atual = x.tipo === 'conflito' ? (x.atual as Record<string, unknown>) : null;
  const minha = p.tipo === 'registro' ? (p.corpo.registro as Record<string, unknown>) : p.corpo;
  const linhas = atual ? diferencas(minha, p.tipo === 'registro' ? (atual.registro as Record<string, unknown>) : atual, iguais) : [];
  return (
    <>
      <div role="alert"><Recado tom="vermelho" titulo={x.tipo === 'conflito' ? 'Este atendimento mudou no sistema' : `O sistema não aceitou: ${NOME_ENVIO[p.tipo]}`} acao={<Botao onClick={() => setVer(true)}>{x.tipo === 'conflito' ? 'Comparar e escolher' : 'Resolver'}</Botao>}>
        {x.tipo === 'conflito' ? 'Alguém alterou os dados enquanto você estava sem conexão. Escolha qual versão vale.' : x.mensagem}
      </Recado></div>
      <Dialogo aberto={ver} largo titulo={x.tipo === 'conflito' ? 'Qual versão vale?' : 'Resolver envio'} aoFechar={() => setVer(false)}
        rodape={x.tipo === 'conflito'
          ? <><Botao onClick={() => { setVer(false); void fila.resolverConflito(p.id, 'servidor'); }}>Usar a do sistema</Botao><Botao tom="principal" onClick={() => { setVer(false); void fila.resolverConflito(p.id, 'minha'); }}>Usar a minha</Botao></>
          : <><Botao tom="perigo" onClick={() => { setVer(false); void fila.descartar(p.id).then(c.buscar); }}>Descartar este envio</Botao><Botao tom="principal" onClick={() => { setVer(false); void fila.tentarDeNovo(p.id); }}>Tentar de novo</Botao></>}>
        {x.tipo === 'conflito' ? (linhas.length ? <TabelaDiferencas linhas={linhas} /> : <p>A situação do atendimento no sistema mudou. Seu envio: {NOME_ENVIO[p.tipo]}.</p>)
          : <><p>{x.mensagem}</p>{x.campos && <ul className="list-disc pl-5">{x.campos.map((k) => <li key={k.caminho}>{k.mensagem}</li>)}</ul>}<p className="text-tinta2">Corrija e tente de novo. Os outros envios deste atendimento esperam por este.</p></>}
      </Dialogo>
    </>
  );
}

/* ---------- Momento (iniciar, pausar, concluir) ---------- */
type AcaoMomento = 'iniciar' | 'pausar' | 'retomar' | 'concluir';
const MOMENTO: Record<AcaoMomento, { titulo: string; botao: string; frase: string }> = {
  iniciar: { titulo: 'Iniciar atendimento', botao: 'Iniciar', frase: 'Início' }, pausar: { titulo: 'Pausar atendimento', botao: 'Pausar', frase: 'Pausa' },
  retomar: { titulo: 'Retomar atendimento', botao: 'Retomar', frase: 'Retomada' }, concluir: { titulo: 'Concluir atendimento', botao: 'Concluir', frase: 'Término' },
};
function DialogoMomento({ acao, d, fechar, confirmar }: { acao: AcaoMomento; d: CampoAtendimento; fechar: () => void; confirmar: (corpo: Record<string, unknown>) => void }) {
  const [agora] = useState(() => new Date().toISOString());
  const [corrigir, setCorrigir] = useState(false);
  const [quando, setQuando] = useState(() => paraCampoDataHora(agora));
  const [correcao, setCorrecao] = useState('');
  const [motivo, setMotivo] = useState('');
  const [erro, setErro] = useState<string>();
  const ok = () => {
    const em = corrigir ? doCampoDataHora(quando) : agora;
    if (!em) return setErro('Preencha data e hora.');
    if (Date.parse(em) > Date.now() + 60_000) return setErro('O horário não pode ser no futuro.');
    if (acao !== 'iniciar' && d.inicioReal && em < d.inicioReal) return setErro(`O horário não pode ser antes do início (${formatarDataHora(d.inicioReal)}).`);
    if (corrigir && Math.abs(Date.parse(em) - Date.parse(agora)) > 60_000 && correcao.trim().length < 5) return setErro('Explique por que o horário foi corrigido.');
    if (acao === 'pausar' && motivo.trim().length < 5) return setErro('Diga por que o atendimento parou.');
    confirmar({ em, emAparelho: agora, motivoCorrecao: corrigir ? correcao.trim() || null : null, ...(acao === 'pausar' ? { motivo: motivo.trim() } : {}) });
  };
  const m = MOMENTO[acao];
  return (
    <Dialogo aberto titulo={m.titulo} aoFechar={fechar} rodape={<><Botao onClick={fechar}>Voltar</Botao><Botao tom="principal" onClick={ok}>{m.botao}</Botao></>}>
      {!corrigir ? <div className="flex items-center justify-between gap-3"><p>{m.frase} às <span className="condensado text-3xl font-bold">{formatarHora(agora)}</span></p><Botao tom="discreto" onClick={() => setCorrigir(true)}>Corrigir horário</Botao></div>
        : <><Texto rotulo={m.frase} tipo="datetime-local" valor={quando} aoMudar={setQuando} /><Texto rotulo="Por que corrigir o horário?" valor={correcao} aoMudar={setCorrecao} max={500} exemplo="Ex.: esqueci de iniciar na chegada" /></>}
      {acao === 'pausar' && <Texto rotulo="Motivo da pausa" valor={motivo} aoMudar={setMotivo} max={500} linhas={2} exemplo="Ex.: aguardando peça" />}
      {acao === 'concluir' && <p className="text-tinta2">Depois de concluir, o registro fica fechado. Só o Planejamento pode reabrir.</p>}
      {erro && <p role="alert" className="font-semibold text-vermelho">{erro}</p>}
    </Dialogo>
  );
}

/** Sem repetir o que está em dois escopos. Cópia antiga guardada no aparelho não traz a lista. */
export const previstosDe = (d: CampoAtendimento): EquipamentoRef[] => [...new Map(d.detalhesEscopos.flatMap((e) => e.equipamentos ?? []).map((e) => [e.id, e])).values()];
/* ---------- Atendimento ---------- */
type IdSecao = 'local' | 'checklist' | 'equipamento' | 'servico' | 'testes' | 'fotos' | 'avarias' | 'horas' | 'documentos' | 'assinaturas';
const SECOES: { id: IdSecao; titulo: string; icone: NomeIcone; Tela: (p: PropsSecao) => ReactNode; resumo: (d: CampoAtendimento) => string }[] = [
  { id: 'local', titulo: 'Local e o que levar', icone: 'campo', Tela: SecaoLocal, resumo: (d) => [d.endereco?.cidade, d.contato?.nome].filter(Boolean).join(', ') || 'Endereço, contato e material' },
  { id: 'checklist', titulo: 'Checklist', icone: 'certo', Tela: SecaoChecklist, resumo: (d) => (d.checklist.length ? `${d.checklist.filter((i) => d.registro.checklist.some((x) => x.id === i.id && x.concluido)).length} de ${d.checklist.length} feitos` : 'Sem itens') },
  { id: 'equipamento', titulo: 'Equipamentos e relato', icone: 'servico', Tela: SecaoEquipamento, resumo: (d) => { const l = equipamentosDaVisita(d.registro, previstosDe(d)); return l.length ? `${l.filter((x) => x.atendido != null).length} de ${l.length} respondidos` : 'Nenhum informado'; } },
  { id: 'servico', titulo: 'Serviço executado', icone: 'editar', Tela: SecaoServico, resumo: (d) => (d.registro.descricao ? 'Descrito' : 'Falta descrever') },
  { id: 'testes', titulo: 'Testes', icone: 'indicador', Tela: SecaoTestes, resumo: (d) => (d.registro.testes.length ? plural(d.registro.testes.length, 'tipo de teste', 'tipos de teste') : 'Nenhum') },
  { id: 'fotos', titulo: 'Fotos', icone: 'camera', Tela: SecaoFotos, resumo: (d) => { const n = d.fotos.filter((f) => f.finalidade !== 'comprovante').length; return n ? `${n} de 30` : 'Nenhuma'; } },
  { id: 'avarias', titulo: 'Avarias e ocorrências', icone: 'alerta', Tela: SecaoAvarias, resumo: (d) => { const n = d.registro.avarias.length + d.ocorrencias.length; return n ? plural(n, 'registro', 'registros') : 'Nenhuma'; } },
  { id: 'horas', titulo: 'Horas, km e despesas', icone: 'relogio', Tela: SecaoHoras, resumo: (d) => { const n = d.apontamentos.reduce((s, a) => s + a.horas.length + a.deslocamentos.length + a.despesas.length, 0); return n ? plural(n, 'lançamento', 'lançamentos') : 'Nada lançado'; } },
  { id: 'documentos', titulo: 'Relatórios e certificados', icone: 'documento', Tela: SecaoDocumentos, resumo: (d) => (d.documentos.some((x) => x.estado === 'pendente') ? 'Há correção pedida' : d.documentos.length ? plural(d.documentos.length, 'documento', 'documentos') : 'Nenhum') },
  { id: 'assinaturas', titulo: 'Assinaturas', icone: 'assinar', Tela: SecaoAssinaturas, resumo: (d) => { const v = (p: string) => d.assinaturas.some((a) => a.papel === p && a.valida && a.revisao === d.revisao); return `Técnico: ${v('tecnico') ? 'assinado' : 'falta'}. Cliente: ${v('cliente') ? 'assinado' : d.dispensaCliente ? 'dispensado' : 'falta'}`; } },
];
const SECAO_DE: [RegExp, IdSecao][] = [[/^equipamentos/, 'equipamento'], [/^checklist/, 'checklist'], [/^(descricao|tipoServicoOutro|executados)/, 'servico'], [/^testes/, 'testes'], [/^avarias/, 'avarias'], [/^assinaturas/, 'assinaturas']];
const pendencias = (d: CampoAtendimento) => pendenciasParaConcluir(d.registro as RegistroCampo, {
  checklist: d.checklist, escopos: d.escopos, equipamentosPrevistos: previstosDe(d),
  assinaturaTecnicoValida: d.assinaturas.some((a) => a.papel === 'tecnico' && a.valida && a.revisao === d.revisao),
  clienteResolvido: !!d.dispensaCliente || d.assinaturas.some((a) => a.papel === 'cliente' && a.valida && a.revisao === d.revisao),
});

export function AtendimentoCampo() {
  const { id = '' } = useParams();
  const c = useAtendimentoCampo(id);
  if (c.atual) return <TelaAtendimento c={c} d={c.atual} />;
  if (c.erro) return <Pagina><Cabecalho titulo="Atendimento" voltar={{ para: '/campo', texto: 'Meus atendimentos' }} />{c.erro instanceof ErroApi ? <Falha erro={c.erro} /> : <Vazio titulo="Este atendimento não está no aparelho" acao={<Botao onClick={() => void c.buscar()}>Tentar de novo</Botao>}>Abra uma vez com internet para usar sem conexão depois.</Vazio>}</Pagina>;
  return <Carregando />;
}
/** O traço só é desenhado quando a visita termina nesta tela; ao reabrir depois, aparece pronto. */
const MarcaConcluido = ({ agora }: { agora: boolean }) => (
  <svg viewBox="0 0 48 48" className="size-14 shrink-0 text-verde" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="24" cy="24" r="21" pathLength="1" strokeDasharray="1" className={agora ? 'animate-[tracar_0.45s_ease-out]' : ''} />
    <path d="M14.5 25l6.5 6.5L34 18" pathLength="1" strokeDasharray="1" className={agora ? 'animate-[tracar_0.3s_ease-out_0.35s_backwards]' : ''} />
  </svg>
);
function TelaAtendimento({ c, d }: { c: Campo; d: CampoAtendimento }) {
  const [busca, setBusca] = useSearchParams();
  const largo = useMidia('(min-width: 64rem)');
  const [acao, setAcao] = useState<AcaoMomento | null>(null);
  const [faltam, setFaltam] = useState(false);
  const dialogos = useDialogos();
  const sessao = useSessao();
  useTitulo(d.cliente.nome);
  const aberta = SECOES.find((s) => s.id === busca.get('s')) ?? (largo ? SECOES[0]! : null);
  const ir = (s: IdSecao | null) => { void c.descarregar(); setBusca(s ? { s } : {}, { replace: !!busca.get('s') }); window.scrollTo(0, 0); };
  const executando = d.estado === 'em_andamento' || d.estado === 'pausado';
  const responde = d.papel === 'responsavel' || (d.papel == null && sessao.perfis.some((p) => p === 'admin' || p === 'planejamento'));
  const edita = executando && responde;
  const p = executando ? pendencias(d) : [];
  const n = aberta ? SECOES.indexOf(aberta) : -1;
  const proxima = SECOES[n + 1];
  const envio = ENVIO[c.estadoEnvio];
  const estadoAoAbrir = useRef(d.estado);
  const concluiuAgora = d.estado === 'concluido' && estadoAoAbrir.current !== 'concluido';
  // O botão de concluir fica no fim da tela: sobe para a pessoa ver que terminou.
  useEffect(() => { if (concluiuAgora) window.scrollTo(0, 0); }, [concluiuAgora]);

  const naoRealizado = async () => {
    const r = await dialogos.perguntar({ titulo: 'O atendimento não pôde ser feito?', texto: 'O Planejamento será avisado para marcar uma nova visita. Este atendimento será encerrado.', acao: 'Registrar', perigo: true, motivo: 'obrigatorio', rotuloMotivo: 'O que aconteceu?' });
    if (r) await c.agir('naoRealizado', { motivo: r.motivo });
  };
  const indice = (
    <nav aria-label="Partes do atendimento"><ul className="overflow-hidden rounded-[6px] border border-linha bg-folha">
      {SECOES.map((s) => { const falta = p.some((x) => SECAO_DE.some(([re, alvo]) => alvo === s.id && re.test(x.caminho))); return (
        <li key={s.id} className="border-b border-linha last:border-0"><button type="button" aria-current={largo && aberta?.id === s.id ? 'true' : undefined} onClick={() => ir(s.id)} className={juntar('flex min-h-16 w-full items-center gap-3 border-l-4 px-3.5 py-2 text-left lg:min-h-13', largo && aberta?.id === s.id ? 'border-verde-cheio bg-realce' : 'border-transparent')}>
          <Icone nome={s.icone} className="text-elo" /><span className="min-w-0 flex-1"><span className="block font-semibold">{s.titulo}</span><span className="block text-[0.875rem] text-tinta2">{s.resumo(d)}</span></span>
          {falta ? <Selo tom="amarelo">Falta</Selo> : null}<Icone nome="avancar" tam={18} className="text-tinta2" />
        </button></li>); })}
    </ul></nav>
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 pb-6">
      <div className="flex items-center justify-between gap-2">
        {aberta && !largo ? <button type="button" onClick={() => ir(null)} className="-ml-1 inline-flex min-h-11 items-center gap-1 font-semibold text-elo"><Icone nome="voltar" tam={18} />Todas as partes</button> : <Link to="/campo" className="-ml-1 inline-flex min-h-11 items-center gap-1 font-semibold text-elo"><Icone nome="voltar" tam={18} />Meus atendimentos</Link>}
        <p role="status" className={juntar('inline-flex items-center gap-1.5 font-semibold', envio.cor)}><Icone nome={envio.icone} tam={18} />{envio.texto}</p>
      </div>
      <div className={aberta && !largo ? 'hidden' : ''}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h1>{d.cliente.nome}</h1><SeloAtendimento estado={d.estado} /></div>
        <p className="mt-1">{d.escopos.map((e) => `${e.codigo} ${e.servico}`).join(', ')}</p>
        <p className="text-tinta2">{periodoAtendimento(d)}. {d.os.numero}{d.inicioReal && `. Iniciado ${formatarDataHora(d.inicioReal)}`}{d.terminoReal && `. Terminado ${formatarDataHora(d.terminoReal)}`}</p>
      </div>
      <PainelEnvio c={c} />
      {c.foraDaEquipe && <Recado tom="vermelho" titulo="Este atendimento não está mais com você">O Planejamento recolheu ou trocou a equipe. O que está abaixo é a cópia guardada no aparelho.</Recado>}
      {d.papel === 'auxiliar' && <Recado>Você é auxiliar neste atendimento: pode enviar fotos e lançar as suas horas. {d.responsavel.nome} registra o restante.</Recado>}
      {d.estado === 'concluido' && <div className="flex items-center gap-3"><MarcaConcluido agora={concluiuAgora} /><div className="min-w-0 flex-1"><Recado tom="verde" titulo="Atendimento concluído" acao={c.estadoEnvio === 'enviado' && <BotaoArquivo rota="atendimentos.pdf" params={{ id: d.id }} icone="documento">Ver a OS em PDF</BotaoArquivo>}>{c.estadoEnvio === 'enviado' ? 'O registro está fechado. Se algo precisa mudar, fale com o Planejamento.' : 'Mantenha o aparelho ligado até tudo ser enviado.'}</Recado></div></div>}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        {(largo || !aberta) && indice}
        {aberta && (
          <section aria-labelledby="titulo-secao" className="grid content-start gap-4">
            <h2 id="titulo-secao" className="text-[1.5rem]">{aberta.titulo}</h2>
            {!executando && d.estado === 'encaminhado' && aberta.id !== 'local' && <Recado tom="amarelo">Inicie o atendimento para preencher esta parte.</Recado>}
            <aberta.Tela key={aberta.id} c={c} d={d} edita={edita} />
            {proxima && !largo && <Botao onClick={() => ir(proxima.id)} className="justify-between">Próxima: {proxima.titulo}<Icone nome="avancar" tam={18} /></Botao>}
          </section>
        )}
      </div>
      {responde && ['encaminhado', 'em_andamento', 'pausado'].includes(d.estado) && !c.foraDaEquipe && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-linha bg-folha px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:sticky lg:rounded-[6px] lg:border">
          <div className="mx-auto flex max-w-xl gap-2 *:min-h-13 *:flex-1 lg:mx-0">
            {d.estado === 'encaminhado' && <><Botao onClick={() => void naoRealizado()}>Não foi possível</Botao><Botao tom="principal" icone="iniciar" className="grow-[2]!" onClick={() => setAcao('iniciar')}>Iniciar</Botao></>}
            {d.estado === 'em_andamento' && <><Botao icone="pausar" onClick={() => setAcao('pausar')}>Pausar</Botao><Botao tom="principal" icone="certo" className="grow-[2]!" onClick={() => { void c.descarregar(); if (p.length) setFaltam(true); else setAcao('concluir'); }}>{p.length ? `Concluir (faltam ${p.length})` : 'Concluir'}</Botao></>}
            {d.estado === 'pausado' && <Botao tom="principal" icone="iniciar" onClick={() => setAcao('retomar')}>Retomar atendimento</Botao>}
          </div>
        </div>
      )}
      {acao && <DialogoMomento acao={acao} d={d} fechar={() => setAcao(null)} confirmar={(corpo) => { const a = acao; setAcao(null); void c.agir(a, corpo); }} />}
      <Dialogo aberto={faltam} titulo="Antes de concluir" aoFechar={() => setFaltam(false)}>
        <ul className="grid gap-2">{p.map((x) => { const alvo = SECAO_DE.find(([re]) => re.test(x.caminho))?.[1] ?? 'servico'; return <li key={x.caminho}><button type="button" className="flex min-h-12 w-full items-center gap-3 rounded-[4px] border border-linha px-3 py-2 text-left font-medium" onClick={() => { setFaltam(false); ir(alvo); }}><span className="flex-1">{x.mensagem}</span><Icone nome="avancar" tam={18} className="text-elo" /></button></li>; })}</ul>
      </Dialogo>
    </div>
  );
}
