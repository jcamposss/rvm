import type { CampoAtendimento, CampoLista, RegistroCampo } from '@rrvm/shared';

export type TipoEnvio = 'iniciar' | 'pausar' | 'retomar' | 'naoRealizado' | 'registro' | 'foto' | 'removerFoto' | 'ocorrencia' | 'apontamento' | 'assinar' | 'dispensar' | 'concluir';
export type Problema = { tipo: 'recusado'; mensagem: string; campos?: { caminho: string; mensagem: string }[] } | { tipo: 'conflito'; mensagem: string; atual: unknown };
/** Um envio na fila do aparelho. `id` é o clientRequestId: nasce uma vez e nunca muda. */
export type Envio = {
  id: string; ordem: number; usuarioId: string; atendimentoId: string; tipo: TipoEnvio; corpo: Record<string, unknown>;
  arquivo?: { bytes: ArrayBuffer; tipo: string }; criadoEm: string; /** Acima de zero: o servidor pode já ter recebido. */ tentativas: number; problema?: Problema;
};
export type Copia = { chave: string; usuarioId: string; dados: CampoAtendimento; em: string };
export type Rascunho = { chave: string; usuarioId: string; atendimentoId: string; registro: RegistroCampo; em: string };
export type CopiaLista = { chave: string; usuarioId: string; itens: CampoLista[]; em: string };
export type Lojas = { copias: Copia; rascunhos: Rascunho; envios: Envio; listas: CopiaLista };
export interface Armazem {
  ler<L extends keyof Lojas>(loja: L, chave: string): Promise<Lojas[L] | undefined>;
  listar<L extends keyof Lojas>(loja: L): Promise<Lojas[L][]>;
  gravar<L extends keyof Lojas>(loja: L, valor: Lojas[L]): Promise<void>;
  apagar(loja: keyof Lojas, chave: string): Promise<void>;
}

const CHAVE = { copias: 'chave', rascunhos: 'chave', envios: 'id', listas: 'chave' } as const;
export class ArmazemMemoria implements Armazem {
  private m: { [L in keyof Lojas]: Map<string, Lojas[L]> } = { copias: new Map(), rascunhos: new Map(), envios: new Map(), listas: new Map() };
  async ler<L extends keyof Lojas>(l: L, c: string) { const v = this.m[l].get(c); return v && structuredClone(v); }
  async listar<L extends keyof Lojas>(l: L) { return [...this.m[l].values()].map((v) => structuredClone(v)); }
  async gravar<L extends keyof Lojas>(l: L, v: Lojas[L]) { this.m[l].set((v as unknown as Record<string, string>)[CHAVE[l]]!, structuredClone(v)); }
  async apagar(l: keyof Lojas, c: string) { this.m[l].delete(c); }
}

const pedido = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, erro) => { r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); });
export class ArmazemIndexedDB implements Armazem {
  private db: Promise<IDBDatabase> | null = null;
  private abrir() {
    return (this.db ??= new Promise((ok, erro) => {
      const r = indexedDB.open('rrvm-campo', 1);
      r.onupgradeneeded = () => { for (const [loja, keyPath] of Object.entries(CHAVE)) r.result.createObjectStore(loja, { keyPath }); };
      r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); this.db = null; }; ok(r.result); };
      r.onerror = () => { this.db = null; erro(r.error); };
    }));
  }
  private async loja(l: keyof Lojas, modo: IDBTransactionMode) { return (await this.abrir()).transaction(l, modo).objectStore(l); }
  async ler<L extends keyof Lojas>(l: L, c: string) { return pedido<Lojas[L] | undefined>((await this.loja(l, 'readonly')).get(c)); }
  async listar<L extends keyof Lojas>(l: L) { return pedido<Lojas[L][]>((await this.loja(l, 'readonly')).getAll()); }
  /** Só resolve quando a transação terminou: é isso que permite mostrar "salvo no aparelho". */
  private async escrever(l: keyof Lojas, f: (s: IDBObjectStore) => void) {
    const s = await this.loja(l, 'readwrite');
    await new Promise<void>((ok, erro) => { s.transaction.oncomplete = () => ok(); s.transaction.onerror = s.transaction.onabort = () => erro(s.transaction.error); f(s); });
  }
  gravar<L extends keyof Lojas>(l: L, v: Lojas[L]) { return this.escrever(l, (s) => s.put(v)); }
  apagar(l: keyof Lojas, c: string) { return this.escrever(l, (s) => s.delete(c)); }
}
