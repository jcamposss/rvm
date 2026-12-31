import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type ConteudoRetrato, type Endereco, type EquipamentoCampo, equipamentosDaVisita, equipamentosDoRegistro, type EstadoAtendimento, formatarCpfCnpj, formatarData, formatarDataHora, formatarReais, GRUPOS_TESTE, numeroOs, type Os, ROTULO_AVARIA, ROTULO_DISPENSA_ASSINATURA, ROTULO_ESTADO_ATENDIMENTO, ROTULO_TIPO_SERVICO_OS, TESTES,
} from '@rrvm/shared';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { RAIZ } from '../config.ts';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import { lerArquivo } from './arquivos.ts';
import { anexosDoAtendimento, consultaAtendimentos, lerChecklist, lerDispensa, lerLinhaAtendimento, lerRegistro, lerRetratoCompleto, saidaAtendimentos } from './atendimentos.ts';
import { emIds } from './comum.ts';
import { lerEquipamentos, naOrdem, previstosDaVisita, semRepetir } from './equipamentos.ts';
import { type LinhaPreco, totaisOs } from './os.ts';
import { saidaContato, saidaEndereco } from '../rotas/cadastros.ts';

/* ---------- Desenho ---------- */
const AZUL = '#386799', VERDE = '#57A020', TINTA = '#1f2933', CINZA = '#5b6875', LINHA = '#d5dbe1', FUNDO = '#f2f5f8';
const M = 40, L = 595.28 - 2 * M, PE = 841.89 - 52;
const TROCAS: Record<string, string> = { '≥': '>=', '≤': '<=', '→': '->', '✓': 'x', '\u00a0': ' ', '\t': ' ', '−': '-', '‑': '-' };
const CP1252 = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
/** As fontes padrão do PDF só têm o alfabeto latino; o que não cabe vira "?". */
const limpo = (s: string) => [...s.normalize('NFC').replace(/\r\n?/g, '\n')].map((c) => TROCAS[c] ?? (c === '\n' || (c >= ' ' && c <= '\u00ff' && !(c >= '\u007f' && c <= '\u009f')) || CP1252.has(c) ? c : '?')).join('');
const vazio = (s: string | null | undefined) => (s ? limpo(s) : '-');

let logo: Buffer | null | undefined;
const lerLogo = () => {
  if (logo === undefined) { const p = ['apps/web/dist/logo-rrvm.png', 'apps/web/public/logo-rrvm.png'].map((x) => join(RAIZ, x)).find(existsSync); logo = p ? readFileSync(p) : null; }
  return logo;
};
type Coluna = { titulo: string; largura: number; direita?: boolean };
class Folha {
  readonly d = new PDFDocument({ size: 'A4', margin: M, bufferPages: true, info: { Producer: 'Sistema RRVM', Creator: 'Sistema RRVM' } });
  private readonly partes: Buffer[] = [];
  private readonly pronto: Promise<Buffer>;
  constructor(titulo: string) {
    this.d.info.Title = titulo;
    this.pronto = new Promise((ok, falha) => { this.d.on('data', (b: Buffer) => this.partes.push(b)); this.d.on('end', () => ok(Buffer.concat(this.partes))); this.d.on('error', falha); });
  }
  caber(altura: number) { if (this.d.y + altura > PE) { this.d.addPage(); this.d.y = M; } }
  secao(titulo: string, minimo = 40) {
    this.caber(24 + minimo);
    const y = this.d.y + 8;
    this.d.rect(M, y, L, 16).fill(AZUL).fillColor('#ffffff').font('Helvetica-Bold').fontSize(9).text(limpo(titulo), M + 6, y + 4, { lineBreak: false });
    this.d.fillColor(TINTA);
    this.d.x = M; this.d.y = y + 22;
  }
  /** Rótulo pequeno em cima e valor embaixo, lado a lado. */
  campos(itens: [string, string | null | undefined, number?][]) {
    const soma = itens.reduce((s, i) => s + (i[2] ?? 1), 0);
    const larguras = itens.map((i) => (L * (i[2] ?? 1)) / soma - 8);
    this.d.font('Helvetica').fontSize(9);
    const altura = Math.max(...itens.map((i, n) => this.d.heightOfString(vazio(i[1]), { width: larguras[n]! }))) + 13;
    this.caber(altura);
    const y = this.d.y;
    let x = M;
    for (const [n, i] of itens.entries()) {
      this.d.font('Helvetica').fontSize(7).fillColor(CINZA).text(limpo(i[0]), x, y, { width: larguras[n]!, lineBreak: false });
      this.d.fontSize(9).fillColor(TINTA).text(vazio(i[1]), x, y + 9, { width: larguras[n]! });
      x += larguras[n]! + 8;
    }
    this.d.x = M; this.d.y = y + altura;
  }
  texto(s: string, o: { tamanho?: number; cor?: string; negrito?: boolean; recuo?: number } = {}) {
    this.d.font(o.negrito ? 'Helvetica-Bold' : 'Helvetica').fontSize(o.tamanho ?? 9).fillColor(o.cor ?? TINTA);
    const largura = L - (o.recuo ?? 0);
    this.caber(Math.min(this.d.heightOfString(limpo(s), { width: largura }), 60));
    this.d.text(limpo(s), M + (o.recuo ?? 0), this.d.y, { width: largura });
    this.d.x = M; this.d.y += 3;
  }
  tabela(colunas: Coluna[], linhas: (string | null)[][]) {
    const soma = colunas.reduce((s, c) => s + c.largura, 0);
    const w = colunas.map((c) => (c.largura / soma) * L);
    const linha = (celulas: (string | null)[], cabeca: boolean) => {
      this.d.font(cabeca ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
      const altura = Math.max(...celulas.map((c, i) => this.d.heightOfString(vazio(c), { width: w[i]! - 8 }))) + 7;
      if (this.d.y + altura > PE) { this.d.addPage(); this.d.y = M; if (!cabeca) linha(colunas.map((c) => c.titulo), true); }
      const y = this.d.y;
      if (cabeca) this.d.rect(M, y, L, altura).fill(FUNDO);
      this.d.font(cabeca ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).fillColor(cabeca ? CINZA : TINTA);
      let x = M;
      for (const [i, c] of celulas.entries()) { this.d.text(vazio(c), x + 4, y + 4, { width: w[i]! - 8, align: colunas[i]!.direita ? 'right' : 'left' }); x += w[i]!; }
      this.d.moveTo(M, y + altura).lineTo(M + L, y + altura).lineWidth(0.5).strokeColor(LINHA).stroke();
      this.d.x = M; this.d.y = y + altura;
    };
    linha(colunas.map((c) => c.titulo), true);
    for (const l of linhas) linha(l, false);
    this.d.y += 4;
  }
  terminar(rodape: string): Promise<Buffer> {
    const { start, count } = this.d.bufferedPageRange();
    for (let i = start; i < start + count; i++) {
      this.d.switchToPage(i);
      this.d.page.margins.bottom = 0;
      this.d.font('Helvetica').fontSize(6.5).fillColor(CINZA).text(limpo(rodape), M, PE + 12, { width: L - 70, height: 26 });
      this.d.text(`Página ${i + 1} de ${count}`, M + L - 65, PE + 12, { width: 65, align: 'right', lineBreak: false });
    }
    this.d.end();
    return this.pronto;
  }
}
const enderecoTexto = (e: Endereco | null) => (e ? [`${e.logradouro}${e.numero ? `, ${e.numero}` : ''}`, e.complemento, e.bairro, `${e.cidade}/${e.uf}`, e.cep].filter(Boolean).join(' - ') : null);

async function cabecalho(tx: Db, f: Folha, titulo: string, subtitulo: string) {
  const [c] = await tx.select().from(t.configuracoes);
  const img = lerLogo();
  if (img) f.d.image(img, M, M - 6, { fit: [92, 53] });
  f.d.font('Helvetica-Bold').fontSize(11).fillColor(AZUL).text(limpo(c!.razaoSocial), M + 104, M, { width: 240 });
  f.d.font('Helvetica').fontSize(7.5).fillColor(CINZA).text(limpo([c!.cnpj ? `CNPJ ${formatarCpfCnpj(c!.cnpj)}` : null, c!.endereco, [c!.telefone, c!.email].filter(Boolean).join(' · ')].filter(Boolean).join('\n')), M + 104, f.d.y + 1, { width: 240 });
  f.d.font('Helvetica-Bold').fontSize(14).fillColor(TINTA).text(limpo(titulo), M + 350, M, { width: L - 350, align: 'right' });
  f.d.font('Helvetica').fontSize(8).fillColor(CINZA).text(limpo(subtitulo), M + 350, f.d.y + 2, { width: L - 350, align: 'right' });
  f.d.moveTo(M, M + 54).lineTo(M + L, M + 54).lineWidth(1.5).strokeColor(VERDE).stroke();
  f.d.x = M; f.d.y = M + 60;
}

/* ---------- Atendimento ---------- */
type Bloco = Omit<ConteudoRetrato, 'inicioReal' | 'terminoReal' | 'textoAceite'> & { inicioReal: string | null; terminoReal: string | null; textoAceite: string | null; equipamentos: EquipamentoCampo[]; sha256: string | null; estado: EstadoAtendimento; motivo: string | null; viaAssinada: boolean };
async function blocoDe(tx: Db, id: string, revisao?: number): Promise<Bloco> {
  const l = await lerLinhaAtendimento(tx, id);
  const vias = (await anexosDoAtendimento(tx, id)).some((a) => a.a.finalidade === 'via_assinada' && !l.pendente);
  // Reaberto: sem pedir revisão, vale o registro atual, marcado como não concluído.
  const r = revisao !== undefined || l.a.estado === 'concluido' ? await lerRetratoCompleto(tx, id, revisao) : null;
  if (r) return { ...r.conteudo, equipamentos: equipamentosDoRegistro(r.conteudo.registro), sha256: r.sha256, estado: 'concluido', motivo: null, viaAssinada: vias };
  if (revisao !== undefined) throw naoEncontrado();
  const [lista] = await saidaAtendimentos(tx, [l], false);
  const [endereco] = l.os.enderecoId ? await tx.select().from(t.clienteEnderecos).where(eq(t.clienteEnderecos.id, l.os.enderecoId)) : [];
  const [contato] = l.os.contatoId ? await tx.select().from(t.clienteContatos).where(eq(t.clienteContatos.id, l.os.contatoId)) : [];
  const descricoes = new Map((await tx.select({ id: t.escopos.id, d: t.escopos.descricao }).from(t.escopos).where(emIds(t.escopos.id, lista!.escopos.map((e) => e.id)))).map((e) => [e.id, e.d]));
  const registro = await lerRegistro(tx, id);
  return {
    revisao: l.a.revisao, os: numeroOs(l.os.numero), cliente: { razaoSocial: l.cliente.nome, cpfCnpj: l.cliente.cpfCnpj }, endereco: endereco ? saidaEndereco(endereco) : null, contato: contato ? saidaContato(contato) : null, responsavel: lista!.responsavel.nome, auxiliares: lista!.auxiliares.map((a) => a.nome),
    inicioReal: lista!.inicioReal, terminoReal: lista!.terminoReal, escopos: lista!.escopos.map((e) => ({ codigo: e.codigo, servico: e.servico, descricao: descricoes.get(e.id) ?? null })), registro, equipamentos: equipamentosDaVisita(registro, semRepetir(await previstosDaVisita(tx, l.a))), checklist: await lerChecklist(tx, id),
    fotos: (await anexosDoAtendimento(tx, id)).filter((a) => ['foto', 'checklist', 'avaria'].includes(a.a.finalidade)).map((a) => ({ id: a.a.id, sha256: a.a.sha256, legenda: a.a.legenda })), assinaturas: [], dispensaCliente: await lerDispensa(tx, l.a), textoAceite: null, sha256: null, estado: l.a.estado, motivo: l.a.motivo, viaAssinada: vias,
  };
}
const simNaoVazio = (v: boolean | null) => (v == null ? '-' : v ? 'Sim' : 'Não');
async function desenharAtendimento(tx: Db, f: Folha, b: Bloco, comFotos: boolean) {
  const r = b.registro;
  if (!b.sha256) f.texto(`${b.estado === 'concluido' ? 'SEM REGISTRO ASSINADO NO SISTEMA' : 'NÃO CONCLUÍDO'}: ${ROTULO_ESTADO_ATENDIMENTO[b.estado]}${b.motivo ? ` (${b.motivo})` : ''}. ${b.estado === 'concluido' ? 'Atendimento importado das planilhas.' : 'Este documento é um rascunho e não vale como OS assinada.'}`, { cor: '#b42318', negrito: true });
  f.campos([['Profissional', [b.responsavel, ...b.auxiliares].join(', '), 2], ['Início', formatarDataHora(b.inicioReal)], ['Término', formatarDataHora(b.terminoReal)]]);
  if (b.equipamentos.length > 1) {
    f.secao(`Equipamentos (${b.equipamentos.length})`);
    f.tabela([{ titulo: 'Equipamento', largura: 3 }, { titulo: 'Série', largura: 1.6 }, { titulo: 'Marca e modelo', largura: 2.2 }, { titulo: 'Patrimônio', largura: 1.4 }, { titulo: 'Atendido', largura: 1.1 }, { titulo: 'Observação', largura: 3 }],
      b.equipamentos.map((q) => [q.nome ?? '-', q.serie ?? '', [q.marca, q.modelo].filter(Boolean).join(' '), q.patrimonio ?? '', simNaoVazio(q.atendido), [q.acessorios && `Acessórios: ${q.acessorios}`, q.observacao].filter(Boolean).join('. ')]));
  } else {
    const q = b.equipamentos[0];
    f.secao('Equipamento');
    f.campos([['Equipamento', q?.nome, 2], ['Série', q?.serie], ['Marca', q?.marca]]);
    f.campos([['Modelo', q?.modelo], ['Patrimônio', q?.patrimonio], ['Acessórios', q?.acessorios, 2]]);
    if (q && (q.observacao || q.atendido === false)) f.campos([['Atendido', simNaoVazio(q.atendido)], ['Observação do equipamento', q.observacao, 3]]);
  }
  f.secao('Serviço');
  f.campos([['Relato do cliente', r.relatoCliente]]);
  f.campos([['Tipos de serviço', r.tiposServico.map((x) => (x === 'outros' && r.tipoServicoOutro ? r.tipoServicoOutro : ROTULO_TIPO_SERVICO_OS[x])).join(', ')]]);
  f.texto('Descrição e material', { tamanho: 7, cor: CINZA });
  f.texto(r.descricao ?? '-');
  if (r.materiaisUsados.length) f.tabela([{ titulo: 'Material usado', largura: 6 }, { titulo: 'Quantidade', largura: 2, direita: true }], r.materiaisUsados.map((m) => [m.descricao, `${(m.quantidadeMilesimos / 1000).toLocaleString('pt-BR')} ${m.unidade}`]));
  if (r.testes.length) {
    f.secao('Testes');
    f.tabela([{ titulo: 'Grupo', largura: 2 }, { titulo: 'Teste', largura: 5 }, { titulo: 'Quantidade', largura: 1.4, direita: true }], [...r.testes].sort((a, z) => TESTES.indexOf(a.teste) - TESTES.indexOf(z.teste)).map((x) => {
      const g = GRUPOS_TESTE[x.teste.split('.')[0] as keyof typeof GRUPOS_TESTE];
      return [g.rotulo, `${(g.testes as Record<string, string>)[x.teste]}${x.outro ? `: ${x.outro}` : ''}`, String(x.quantidade)];
    }));
  }
  if (b.checklist.length) {
    f.secao('Checklist');
    const feito = new Map(r.checklist.map((c) => [c.id, c]));
    f.tabela([{ titulo: 'Item', largura: 7 }, { titulo: 'Feito', largura: 1 }, { titulo: 'Observação', largura: 3 }], b.checklist.map((c) => [c.texto, feito.get(c.id)?.concluido ? 'Sim' : 'Não', feito.get(c.id)?.observacao ?? '']));
  }
  if (r.avarias.length) {
    f.secao('Avarias e reprovações');
    for (const a of r.avarias) f.texto(`${ROTULO_AVARIA[a.tipo]}: ${a.descricao ?? '-'}`);
  }
  if (r.observacoes) { f.secao('Observações'); f.texto(r.observacoes); }
  if (b.fotos.length && comFotos) await desenharFotos(tx, f, b.fotos);
  await desenharAssinaturas(tx, f, b);
}
async function desenharFotos(tx: Db, f: Folha, fotos: Bloco['fotos']) {
  f.secao(`Fotos (${fotos.length})`, 130);
  const caminhos = new Map((await tx.select({ id: t.anexos.id, caminho: t.anexos.caminho }).from(t.anexos).where(emIds(t.anexos.id, fotos.map((x) => x.id)))).map((a) => [a.id, a.caminho]));
  const w = (L - 16) / 3;
  for (let i = 0; i < fotos.length; i += 3) {
    f.caber(140);
    const y = f.d.y;
    for (const [n, foto] of fotos.slice(i, i + 3).entries()) {
      const x = M + n * (w + 8);
      const caminho = caminhos.get(foto.id);
      const img = caminho ? await lerArquivo(caminho).then((b) => sharp(b).resize(700, 525, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 72 }).toBuffer()).catch(() => null) : null;
      if (img) f.d.image(img, x, y, { fit: [w, 112], align: 'center', valign: 'center' });
      else f.d.rect(x, y, w, 112).strokeColor(LINHA).stroke().font('Helvetica').fontSize(7).fillColor(CINZA).text('Imagem indisponível', x, y + 52, { width: w, align: 'center' });
      f.d.font('Helvetica').fontSize(7).fillColor(CINZA).text(limpo(foto.legenda ?? ''), x, y + 115, { width: w, height: 18, ellipsis: true, align: 'center' });
    }
    f.d.x = M; f.d.y = y + 138;
  }
}
async function desenharAssinaturas(tx: Db, f: Folha, b: Bloco) {
  f.secao('Assinaturas', 120);
  f.caber(120);
  const y = f.d.y;
  const w = (L - 20) / 2;
  const caminhos = new Map((b.assinaturas.length ? await tx.select({ id: t.assinaturas.id, caminho: t.anexos.caminho }).from(t.assinaturas).innerJoin(t.anexos, eq(t.anexos.id, t.assinaturas.anexoId)).where(inArray(t.assinaturas.id, b.assinaturas.map((a) => a.id))) : []).map((a) => [a.id, a.caminho]));
  let fim = y;
  for (const [n, papel] of (['cliente', 'tecnico'] as const).entries()) {
    const x = M + n * (w + 20);
    const a = b.assinaturas.find((s) => s.papel === papel);
    const img = a && caminhos.has(a.id) ? await lerArquivo(caminhos.get(a.id)!).catch(() => null) : null;
    if (img) f.d.image(img, x + 10, y, { fit: [w - 20, 56], align: 'center', valign: 'bottom' });
    else if (papel === 'cliente' && b.dispensaCliente) f.d.font('Helvetica').fontSize(8).fillColor('#b42318').text(limpo(`Sem assinatura: ${ROTULO_DISPENSA_ASSINATURA[b.dispensaCliente.tipo].toLowerCase()}. ${b.dispensaCliente.observacao}${b.viaAssinada ? ' Via assinada anexada depois.' : ''}`), x, y + 6, { width: w, height: 50, ellipsis: true });
    f.d.moveTo(x, y + 60).lineTo(x + w, y + 60).lineWidth(0.7).strokeColor(CINZA).stroke();
    f.d.font('Helvetica-Bold').fontSize(8).fillColor(TINTA).text(papel === 'cliente' ? 'Cliente' : 'Técnico', x, y + 64, { width: w });
    if (a) f.d.font('Helvetica').fontSize(7.5).fillColor(CINZA).text(limpo([[a.nome, a.cargo].filter(Boolean).join(', '), a.documento ? `Documento: ${a.documento}` : null, `Assinado em ${formatarDataHora(a.emAparelho)} (aparelho)${a.offline ? ', sem internet' : ''}; recebido em ${formatarDataHora(a.emServidor)}`, `Colhida por ${a.colhidaPor}`].filter(Boolean).join('\n')), x, f.d.y, { width: w });
    fim = Math.max(fim, f.d.y);
  }
  f.d.x = M; f.d.y = fim + 6;
  if (b.textoAceite) f.texto(`Texto aceito: ${b.textoAceite}`, { tamanho: 7, cor: CINZA });
}
const NOTA = 'Aceite do atendimento. Não substitui relatório técnico, laudo, certificado ou ART.';
const dadosCliente = (f: Folha, c: { razaoSocial: string; cpfCnpj: string | null }, endereco: Endereco | null, contato: { nome: string; telefone: string | null } | null) => {
  f.secao('Cliente');
  f.campos([['Cliente', c.razaoSocial, 3], ['CPF/CNPJ', formatarCpfCnpj(c.cpfCnpj)]]);
  f.campos([['Endereço', enderecoTexto(endereco), 3], ['Contato', contato?.nome], ['Telefone', contato?.telefone]]);
};
/** Formulário de um atendimento, sempre sem preços. */
export async function pdfAtendimento(tx: Db, id: string, revisao?: number): Promise<{ nome: string; conteudo: Buffer }> {
  const b = await blocoDe(tx, id, revisao);
  const f = new Folha(`${b.os} revisão ${b.revisao}`);
  await cabecalho(tx, f, b.os, `Atendimento, revisão ${b.revisao}`);
  dadosCliente(f, b.cliente, b.endereco, b.contato);
  f.secao('Escopos');
  f.tabela([{ titulo: 'Código', largura: 2 }, { titulo: 'Serviço', largura: 3 }, { titulo: 'Descrição', largura: 5 }], b.escopos.map((e) => [e.codigo, e.servico, e.descricao ?? '']));
  f.secao('Atendimento');
  await desenharAtendimento(tx, f, b, true);
  return { nome: `${b.os}-atendimento-r${b.revisao}.pdf`, conteudo: await f.terminar(`${NOTA}${b.sha256 ? ` SHA-256 do registro: ${b.sha256}.` : ''} Gerado em ${formatarDataHora(new Date())}.`) };
}
/** OS geral: escopos, atendimentos e assinaturas; preços só se pedidos por quem pode ver. */
export async function pdfOs(tx: Db, os: Os, precos: boolean): Promise<Buffer> {
  const f = new Folha(os.numero);
  await cabecalho(tx, f, os.numero, [os.proposta ? `Proposta ${os.proposta.numero}` : `Código ${os.codigoBase}`, `Emitida em ${formatarDataHora(os.criadoEm).slice(0, 10)}`].join('\n'));
  const [c] = await tx.select({ razaoSocial: t.clientes.razaoSocial, cpfCnpj: t.clientes.cpfCnpj }).from(t.clientes).where(eq(t.clientes.id, os.cliente.id));
  dadosCliente(f, c!, os.endereco, os.contato);
  const { linhas, totais } = await totaisOs(tx, os.id);
  f.secao('Itens');
  const qtd = (l: LinhaPreco) => (l.quantidadeMilesimos / 1000).toLocaleString('pt-BR');
  if (precos) {
    f.tabela([{ titulo: 'Código', largura: 1.7 }, { titulo: 'Item', largura: 4 }, { titulo: 'Qtd.', largura: 0.9, direita: true }, { titulo: 'Unitário', largura: 1.7, direita: true }, { titulo: 'Subtotal', largura: 1.7, direita: true }, { titulo: 'Desconto', largura: 1.6, direita: true }, { titulo: 'Total', largura: 1.7, direita: true }],
      linhas.map((l) => [l.codigo, [l.servico, l.descricao].filter(Boolean).join(': '), qtd(l), formatarReais(l.unitarioCentavos), formatarReais(l.subtotalCentavos), formatarReais(l.descontoCentavos), l.totalCentavos == null ? 'Não informado' : formatarReais(l.totalCentavos)]));
    if (totais) for (const [r, v, forte] of [['Subtotal', totais.subtotalCentavos, false], ['Desconto', totais.descontoCentavos, false], ['Total', totais.totalCentavos, true]] as const) {
      f.caber(16);
      const y = f.d.y;
      f.d.font(forte ? 'Helvetica-Bold' : 'Helvetica').fontSize(forte ? 11 : 9).fillColor(TINTA).text(r, M + L - 230, y, { width: 110, align: 'right', lineBreak: false }).text(limpo(formatarReais(v)), M + L - 114, y, { width: 110, align: 'right', lineBreak: false });
      f.d.x = M; f.d.y = y + (forte ? 16 : 13);
    } else f.texto('Total não informado: há escopo sem valor cadastrado.', { cor: CINZA });
  } else f.tabela([{ titulo: 'Código', largura: 2 }, { titulo: 'Item', largura: 7 }, { titulo: 'Qtd.', largura: 1, direita: true }], linhas.map((l) => [l.codigo, [l.servico, l.descricao].filter(Boolean).join(': '), qtd(l)]));
  const escopos = await tx.select({ codigo: t.escopos.codigo, ids: t.escopos.equipamentoIds }).from(t.escopos).where(and(eq(t.escopos.osId, os.id), isNull(t.escopos.canceladoEm))).orderBy(t.escopos.codigo, t.escopos.id);
  const cadastro = await lerEquipamentos(tx, escopos.flatMap((e) => e.ids));
  if (cadastro.size) {
    f.secao('Equipamentos do escopo');
    f.tabela([{ titulo: 'Código', largura: 2 }, { titulo: 'Equipamento', largura: 4 }, { titulo: 'Série', largura: 2 }, { titulo: 'Marca e modelo', largura: 2.5 }, { titulo: 'Patrimônio', largura: 1.6 }],
      escopos.flatMap((e) => naOrdem(cadastro, e.ids).map((q) => [e.codigo, q.nome, q.serie ?? '', [q.marca, q.modelo].filter(Boolean).join(' '), q.patrimonio ?? ''])));
  }
  if (os.observacao) { f.secao('Observações da OS'); f.texto(os.observacao); }
  const ats = await consultaAtendimentos(tx).where(and(eq(t.atendimentos.osId, os.id), inArray(t.atendimentos.estado, ['em_andamento', 'pausado', 'concluido', 'nao_realizado']))).orderBy(asc(t.atendimentos.dataInicio), t.atendimentos.id);
  for (const [i, a] of ats.entries()) {
    const b = await blocoDe(tx, a.a.id);
    f.secao(`Atendimento ${i + 1} de ${ats.length}, revisão ${b.revisao}: ${b.escopos.map((e) => e.codigo).join(', ')}`);
    await desenharAtendimento(tx, f, b, ats.length <= 3);
    if (b.sha256) f.texto(`SHA-256 do registro: ${b.sha256}`, { tamanho: 6.5, cor: CINZA });
  }
  if (!ats.length) { f.secao('Atendimento', 60); f.texto(`Ainda sem atendimento realizado. ${os.atendimentos.filter((a) => a.estado !== 'cancelado').map((a) => `Previsto para ${formatarData(a.dataInicio)} com ${a.responsavel.nome}.`).join(' ')}`, { cor: CINZA }); }
  return f.terminar(`${NOTA} Gerado em ${formatarDataHora(new Date())}.`);
}
