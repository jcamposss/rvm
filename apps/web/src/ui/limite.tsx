import { Component, type ReactNode } from 'react';
import { Botao, Vazio } from './basicos.tsx';

/** Uma tela que quebra não derruba o menu. Também cobre arquivo de tela que não baixou (sem rede ou versão nova no ar). */
export class Limite extends Component<{ children: ReactNode }, { erro: boolean }> {
  override state = { erro: false };
  static getDerivedStateFromError() { return { erro: true }; }
  override render() {
    return this.state.erro
      ? <Vazio titulo="Esta tela não abriu" acao={<Botao tom="principal" onClick={() => location.reload()}>Recarregar</Botao>}>Pode ser a internet ou uma versão nova do sistema. Recarregue para continuar.</Vazio>
      : this.props.children;
  }
}
