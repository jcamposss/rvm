import { type Configuracao as Conf, type Entidade, formatarCpfCnpj, formatarDataHora, type Notificacao, type Perfil, PERFIS, type RegistroAuditoria, ROTULO_NOTIFICACAO, ROTULO_PERFIL, type Usuario } from '@rrvm/shared';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { diferencas, OPCOES_ENTIDADE, resumir, RESUMO_PERFIL, rotuloCampo } from '../nucleo/rotulos.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { iguais, juntar } from '../nucleo/util.ts';
import { Botao, Cabecalho, Consulta, Pagina, Secao, Selo, Vazio } from '../ui/basicos.tsx';
import { BarraSalvar, Formulario, Marcar, Numero, Selecao, Texto } from '../ui/campos.tsx';
import { Dialogo } from '../ui/dialogos.tsx';
import { Filtros, Lista, ListaPaginada } from '../ui/lista.tsx';

/* ---------- Usuários ---------- */
export function Usuarios() {
  const { f, muda, limpar, ativos } = useFiltros({ q: '', ativo: 'true' });
  const q = useApi('usuarios.listar', { query: { q: f.q || undefined, ativo: f.ativo === 'todos' ? undefined : f.ativo } }, { manter: true });
  const [editar, setEditar] = useState<Usuario | 'novo' | null>(null);
  const [senha, setSenha] = useState<Usuario | null>(null);
  return (
    <Pagina>
      <Cabecalho titulo="Usuários" sub="Uma pessoa pode ter mais de um perfil. Vale a soma do que cada um permite." acoes={<Botao tom="principal" icone="mais" onClick={() => setEditar('novo')}>Novo usuário</Botao>} />
      <Filtros q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Nome ou e-mail" ativos={ativos} limpar={limpar} total={q.data?.length} nomes={['usuário', 'usuários']}><Selecao rotulo="Situação" valor={f.ativo} opcoes={[['true', 'Ativos'], ['false', 'Inativos'], ['todos', 'Todos']]} aoMudar={(ativo) => muda({ ativo })} /></Filtros>
      <Consulta q={q}>{(l) => l.length ? <Lista rotulo="Usuários" itens={l} chave={(u) => u.id} acoes={(u) => <><Botao tom="discreto" aria-label={`Nova senha para ${u.nome}`} onClick={() => setSenha(u)}>Nova senha</Botao><Botao aria-label={`Editar ${u.nome}`} onClick={() => setEditar(u)}>Editar</Botao></>} colunas={[
        { titulo: 'Nome', cartao: 'titulo', ver: (u) => <><span className="font-semibold">{u.nome}</span><span className="block text-[0.875rem] font-normal break-all text-tinta2">{u.email}</span></> }, { titulo: 'Perfis', ver: (u) => u.perfis.map((p) => ROTULO_PERFIL[p]).join(', ') }, { titulo: 'Profissional', larga: true, ver: (u) => u.profissional?.nome }, { titulo: 'Último acesso', ver: (u) => (u.ultimoAcesso ? formatarDataHora(u.ultimoAcesso) : <span className="text-tinta2">Nunca entrou</span>) }, { titulo: 'Situação', cartao: 'canto', ver: (u) => <Selo tom={u.ativo ? 'verde' : 'neutro'}>{u.ativo ? 'Ativo' : 'Inativo'}</Selo> },
      ]} /> : <Vazio titulo="Ninguém com estes filtros" />}</Consulta>
      {editar && <EditarUsuario u={editar === 'novo' ? undefined : editar} fechar={() => setEditar(null)} />}
      {senha && <NovaSenha u={senha} fechar={() => setSenha(null)} />}
    </Pagina>
  );
}
function EditarUsuario({ u, fechar }: { u?: Usuario; fechar: () => void }) {
  const [f, setF] = useState({ nome: u?.nome ?? '', email: u?.email ?? '', perfis: (u?.perfis ?? []) as Perfil[], profissionalId: u?.profissional?.id ?? '' });
  const [senhaInicial, setSenha] = useState('');
  const [ativo, setAtivo] = useState(u?.ativo ?? true);
  const equipe = useApi('profissionais.listar', { query: {} });
  const criar = useAcao('usuarios.criar', { sucesso: 'Usuário criado' });
  const salvar = useAcao('usuarios.atualizar', { sucesso: 'Usuário salvo', aoDescartar: fechar });
  const erros = u ? salvar.erros : criar.erros;
  const enviar = async () => { const corpo = { ...f, profissionalId: f.profissionalId || null }; if (u ? await salvar.enviar({ params: { id: u.id }, corpo: { ...corpo, ativo, versao: u.versao } }) : await criar.enviar({ corpo: { ...corpo, senhaInicial } })) fechar(); };
  return <Dialogo aberto largo titulo={u ? 'Editar usuário' : 'Novo usuário'} aoFechar={fechar}><Formulario erros={erros} className="gap-4" aoEnviar={() => void enviar()}>
    <div className="grid gap-3 sm:grid-cols-2"><Texto rotulo="Nome" obrigatorio nome="nome" max={120} valor={f.nome} aoMudar={(nome) => setF({ ...f, nome })} /><Texto rotulo="E-mail" obrigatorio tipo="email" nome="email" max={200} valor={f.email} aoMudar={(email) => setF({ ...f, email })} /></div>
    <fieldset><legend className="mb-1 font-medium">Perfis</legend><div className="grid gap-x-5 sm:grid-cols-2">{PERFIS.map((p) => <Marcar key={p} rotulo={ROTULO_PERFIL[p]} ajuda={RESUMO_PERFIL[p]} valor={f.perfis.includes(p)} aoMudar={(v) => setF({ ...f, perfis: v ? [...f.perfis, p] : f.perfis.filter((x) => x !== p) })} />)}</div>{erros.perfis && <p className="mt-1 font-medium text-vermelho">{erros.perfis}</p>}</fieldset>
    <Selecao rotulo="Profissional da equipe" nome="profissionalId" vazio={f.perfis.includes('tecnico') ? 'Criar um com o mesmo nome' : 'Nenhum'} valor={f.profissionalId} opcoes={(equipe.data ?? []).map((p) => [p.id, p.nome] as const)} aoMudar={(profissionalId) => setF({ ...f, profissionalId })} ajuda="Liga o usuário às visitas marcadas para ele." />
    {u ? <Marcar rotulo="Pode entrar no sistema" ajuda="Desmarcar encerra o acesso na hora." valor={ativo} aoMudar={setAtivo} /> : <Texto rotulo="Senha provisória" obrigatorio nome="senhaInicial" max={200} valor={senhaInicial} aoMudar={setSenha} ajuda="Pelo menos 10 letras ou números. A pessoa troca no primeiro acesso." />}
    <Botao type="submit" tom="principal" carregando={criar.enviando || salvar.enviando}>{u ? 'Salvar usuário' : 'Criar usuário'}</Botao></Formulario></Dialogo>;
}
function NovaSenha({ u, fechar }: { u: Usuario; fechar: () => void }) {
  const [senhaInicial, setSenha] = useState('');
  const a = useAcao('usuarios.redefinirSenha', { sucesso: 'Senha provisória criada' });
  return <Dialogo aberto titulo={`Nova senha para ${u.nome}`} aoFechar={fechar}><Formulario erros={a.erros} className="gap-4" aoEnviar={() => void a.enviar({ params: { id: u.id }, corpo: { senhaInicial } }).then((r) => r && fechar())}><p>As sessões abertas serão encerradas. A pessoa terá de criar uma senha própria ao entrar.</p><Texto rotulo="Senha provisória" nome="senhaInicial" max={200} valor={senhaInicial} aoMudar={setSenha} /><Botao type="submit" tom="principal" carregando={a.enviando}>Criar senha provisória</Botao></Formulario></Dialogo>;
}

/* ---------- Configuração ---------- */
export function Configuracao() {
  const q = useApi('configuracao.obter');
  const [vez, setVez] = useState(0);
  return <Pagina estreita><Cabecalho titulo="Configuração" /><Consulta q={q}>{(c) => <EditorConf key={`${vez}-${c.versao}`} c={c} aoDescartar={() => setVez(vez + 1)} />}</Consulta></Pagina>;
}
function EditorConf({ c, aoDescartar }: { c: Conf; aoDescartar: () => void }) {
  const [e, setE] = useState({ razaoSocial: c.empresa.razaoSocial, cnpj: formatarCpfCnpj(c.empresa.cnpj), endereco: c.empresa.endereco ?? '', telefone: c.empresa.telefone ?? '', email: c.empresa.email ?? '' });
  const [n, setN] = useState({ p: c.proximoNumeroProposta as number | null, o: c.proximoNumeroOs as number | null });
  const [texto, setTexto] = useState(c.textoAceite);
  const a = useAcao('configuracao.salvar', { sucesso: 'Configuração salva', aoDescartar });
  return (
    <Formulario erros={a.erros} aoEnviar={() => void a.enviar({ corpo: { versao: c.versao, empresa: e, proximoNumeroProposta: n.p ?? 0, proximoNumeroOs: n.o ?? 0, textoAceite: texto } })}>
      <Secao titulo="Dados da empresa" sub="Saem no cabeçalho dos PDFs."><div className="grid gap-4 sm:grid-cols-2"><Texto rotulo="Razão social" obrigatorio nome="empresa.razaoSocial" max={200} valor={e.razaoSocial} aoMudar={(razaoSocial) => setE({ ...e, razaoSocial })} /><Texto rotulo="CNPJ" nome="empresa.cnpj" documento="cnpj" max={30} valor={e.cnpj} aoMudar={(cnpj) => setE({ ...e, cnpj })} /><Texto className="sm:col-span-2" rotulo="Endereço" nome="empresa.endereco" max={300} valor={e.endereco} aoMudar={(endereco) => setE({ ...e, endereco })} /><Texto rotulo="Telefone" tipo="tel" nome="empresa.telefone" max={40} valor={e.telefone} aoMudar={(telefone) => setE({ ...e, telefone })} /><Texto rotulo="E-mail" tipo="email" nome="empresa.email" max={200} valor={e.email} aoMudar={(email) => setE({ ...e, email })} /></div></Secao>
      <Secao titulo="Numeração" sub="Só dá para avançar. Números já usados não se repetem."><div className="grid max-w-md grid-cols-2 gap-4"><Numero rotulo="Próxima proposta" nome="proximoNumeroProposta" valor={n.p} aoMudar={(p) => setN({ ...n, p })} /><Numero rotulo="Próxima OS" nome="proximoNumeroOs" valor={n.o} aoMudar={(o) => setN({ ...n, o })} /></div></Secao>
      <Secao titulo="Texto de aceite do cliente" sub={`Aparece para quem assina a OS. Versão atual: ${c.textoAceiteVersao}.`}><Texto rotulo="Texto" semRotulo nome="textoAceite" linhas={6} max={2000} valor={texto} aoMudar={setTexto} ajuda="Mudar cria uma versão nova. As assinaturas antigas guardam o texto que foi aceito." /></Secao>
      <BarraSalvar enviando={a.enviando} texto="Salvar configuração" />
    </Formulario>
  );
}

/* ---------- Auditoria ---------- */
const ACAO: Record<RegistroAuditoria['acao'], string> = { criar: 'Criou', alterar: 'Alterou', excluir: 'Excluiu', transicao: 'Mudou a situação', entrar: 'Entrou', entrar_falhou: 'Tentou entrar', sair: 'Saiu', exportar: 'Exportou', acessar_sensivel: 'Abriu documento sensível' };
export function Auditoria() {
  const pode = usePode();
  const { f, pagina, muda, irPara, limpar, ativos } = useFiltros({ entidade: '', entidadeId: '', usuarioId: '', de: '', ate: '' });
  const query = { entidade: (f.entidade || undefined) as Entidade | undefined, entidadeId: f.entidadeId || undefined, usuarioId: f.usuarioId || undefined, de: f.de || undefined, ate: f.ate || undefined };
  const q = useApi('auditoria.listar', { query: { ...query, pagina } }, { manter: true });
  const usuarios = useApi('usuarios.listar', { query: {} }, { ativo: pode('administracao:ler') });
  const [ver, setVer] = useState<RegistroAuditoria | null>(null);
  const antes = ver?.antes ?? {}, depois = ver?.depois ?? {};
  const mudou = diferencas(depois, { ...Object.fromEntries(Object.keys(depois).map((k) => [k, null])), ...antes }, iguais);
  return (
    <Pagina>
      <Cabecalho titulo="Auditoria" sub="Quem fez o quê e quando. Ninguém altera nem apaga estes registros." />
      <Filtros ativos={ativos} limpar={limpar} total={q.data?.total} nomes={['registro', 'registros']} csv={{ rota: 'auditoria.csv', query }}>
        <Selecao rotulo="Assunto" vazio="Todos" valor={f.entidade} opcoes={OPCOES_ENTIDADE} aoMudar={(entidade) => muda({ entidade, entidadeId: '' })} />{pode('administracao:ler') && <Selecao rotulo="Pessoa" vazio="Todas" valor={f.usuarioId} opcoes={(usuarios.data ?? []).map((u) => [u.id, u.nome] as const)} aoMudar={(usuarioId) => muda({ usuarioId })} />}<Texto rotulo="Desde" tipo="date" valor={f.de} aoMudar={(de) => muda({ de })} /><Texto rotulo="Até" tipo="date" valor={f.ate} aoMudar={(ate) => muda({ ate })} />
      </Filtros>
      <ListaPaginada q={q} irPara={irPara} filtrando={ativos > 0} limpar={limpar} vazio={<Vazio titulo="Nenhum registro" />}>{(itens) => <Lista rotulo="Auditoria" itens={itens} chave={(r) => r.id} acoes={(r) => (r.antes || r.depois) && <Botao tom="discreto" aria-label={`Detalhes: ${r.resumo}`} onClick={() => setVer(r)}>Detalhes</Botao>} colunas={[
        { titulo: 'Quando', cartao: 'canto', ver: (r) => <span className="whitespace-nowrap">{formatarDataHora(r.em)}</span> }, { titulo: 'Quem', cartao: 'titulo', ver: (r) => <span className="font-semibold">{r.usuario ?? 'Sistema'}</span> }, { titulo: 'Ação', ver: (r) => ACAO[r.acao] }, { titulo: 'O quê', ver: (r) => r.resumo }, { titulo: 'Motivo', larga: true, ver: (r) => r.motivo }]} />}</ListaPaginada>
      <Dialogo aberto={!!ver} largo titulo={ver?.resumo ?? ''} aoFechar={() => setVer(null)}>{ver && <><p className="text-tinta2">{ver.usuario ?? 'Sistema'}, {formatarDataHora(ver.em)}</p>{ver.motivo && <p>Motivo: {ver.motivo}</p>}
        <div className="grid gap-2">{mudou.map((d) => <div key={d.rotulo} className="grid gap-x-4 border-t border-linha pt-2 sm:grid-cols-[10rem_1fr_1fr]"><b>{d.rotulo}</b><p><span className="block text-[0.8125rem] text-tinta2">Antes</span>{d.atual || 'Vazio'}</p><p><span className="block text-[0.8125rem] text-tinta2">Depois</span>{d.minha || 'Vazio'}</p></div>)}{!mudou.length && Object.entries({ ...antes, ...depois }).filter(([k]) => !/id$/i.test(k)).map(([k, v]) => <p key={k}><b>{rotuloCampo(k)}:</b> {resumir(k, v) || 'Vazio'}</p>)}</div></>}</Dialogo>
    </Pagina>
  );
}

/* ---------- Avisos ---------- */
export function Notificacoes() {
  const ir = useNavigate();
  const { f, pagina, muda, irPara, limpar } = useFiltros({ naoLidas: '' });
  const q = useApi('notificacoes.listar', { query: { naoLidas: f.naoLidas || undefined, pagina } }, { manter: true });
  const ler = useAcao('notificacoes.ler');
  const todas = useAcao('notificacoes.lerTodas', { sucesso: 'Todos marcados como lidos' });
  const abrir = async (n: Notificacao) => { if (!n.lida) await ler.enviar({ params: { id: n.id } }); if (n.link) void ir(n.link); };
  return (
    <Pagina estreita>
      <Cabecalho titulo="Avisos" acoes={!!q.data?.naoLidas && <Botao icone="certo" carregando={todas.enviando} onClick={() => void todas.enviar()}>Marcar todos como lidos</Botao>} />
      <Marcar rotulo="Só os não lidos" valor={f.naoLidas === 'true'} aoMudar={(v) => muda({ naoLidas: v ? 'true' : '' })} />
      <ListaPaginada q={q} irPara={irPara} limpar={limpar} vazio={<Vazio titulo={f.naoLidas ? 'Você já leu tudo' : 'Nenhum aviso ainda'} />}>{(itens) => <ul className="overflow-hidden rounded-[6px] border border-linha bg-folha">{itens.map((n) => <li key={n.id} className="border-b border-linha last:border-0"><button type="button" onClick={() => void abrir(n)} className={juntar('flex min-h-14 w-full flex-wrap items-baseline justify-between gap-x-4 border-l-4 px-4 py-3 text-left hover:bg-realce', n.lida ? 'border-transparent' : 'border-marca')}><span className="min-w-0 flex-1 basis-64"><span className={n.lida ? '' : 'font-bold'}>{n.titulo}</span>{!n.lida && <span className="sr-only"> (não lido)</span>}{n.texto && <span className="block text-tinta2">{n.texto}</span>}</span><span className="text-[0.8125rem] text-tinta2">{n.titulo !== ROTULO_NOTIFICACAO[n.tipo] && `${ROTULO_NOTIFICACAO[n.tipo]}, `}{formatarDataHora(n.criadoEm)}</span></button></li>)}</ul>}</ListaPaginada>
    </Pagina>
  );
}
