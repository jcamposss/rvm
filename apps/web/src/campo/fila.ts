import type { Anexo, Apontamento, CampoAtendimento, CampoLista, Ocorrencia, RegistroCampo } from '@rrvm/shared';
import { ErroApi } from '../api.ts';
import { iguais, novoId } from '../nucleo/util.ts';
import type { Armazem, Copia, Envio, TipoEnvio } from './armazem.ts';

export type Situacao = 'parada' | 'enviando' | 'sem_rede' | 'sem_sessao';
type Resposta = CampoAtendimento | Anexo | Ocorrencia | Apontamento | { ok: true };
export type Transporte = (e: Envio, corpo: Record<string, unknown>) => Promise<Resposta>;

/** Estes levam a versão do atendimento; foto e ocorrência não. O apontamento tem versão própria. */
const COM_VERSAO: readonly TipoEnvio[] = ['iniciar', 'pausar', 'retomar', 'naoRealizado', 'registro', 'assinar', 'dispensar', 'concluir'];
const ESPERAS = [4_000, 10_000, 30_000, 60_000];
const conteudoApontamento = (a: Apontamento) => ({ horas: a.horas, deslocamentos: a.deslocamentos, despesas: a.despesas.map(({ situacao: _s, motivoRecusa: _m, ...d }) => d) });

/**
 * Fila de envios do técnico. Regras (docs/05, "Envio do técnico"):
 * em série; o mesmo clientRequestId em toda repetição; versão sempre a última recebida; nada é descartado sem a pessoa decidir.
 */
export class FilaCampo {
  envios: Envio[] = [];
  situacao: Situacao = 'parada';
  /** Muda a cada alteração: serve de "foto" para a tela saber que precisa reler. */
  revisao = 0;
  private usuarioId: string | null = null;
  private processando: Promise<void> | null = null;
  private relogio: ReturnType<typeof setTimeout> | null = null;
  private espera = 0;
  private ouvintes = new Set<() => void>();
  constructor(private armazem: Armazem, private transporte: Transporte, private o: { agora?: () => Date; repetirSozinha?: boolean; /** false: nem tenta, para não marcar o envio como "talvez recebido". */ temRede?: () => boolean; aoMudar?: () => void } = {}) {}

  assinar = (f: () => void) => { this.ouvintes.add(f); return () => { this.ouvintes.delete(f); }; };
  private agora = () => (this.o.agora?.() ?? new Date()).toISOString();
  private chave = (atendimentoId: string) => `${this.usuarioId}:${atendimentoId}`;
  private async atualizar(avisarOutras = true) {
    this.envios = this.usuarioId ? (await this.armazem.listar('envios')).filter((e) => e.usuarioId === this.usuarioId).sort((a, b) => a.ordem - b.ordem) : [];
    this.revisao++;
    this.ouvintes.forEach((f) => f());
    if (avisarOutras) this.o.aoMudar?.();
  }
  recarregar = () => this.atualizar(false);

  async usar(usuarioId: string | null) {
    this.usuarioId = usuarioId;
    await this.atualizar(false);
    if (!usuarioId) return;
    // Navegador fechado antes do envio: o rascunho gravado volta para a fila.
    for (const r of await this.armazem.listar('rascunhos')) if (r.usuarioId === usuarioId) await this.enfileirarRegistro(r.atendimentoId);
    void this.processar();
  }
  /** A tela aberta registra aqui como gravar o que ainda está sendo digitado. */
  private abertas = new Set<() => Promise<void>>();
  aoDescarregar = (f: () => Promise<void>) => { this.abertas.add(f); return () => { this.abertas.delete(f); }; };
  /** Quantos registros ainda não chegaram ao servidor, contando o que foi digitado agora. Antes de contar, tenta enviar. */
  async naoEnviados() {
    for (const f of this.abertas) await f();
    for (const r of await this.armazem.listar('rascunhos')) if (r.usuarioId === this.usuarioId) await this.enfileirarRegistro(r.atendimentoId);
    if (this.envios.length) await this.processar();
    return this.envios.length;
  }
  /** Ao sair da conta: some com o que é cópia do servidor e guarda só o que ainda não foi enviado. */
  async limparCopias() {
    const presos = new Set(this.envios.map((e) => this.chave(e.atendimentoId)));
    for (const loja of ['copias', 'rascunhos'] as const) for (const c of await this.armazem.listar(loja)) if (c.usuarioId === this.usuarioId && !presos.has(c.chave)) await this.armazem.apagar(loja, c.chave);
    if (this.usuarioId) await this.armazem.apagar('listas', this.usuarioId);
    await this.usar(null);
  }

  /* ---------- Cópias do servidor ---------- */
  copia = (atendimentoId: string) => this.armazem.ler('copias', this.chave(atendimentoId));
  rascunho = (atendimentoId: string) => this.armazem.ler('rascunhos', this.chave(atendimentoId));
  lista = async () => (this.usuarioId ? this.armazem.ler('listas', this.usuarioId) : undefined);
  guardarLista = async (itens: CampoLista[]) => { if (this.usuarioId) await this.armazem.gravar('listas', { chave: this.usuarioId, usuarioId: this.usuarioId, itens, em: this.agora() }); };
  private async guardarCopia(dados: CampoAtendimento) { await this.armazem.gravar('copias', { chave: this.chave(dados.id), usuarioId: this.usuarioId!, dados, em: this.agora() }); }
  /** Leitura nova do servidor. Com algo por enviar, não troca a base em silêncio: a diferença aparece no envio, como conflito. */
  async receber(dados: CampoAtendimento) {
    const antes = await this.copia(dados.id);
    if (antes && (this.envios.some((e) => e.atendimentoId === dados.id) || (await this.rascunho(dados.id)) || dados.versao < antes.dados.versao)) return;
    await this.guardarCopia(dados);
    await this.atualizar();
  }

  /* ---------- Rascunho ---------- */
  async salvarRascunho(atendimentoId: string, registro: RegistroCampo) {
    await this.armazem.gravar('rascunhos', { chave: this.chave(atendimentoId), usuarioId: this.usuarioId!, atendimentoId, registro, em: this.agora() });
  }
  /** Põe o rascunho na fila se ele difere do que já foi ou vai ser enviado. */
  async enfileirarRegistro(atendimentoId: string) {
    const [r, c] = [await this.rascunho(atendimentoId), await this.copia(atendimentoId)];
    if (!r || !c) return;
    const ultimo = this.envios.findLast((e) => e.atendimentoId === atendimentoId && e.tipo === 'registro' && e.problema?.tipo !== 'recusado');
    if (iguais(r.registro, ultimo ? ultimo.corpo.registro : c.dados.registro)) { if (!ultimo) { await this.armazem.apagar('rascunhos', r.chave); await this.atualizar(); } return; }
    const estado = estadoLocal(c.dados.estado, this.envios.filter((e) => e.atendimentoId === atendimentoId));
    if (estado === 'em_andamento' || estado === 'pausado') await this.enfileirar(atendimentoId, 'registro', { registro: r.registro });
  }

  /* ---------- Fila ---------- */
  async enfileirar(atendimentoId: string, tipo: TipoEnvio, corpo: Record<string, unknown>, arquivo?: Envio['arquivo']) {
    const deste = this.envios.filter((e) => e.atendimentoId === atendimentoId);
    const sobra: Envio[] = deste.filter((e) => e.tipo === tipo && e.problema?.tipo === 'recusado' && tipo !== 'foto' && tipo !== 'ocorrencia' && (tipo !== 'apontamento' || e.corpo.profissionalId === corpo.profissionalId));
    // Só dispensa um envio anterior se ele nunca saiu do aparelho; senão a resposta perdida viraria um conflito falso.
    const nuncaSaiu = (e: Envio) => e.tentativas === 0;
    if (tipo === 'registro') sobra.push(...deste.filter((e, i) => e.tipo === 'registro' && nuncaSaiu(e) && !deste.slice(i).some((x) => x.tipo === 'assinar')));
    if (tipo === 'apontamento') sobra.push(...deste.filter((e) => e.tipo === 'apontamento' && nuncaSaiu(e) && e.corpo.profissionalId === corpo.profissionalId));
    for (const e of new Set(sobra)) await this.armazem.apagar('envios', e.id);
    if (tipo === 'removerFoto') {
      const foto = deste.find((e) => e.tipo === 'foto' && e.corpo.id === corpo.anexoId);
      if (foto && (nuncaSaiu(foto) || foto.problema)) { await this.armazem.apagar('envios', foto.id); return this.atualizar(); }
    }
    const envio: Envio = { id: novoId(), ordem: (this.envios.at(-1)?.ordem ?? 0) + 1, usuarioId: this.usuarioId!, atendimentoId, tipo, corpo, criadoEm: this.agora(), tentativas: 0, ...(arquivo ? { arquivo } : {}) };
    await this.armazem.gravar('envios', envio);
    await this.atualizar();
    void this.processar();
  }

  /** Envia tudo que der. Chamadas simultâneas esperam a mesma rodada. */
  processar(): Promise<void> {
    return (this.processando ??= this.rodada().finally(() => { this.processando = null; if (this.temPronto() && this.situacao === 'parada') void this.processar(); }));
  }
  private proximo = () => { const travados = new Set<string>(); for (const e of this.envios) { if (e.problema) travados.add(e.atendimentoId); else if (!travados.has(e.atendimentoId)) return e; } return undefined; };
  private temPronto = () => !!this.proximo();
  private mudar(s: Situacao) { if (this.situacao !== s) { this.situacao = s; this.revisao++; this.ouvintes.forEach((f) => f()); } }
  private async rodada() {
    if (this.relogio) { clearTimeout(this.relogio); this.relogio = null; }
    const rebases = new Map<string, number>();
    for (;;) {
      await this.atualizar(false);
      const e = this.proximo();
      if (!e) { this.mudar('parada'); break; }
      if (this.o.temRede?.() === false) { this.mudar('sem_rede'); this.agendar(); break; }
      this.mudar('enviando');
      e.tentativas++;
      await this.armazem.gravar('envios', e);
      const copia = await this.copia(e.atendimentoId);
      try {
        const resposta = await this.transporte(e, { ...e.corpo, ...(e.tipo === 'removerFoto' ? {} : { clientRequestId: e.id }), ...this.versaoPara(e, copia) });
        await this.aplicar(e, resposta);
        await this.armazem.apagar('envios', e.id);
        this.espera = 0;
        await this.atualizar();
      } catch (x) {
        if (!(x instanceof ErroApi) || (x.status >= 500 && x.status !== 501) || x.status === 429) { this.mudar('sem_rede'); this.agendar(); break; }
        if (x.status === 401) { this.mudar('sem_sessao'); break; }
        const n = rebases.get(e.id) ?? 0;
        if (x.erro.codigo === 'versao_desatualizada' && x.erro.atual && copia) {
          if (n < 3 && this.semDiferenca(e, copia, x.erro.atual)) { rebases.set(e.id, n + 1); await this.adotar(e, copia, x.erro.atual); continue; }
          e.problema = { tipo: 'conflito', mensagem: x.message, atual: x.erro.atual };
        } else e.problema = { tipo: 'recusado', mensagem: x.message, ...(x.erro.campos ? { campos: x.erro.campos } : {}) };
        await this.armazem.gravar('envios', e);
        await this.atualizar();
      }
    }
  }
  private agendar() {
    if (!this.o.repetirSozinha) return;
    this.relogio = setTimeout(() => void this.processar(), ESPERAS[Math.min(this.espera++, ESPERAS.length - 1)]);
  }
  private versaoPara(e: Envio, c: Copia | undefined): { versao?: number } {
    if (COM_VERSAO.includes(e.tipo)) return { versao: c?.dados.versao ?? 0 };
    if (e.tipo === 'apontamento') return { versao: c?.dados.apontamentos.find((a) => a.profissional.id === e.corpo.profissionalId)?.versao ?? 0 };
    return {};
  }
  /** O Planejamento mudou só data, equipe ou observação: o que a pessoa escreveu não corre risco e segue sozinho. */
  private semDiferenca(e: Envio, c: Copia, atual: unknown): boolean {
    if (e.tipo === 'apontamento') { const base = c.dados.apontamentos.find((a) => a.profissional.id === e.corpo.profissionalId); return !!base && iguais(conteudoApontamento(base), conteudoApontamento(atual as Apontamento)); }
    const a = atual as CampoAtendimento;
    return a.estado === c.dados.estado && a.revisao === c.dados.revisao && iguais(a.registro, c.dados.registro);
  }
  private async adotar(e: Envio, c: Copia, atual: unknown) {
    if (e.tipo === 'apontamento') { const a = atual as Apontamento; await this.guardarCopia({ ...c.dados, apontamentos: [...c.dados.apontamentos.filter((x) => x.profissional.id !== a.profissional.id), a] }); } else await this.guardarCopia(atual as CampoAtendimento);
  }
  private async aplicar(e: Envio, r: Resposta) {
    const c = await this.copia(e.atendimentoId);
    if (COM_VERSAO.includes(e.tipo)) {
      await this.guardarCopia(r as CampoAtendimento);
      if (e.tipo === 'registro') { const d = await this.rascunho(e.atendimentoId); if (d && iguais(d.registro, e.corpo.registro)) await this.armazem.apagar('rascunhos', d.chave); }
      return;
    }
    if (!c) return;
    const d = c.dados;
    if (e.tipo === 'foto') d.fotos = [...d.fotos.filter((f) => f.id !== (r as Anexo).id), r as Anexo];
    if (e.tipo === 'removerFoto') d.fotos = d.fotos.filter((f) => f.id !== e.corpo.anexoId);
    if (e.tipo === 'ocorrencia') d.ocorrencias = [r as Ocorrencia, ...d.ocorrencias.filter((o) => o.id !== (r as Ocorrencia).id)];
    if (e.tipo === 'apontamento') { const a = r as Apontamento; d.apontamentos = [...d.apontamentos.filter((x) => x.profissional.id !== a.profissional.id), a]; }
    await this.guardarCopia(d);
  }

  /* ---------- Decisões da pessoa ---------- */
  async tentarDeNovo(id: string) {
    const e = this.envios.find((x) => x.id === id);
    if (!e) return;
    delete e.problema;
    await this.armazem.gravar('envios', e);
    await this.atualizar();
    await this.processar();
  }
  async resolverConflito(id: string, escolha: 'minha' | 'servidor') {
    const e = this.envios.find((x) => x.id === id);
    const c = e && (await this.copia(e.atendimentoId));
    if (!e || !c || e.problema?.tipo !== 'conflito') return;
    await this.adotar(e, c, e.problema.atual);
    if (escolha === 'minha') return this.tentarDeNovo(id);
    await this.descartar(id);
  }
  async descartar(id: string) {
    const e = this.envios.find((x) => x.id === id);
    if (!e) return;
    await this.armazem.apagar('envios', id);
    if (e.tipo === 'registro') {
      for (const x of this.envios) if (x.atendimentoId === e.atendimentoId && x.tipo === 'registro') await this.armazem.apagar('envios', x.id);
      await this.armazem.apagar('rascunhos', this.chave(e.atendimentoId));
    }
    await this.atualizar();
    await this.processar();
  }
}

const MUDA_ESTADO: Partial<Record<TipoEnvio, CampoAtendimento['estado']>> = { iniciar: 'em_andamento', pausar: 'pausado', retomar: 'em_andamento', naoRealizado: 'nao_realizado', concluir: 'concluido' };
/** Situação do atendimento contando o que ainda está na fila. */
export const estadoLocal = (estado: CampoAtendimento['estado'], envios: Envio[]): CampoAtendimento['estado'] =>
  envios.reduce((s, e) => (e.problema?.tipo === 'recusado' ? s : (MUDA_ESTADO[e.tipo] ?? s)), estado);

/** O atendimento como a pessoa deve ver agora: cópia do servidor + envios pendentes + rascunho. */
export function projetar(base: CampoAtendimento, envios: Envio[], registro: RegistroCampo | null, autor: string, urlDe: (e: Envio) => string): CampoAtendimento {
  const d: CampoAtendimento = { ...base, estado: estadoLocal(base.estado, envios) };
  const invalidar = () => { d.assinaturas = d.assinaturas.map((a) => (a.revisao === d.revisao ? { ...a, valida: false } : a)); };
  for (const e of envios) {
    if (e.problema?.tipo === 'recusado') continue;
    const c = e.corpo as Record<string, never> & { em: string; emAparelho: string };
    if (e.tipo === 'iniciar') d.inicioReal = c.em;
    if (e.tipo === 'concluir') d.terminoReal = c.em;
    if (e.tipo === 'pausar') d.pausas = [...d.pausas, { inicio: c.em, fim: null, motivo: c.motivo ?? '' }];
    if (e.tipo === 'retomar') d.pausas = d.pausas.map((p) => (p.fim ? p : { ...p, fim: c.em }));
    if (e.tipo === 'registro') { if (!iguais(c.registro, d.registro)) invalidar(); d.registro = c.registro as unknown as RegistroCampo; }
    if (e.tipo === 'foto') {
      if (e.corpo.finalidade !== 'comprovante') invalidar();
      d.fotos = [...d.fotos.filter((f) => f.id !== c.id), { id: c.id!, finalidade: c.finalidade!, nome: 'foto.jpg', tipo: e.arquivo?.tipo ?? 'image/jpeg', tamanho: e.arquivo?.bytes.byteLength ?? 0, sha256: '', legenda: c.legenda ?? null, tiradaEm: c.tiradaEm ?? null, checklistId: c.checklistId ?? null, enviadoPor: autor, criadoEm: e.criadoEm, url: urlDe(e) }];
    }
    if (e.tipo === 'removerFoto') { if (d.fotos.some((f) => f.id === c.anexoId && f.finalidade !== 'comprovante')) invalidar(); d.fotos = d.fotos.filter((f) => f.id !== c.anexoId); }
    if (e.tipo === 'ocorrencia') d.ocorrencias = [{ id: e.id, tipo: c.tipo!, texto: c.texto!, em: c.em, autor }, ...d.ocorrencias];
    if (e.tipo === 'apontamento') {
      const antes = d.apontamentos.find((a) => a.profissional.id === c.profissionalId);
      const pessoa = antes?.profissional ?? [d.responsavel, ...d.auxiliares].find((p) => p.id === c.profissionalId) ?? { id: c.profissionalId!, nome: autor };
      const situacoes = new Map(antes?.despesas.map((x) => [x.id, x]));
      d.apontamentos = [...d.apontamentos.filter((a) => a.profissional.id !== c.profissionalId), { profissional: pessoa, horas: c.horas!, deslocamentos: c.deslocamentos!, despesas: (c.despesas as unknown as Apontamento['despesas']).map((x) => ({ ...x, situacao: situacoes.get(x.id)?.situacao ?? 'pendente', motivoRecusa: situacoes.get(x.id)?.motivoRecusa ?? null })), avisos: antes?.avisos ?? [], versao: antes?.versao ?? 0 }];
    }
    if (e.tipo === 'assinar') {
      if (c.papel === ('cliente' as never)) d.dispensaCliente = null;
      d.assinaturas = [...d.assinaturas.filter((a) => a.papel !== c.papel || a.revisao !== d.revisao), { id: e.id, papel: c.papel!, nome: c.nome!, cargo: c.cargo ?? null, documento: c.documento ?? null, url: c.imagemPng!, colhidaPor: autor, emAparelho: c.emAparelho, emServidor: '', offline: c.offline!, textoAceiteVersao: c.textoAceiteVersao!, valida: true, revisao: d.revisao }];
    }
    if (e.tipo === 'dispensar') d.dispensaCliente = { tipo: c.tipo!, observacao: c.observacao!, em: e.criadoEm, autor };
  }
  if (registro) { if (!iguais(registro, d.registro)) invalidar(); d.registro = registro; }
  return d;
}
