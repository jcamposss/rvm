import type { Sessao } from '@rrvm/shared';
import { useState } from 'react';
import { api } from '../api.ts';
import { type Erros, mensagemDe, useAcao } from '../nucleo/consulta.ts';
import { useTitulo } from '../nucleo/filtros.ts';
import { useAcesso, useSessao } from '../nucleo/sessao.tsx';
import { Botao, Recado } from '../ui/basicos.tsx';
import { Formulario, Marcar, Texto } from '../ui/campos.tsx';
import { Dialogo } from '../ui/dialogos.tsx';
import { MolduraSimples, useSair } from '../ui/moldura.tsx';
import { useNavigate } from 'react-router';

function FormularioEntrar({ emailInicial = '' }: { emailInicial?: string }) {
  const { entrar } = useAcesso();
  const [email, setEmail] = useState(emailInicial);
  const [senha, setSenha] = useState('');
  const [ver, setVer] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [falha, setFalha] = useState<string>();
  const [erros, setErros] = useState<Erros>({});
  const enviar = async () => {
    const e: Erros = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) e.email = 'Escreva o e-mail completo';
    if (!senha) e.senha = 'Escreva a senha';
    setErros(e); setFalha(undefined);
    if (Object.keys(e).length) return;
    setEnviando(true);
    try { entrar(await api('auth.entrar', { corpo: { email: email.trim(), senha } })); } catch (x) { setFalha(x instanceof TypeError ? 'Sem conexão com o servidor. Confira a internet e tente de novo.' : mensagemDe(x)); setEnviando(false); }
  };
  return (
    <>
      {falha && <div role="alert" className="mb-4"><Recado tom="vermelho">{falha}</Recado></div>}
      <Formulario erros={erros} aoEnviar={() => void enviar()} className="gap-4">
        <Texto rotulo="E-mail" nome="email" tipo="email" autoComplete="username" valor={email} aoMudar={setEmail} />
        <div><Texto rotulo="Senha" nome="senha" tipo={ver ? 'text' : 'password'} autoComplete="current-password" valor={senha} aoMudar={setSenha} /><Marcar rotulo="Mostrar a senha" valor={ver} aoMudar={setVer} /></div>
        <Botao type="submit" tom="principal" carregando={enviando}>Entrar</Botao>
      </Formulario>
      <p className="mt-2 text-tinta2">Esqueceu a senha? Peça uma nova ao administrador do sistema.</p>
    </>
  );
}
export function Entrar() {
  useTitulo('Entrar');
  return <MolduraSimples><h1 className="mb-5">Entrar no sistema</h1><FormularioEntrar /></MolduraSimples>;
}
/** Por cima da tela em uso: nada do que foi digitado se perde. Só fecha entrando. */
export function EntrarDeNovo({ sessao }: { sessao: Sessao }) {
  return (
    <Dialogo aberto titulo="Sua sessão terminou" semFechar aoFechar={() => {}}>
      <p>Entre de novo para continuar de onde parou. O que você digitou continua na tela; depois é só salvar.</p>
      <FormularioEntrar emailInicial={sessao.email} />
      <p className="text-tinta2">Se outra pessoa entrar, a tela de {sessao.nome} será fechada sem salvar.</p>
    </Dialogo>
  );
}
export function SemServidor() {
  const { recarregar } = useAcesso();
  return <MolduraSimples><h1 className="mb-3">Sem conexão com o sistema</h1><p className="mb-5">Confira a internet. Se ela estiver funcionando, o sistema pode estar em manutenção.</p><Botao tom="principal" onClick={() => void recarregar()}>Tentar de novo</Botao></MolduraSimples>;
}
export function TrocarSenha() {
  const s = useSessao();
  useTitulo('Trocar senha');
  const { recarregar } = useAcesso();
  const sair = useSair();
  const ir = useNavigate();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [repetida, setRepetida] = useState('');
  const [local, setLocal] = useState<Erros>({});
  const { enviar, enviando, erros } = useAcao('auth.trocarSenha', { sucesso: 'Senha trocada' });
  const salvar = async () => {
    const e: Erros = nova !== repetida ? { repetida: 'As duas senhas novas estão diferentes' } : {};
    setLocal(e);
    if (!Object.keys(e).length && (await enviar({ corpo: { atual, nova } }))) { await recarregar(); void ir('/', { replace: true }); }
  };
  return (
    <div className="max-w-sm">
      <h1 className="mb-2">{s.trocarSenha ? 'Crie a sua senha' : 'Trocar senha'}</h1>
      <p className="mb-5 text-tinta2">{s.trocarSenha ? 'Você entrou com uma senha provisória. Escolha uma que só você saiba.' : 'Os outros aparelhos em que você entrou vão pedir a senha nova.'}</p>
      <Formulario erros={{ ...erros, ...local }} aoEnviar={() => void salvar()} className="gap-4">
        <input type="text" autoComplete="username" value={s.email} readOnly hidden />
        <Texto rotulo={s.trocarSenha ? 'Senha provisória' : 'Senha atual'} nome="atual" tipo="password" autoComplete="current-password" valor={atual} aoMudar={setAtual} />
        <Texto rotulo="Senha nova" nome="nova" tipo="password" autoComplete="new-password" valor={nova} aoMudar={setNova} ajuda="Pelo menos 10 letras, números ou símbolos. Uma frase curta funciona bem." />
        <Texto rotulo="Repita a senha nova" nome="repetida" tipo="password" autoComplete="new-password" valor={repetida} aoMudar={setRepetida} />
        <Botao type="submit" tom="principal" carregando={enviando}>Salvar senha</Botao>
        {s.trocarSenha && <Botao tom="discreto" onClick={() => void sair()}>Sair da conta</Botao>}
      </Formulario>
    </div>
  );
}
