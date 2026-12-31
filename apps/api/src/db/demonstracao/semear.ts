/**
 * Dados fictícios de demonstração. Mesma data de hoje = mesmos dados (inclusive ids). Nenhum nome, empresa ou documento é real:
 * os CNPJ são alfanuméricos e começam por DEMO.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  type ConteudoRetrato, type Data, type Desconto, type Mes, type Perfil, type Proposta, type Quantidades, type RegistroCampo, type Teste,
  calcularProposta, codigoEscopo, dataSP, definicaoIndicador, diasEntre, hojeSP, mesDe, numeroOs, periodoDoMes, registroVazio, ROTULO_PERFIL, somaDocumentos, somarDias, somarMeses, tecnicoPelaQuantidade,
} from '@rrvm/shared';
import { eq, getTableName, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../cliente.ts';
import { hashConteudoAssinado, sha256 } from '../conteudo-assinado.ts';
import * as t from '../schema.ts';
import { gerarHashSenha } from '../senha.ts';
import { fotoExemplo, pdfExemplo, rabisco } from './arquivos.ts';

export const SENHA_DEMONSTRACAO = 'Demo-rrvm-2026';
export const emailDemonstracao = (p: Perfil) => `${p}@demo.rrvm`;

type Novo<T extends PgTable> = T['$inferInsert'];
type Linha<T extends PgTable> = Novo<T> & { id: string };
const SEM_DOCUMENTO: Quantidades = { relatorio: 0, certificado: 0, laudo: 0, art: 0 };
const TIPOS = ['relatorio', 'certificado', 'laudo'] as const;

export async function semear(db: Db, opcoes: { hoje?: Data; /** null = não grava arquivos em disco (testes). */ pastaAnexos: string | null }): Promise<Record<string, number>> {
  if (process.env.NODE_ENV === 'production') throw new Error('O seed de demonstração não roda em produção.');
  if ((await db.select({ id: t.clientes.id }).from(t.clientes).limit(1)).length) throw new Error('O banco já tem clientes. O seed só roda em banco vazio.');
  const hoje = opcoes.hoje ?? hojeSP();

  /* ---------- Sorteio repetível ---------- */
  let estado = 20260713;
  const sorteio = () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let x = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
  const entre = (a: number, b: number) => a + Math.floor(sorteio() * (b - a + 1));
  const chance = (p: number) => sorteio() < p;
  const um = <T>(l: readonly T[]): T => l[Math.floor(sorteio() * l.length)]!;
  const uuid = () => {
    const h = Array.from({ length: 32 }, () => Math.floor(sorteio() * 16).toString(16));
    h[12] = '4'; h[16] = '89ab'[Math.floor(sorteio() * 4)]!;
    return h.join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  };
  const instante = (d: Data, hora = '12:00') => new Date(`${d}T${hora}:00-03:00`);
  const agora = new Date(Math.min(Date.now(), instante(hoje, '23:59').getTime()));
  /** Para o que já aconteceu hoje: nunca depois de agora. */
  const passou = (d: Data, hora: string) => new Date(Math.min(instante(d, hora).getTime(), agora.getTime()));
  const diaUtil = (d: Data): Data => { const s = new Date(`${d}T12:00:00Z`).getUTCDay(); return s === 6 ? somarDias(d, 2) : s === 0 ? somarDias(d, 1) : d; };
  const ate = (d: Data): Data | null => (d <= hoje ? d : null);

  /* ---------- Linhas a gravar, na ordem das chaves estrangeiras ---------- */
  const linhas = new Map<PgTable, Record<string, unknown>[]>();
  const incluir = <T extends PgTable>(tabela: T, linha: Novo<T>): Novo<T> => {
    if (!linhas.has(tabela)) linhas.set(tabela, []);
    linhas.get(tabela)!.push(linha as Record<string, unknown>);
    return linha;
  };
  const comId = <T extends PgTable>(tabela: T, linha: Omit<Novo<T>, 'id'>): Linha<T> => incluir(tabela, { id: uuid(), ...linha } as unknown as Novo<T>) as Linha<T>;
  const arquivos: { caminho: string; conteudo: Buffer }[] = [];

  /* ---------- Pessoas, veículos e tarifas ---------- */
  const senhaHash = await gerarHashSenha(SENHA_DEMONSTRACAO);
  const inicio = somarDias(`${somarMeses(mesDe(hoje), -12)}-01`, 0);
  const tecnicos = ['Técnico Demonstração', 'Ana Exemplo', 'Bruno Amostra', 'Carla Fictícia', 'Diego Modelo', 'Elisa Protótipo', 'Fábio Ensaio', 'Gina Simulada'].map((nome, i) =>
    comId(t.profissionais, { nome, funcao: i % 3 === 0 ? 'Inspetor' : i % 3 === 1 ? 'Técnico de instrumentação' : 'Mecânico de manutenção', criadoEm: instante(inicio) }));
  comId(t.profissionais, { nome: 'Heitor Inventado', funcao: 'Auxiliar', ativo: false, criadoEm: instante(inicio) });
  const tecnicoDemo = tecnicos[0]!;
  const usuario = Object.fromEntries((Object.keys(ROTULO_PERFIL) as Perfil[]).map((p) => {
    const u = comId(t.usuarios, { nome: `${ROTULO_PERFIL[p]} Demonstração`, email: emailDemonstracao(p), senhaHash, trocarSenha: false, profissionalId: p === 'tecnico' ? tecnicoDemo.id : null, criadoEm: instante(inicio) });
    incluir(t.usuarioPerfis, { usuarioId: u.id, perfil: p });
    return [p, u.id];
  })) as Record<Perfil, string>;
  const veiculos = ['Furgão 01', 'Furgão 02', 'Picape 01', 'Carro leve 01', 'Carro leve 02'].map((descricao, i) => comId(t.veiculos, { descricao, placa: `DEM0A0${i + 1}`, criadoEm: instante(inicio) }));
  // Tarifas começam depois do início dos dados: os atendimentos mais antigos ficam com "custo incompleto".
  const vig1 = `${somarMeses(mesDe(hoje), -9)}-01`, vig2 = `${somarMeses(mesDe(hoje), -3)}-01`;
  const tarifas: { tipo: 'hora' | 'km'; prof: string | null; valor: number; desde: Data }[] = [
    { tipo: 'hora', prof: null, valor: 5200, desde: vig1 }, { tipo: 'hora', prof: null, valor: 5600, desde: vig2 }, { tipo: 'hora', prof: tecnicos[3]!.id, valor: 7400, desde: vig1 }, { tipo: 'km', prof: null, valor: 145, desde: vig1 }];
  for (const x of tarifas) comId(t.tarifasCusto, { tipo: x.tipo, profissionalId: x.prof, valorCentavos: x.valor, vigenciaInicio: x.desde, autorId: usuario.controladoria, criadoEm: instante(x.desde) });
  const tarifa = (tipo: 'hora' | 'km', prof: string | null, d: Data): number | null => {
    const v = (p: string | null) => tarifas.filter((x) => x.tipo === tipo && x.prof === p && x.desde <= d).at(-1)?.valor;
    return (prof ? v(prof) : undefined) ?? v(null) ?? null;
  };

  /* ---------- Clientes ---------- */
  const cnpjDemo = (n: number) => {
    const base = `DEMO${String(n).padStart(4, '0')}0001`;
    const v = [...base].map((c) => c.charCodeAt(0) - 48);
    const dv = (l: number[]) => { let p = 2, s = 0; for (const x of [...l].reverse()) { s += x * p; p = p === 9 ? 2 : p + 1; } const r = s % 11; return r < 2 ? 0 : 11 - r; };
    const d1 = dv(v);
    return `${base}${d1}${dv([...v, d1])}`;
  };
  const CIDADES = [['São José dos Campos', 'SP'], ['Jacareí', 'SP'], ['Taubaté', 'SP'], ['Campinas', 'SP'], ['Sorocaba', 'SP'], ['Betim', 'MG']] as const;
  const clientes = ['Laticínios Exemplo do Vale', 'Metalúrgica Fictícia', 'Papel e Celulose Amostra', 'Química Inventada', 'Hospital Modelo Demonstração', 'Alimentos Faz de Conta', 'Autopeças Protótipo', 'Bebidas Imaginárias',
    'Têxtil Simulada', 'Plásticos Demonstração', 'Usina Hipotética', 'Vidros Exemplares', 'Condomínio Fictício Industrial', 'Gráfica de Mentira'].map((nome, i) => {
    const c = comId(t.clientes, { razaoSocial: `${nome} Ltda (fictícia)`, nomeFantasia: nome, cpfCnpj: i === 13 ? null : cnpjDemo(i + 1), ativo: i !== 13, criadoEm: instante(inicio) });
    const [cidade, uf] = CIDADES[i % CIDADES.length]!;
    const endereco = comId(t.clienteEnderecos, { clienteId: c.id, rotulo: 'Fábrica', logradouro: 'Rua dos Exemplos', numero: String(100 + i * 10), complemento: null, bairro: 'Distrito Fictício', cidade, uf, cep: null, principal: true });
    if (i % 4 === 0) comId(t.clienteEnderecos, { clienteId: c.id, rotulo: 'Depósito', logradouro: 'Avenida Imaginária', numero: String(i + 1), cidade: 'São Paulo', uf: 'SP', principal: false });
    const contato = comId(t.clienteContatos, { clienteId: c.id, nome: `${um(['Marina', 'Otávio', 'Paula', 'Renato', 'Sílvia'])} Contato Fictício`, cargo: um(['Manutenção', 'Compras', 'Segurança do Trabalho']), telefone: `(12) 5550-${String(1000 + i)}`, email: `contato${i + 1}@exemplo.com`, principal: true });
    if (i % 3 === 0) comId(t.clienteContatos, { clienteId: c.id, nome: 'Recepção Exemplo', cargo: 'Portaria', telefone: `(12) 5550-${2000 + i}`, email: null, principal: false });
    const equipamentos = [
      comId(t.equipamentos, { clienteId: c.id, nome: i % 2 ? 'Vaso de pressão — ar comprimido' : 'Caldeira a vapor', serie: `FIC-${1000 + i}`, marca: 'Marca Exemplo', modelo: `MX-${i + 1}`, patrimonio: `PAT-${200 + i}`,
        nr13Tipo: i % 2 ? 'vaso' : 'caldeira', nr13Categoria: i % 2 ? 'III' : 'B', nr13Pmta: i % 2 ? '10 kgf/cm²' : '12 kgf/cm²', nr13Ano: 2005 + i, nr13FluidoClasse: i % 2 ? 'Ar comprimido / C' : null,
        nr13ProximaExterna: somarDias(hoje, [-12, 18, 200, 330, 45][i % 5]!), nr13ProximaInterna: somarDias(hoje, [160, 400, -30, 700, 25][i % 5]!) }),
      comId(t.equipamentos, { clienteId: c.id, nome: 'Manômetro de processo', serie: `MAN-${300 + i}`, marca: 'Marca Exemplo', modelo: '0 a 16 bar', patrimonio: null }),
    ];
    return { ...c, endereco, contato, equipamentos };
  });
  const ativos = clientes.filter((c) => c.ativo);

  /* ---------- Serviços: usa o catálogo inicial e completa preço de demonstração ---------- */
  const servicos = Object.fromEntries((await db.select().from(t.servicos)).map((s) => [s.nomeMapa, s])) as Record<string, typeof t.servicos.$inferSelect>;
  const PRECO: Record<string, number> = { 'Insp. CALDEIRA': 480000, 'Insp.': 165000, 'Calib.PSV': 18500, 'Calib.PI': 7200, 'Calib.': 9800, 'Eletr.': 230000, 'Manut.': 210000, 'Seg. Trab.': 320000, 'Treinamento': 240000, 'Acerto de NF': 0, 'Adequação e Proc.': 390000, 'Assess. Tecnica': 275000 };
  const POR_PECA = new Set(['Calib.PSV', 'Calib.PI', 'Calib.']);

  /* ---------- Propostas, OS e escopos ---------- */
  type ItemSpec = { servico: string; quantidade?: number; unitario?: number; desconto?: Desconto | null; previsto?: Quantidades };
  type Esc = Linha<typeof t.escopos> & { servicoNome: string; previsto: Quantidades };
  type OsSeed = { os: Linha<typeof t.ordensServico>; cliente: (typeof clientes)[number]; escopos: Esc[]; proposta: Linha<typeof t.propostas> };
  let numeroProposta = 1000, numeroSeqOs = 0;
  const prevDe = (i: ItemSpec): Quantidades => {
    if (i.previsto) return i.previsto;
    const n = i.quantidade ?? 1;
    if (POR_PECA.has(i.servico)) return { ...SEM_DOCUMENTO, certificado: n };
    if (i.servico === 'Treinamento') return { ...SEM_DOCUMENTO, certificado: entre(8, 25) };
    if (i.servico === 'Seg. Trab.') return { ...SEM_DOCUMENTO, laudo: entre(1, 3) };
    if (i.servico === 'Acerto de NF') return SEM_DOCUMENTO;
    return { ...SEM_DOCUMENTO, relatorio: Math.max(1, n), art: i.servico === 'Insp. CALDEIRA' ? 1 : 0 };
  };
  const proposta = (p: { cliente?: (typeof clientes)[number]; criada: Data; itens: ItemSpec[]; estado: Proposta['estado']; enviada?: Data; decidida?: Data; desconto?: Desconto | null; contrato?: { mesInicial: Mes; meses: number }; validade?: Data; motivo?: string; revisao?: number }) => {
    const cliente = p.cliente ?? um(ativos);
    const itens = p.itens.map((i) => ({ ...i, quantidadeMilesimos: (i.quantidade ?? 1) * 1000, unitarioCentavos: i.unitario ?? PRECO[i.servico]!, desconto: i.desconto ?? null }));
    const calc = calcularProposta(itens, p.desconto ?? null, p.contrato?.meses ?? 1);
    const linha = comId(t.propostas, {
      numero: ++numeroProposta, revisao: p.revisao ?? 1, clienteId: cliente.id, contatoId: cliente.contato.id, enderecoId: cliente.endereco.id, tipo: p.contrato ? 'CONTRATO' : 'SPOT', estado: p.estado,
      validade: p.validade ?? somarDias(p.enviada ?? p.criada, 30), contratoMesInicial: p.contrato?.mesInicial ?? null, contratoMeses: p.contrato?.meses ?? null, descontoTipo: p.desconto?.tipo ?? null, descontoValor: p.desconto?.valor ?? null,
      subtotalCentavos: calc.subtotalCentavos, descontoCentavos: calc.descontoCentavos, totalMensalCentavos: calc.totalMensalCentavos, totalCentavos: calc.totalCentavos,
      condicoes: 'Pagamento em 28 dias. Texto de demonstração.', motivo: p.motivo ?? null, enviadaEm: p.enviada ?? null, decididaEm: p.decidida ? passou(p.decidida, '15:00') : null,
      canceladaEm: p.estado === 'cancelada' ? passou(p.decidida ?? p.criada, '16:00') : null, autorId: usuario.comercial, criadoEm: passou(p.criada, '09:00'), atualizadoEm: passou(p.decidida ?? p.enviada ?? p.criada, '15:00'),
    });
    if (p.estado === 'cancelada') linha.decididaEm = null;
    const linhasItem = itens.map((i, ordem) => comId(t.propostaItens, {
      propostaId: linha.id, ordem, servicoId: servicos[i.servico]!.id, descricao: `${servicos[i.servico]!.nome} — item de demonstração`, quantidadeMilesimos: i.quantidadeMilesimos, unitarioCentavos: i.unitarioCentavos,
      descontoTipo: i.desconto?.tipo ?? null, descontoValor: i.desconto?.valor ?? null, municipioExecucao: cliente.endereco.cidade, previsto: prevDe(i), diasPlanejados: servicos[i.servico]!.modelo.diasPlanejados, ...calc.itens[ordem]!,
    }));
    const auditar = (acao: 'criar' | 'transicao', resumo: string, em: Date, por: string) => comId(t.auditoria, { acao, entidade: 'proposta', entidadeId: linha.id, resumo, em, usuarioId: usuario[por as Perfil], usuarioNome: `${ROTULO_PERFIL[por as Perfil]} Demonstração` });
    auditar('criar', `Proposta ${linha.numero} criada`, linha.criadoEm!, 'comercial');
    if (p.estado === 'aprovada') auditar('transicao', `Proposta ${linha.numero} aprovada`, linha.decididaEm!, 'diretoria');
    return { linha, itens: p.itens, linhasItem, calc, cliente, contrato: p.contrato ?? null };
  };
  const aprovar = (p: ReturnType<typeof proposta>): OsSeed => {
    const data = dataSP(p.linha.decididaEm!);
    const os = comId(t.ordensServico, { numero: ++numeroSeqOs, codigoBase: String(p.linha.numero), clienteId: p.cliente.id, propostaId: p.linha.id, contatoId: p.cliente.contato.id, enderecoId: p.cliente.endereco.id, tipo: p.linha.tipo, criadoEm: p.linha.decididaEm! });
    const meses = p.contrato ? Array.from({ length: p.contrato.meses }, (_, i) => somarMeses(p.contrato!.mesInicial, i)) : [null];
    const escopos = meses.flatMap((mes) => p.linhasItem.map((item, indice): Esc => {
      const s = servicos[p.itens[indice]!.servico]!;
      const previsto = item.previsto!;
      const modelo = tecnicoPelaQuantidade(s.modelo, item.quantidadeMilesimos);
      const linha = comId(t.escopos, {
        osId: os.id, propostaItemId: item.id, codigo: codigoEscopo(p.linha.numero, indice, mes), ano: Number((mes ?? data).slice(0, 4)), indice, servicoId: s.id, grupo: s.grupo, natureza: 'servico', exigeCampo: s.exigeCampo,
        exigeArt: s.nomeMapa === 'Insp. CALDEIRA', descricao: item.descricao, municipioExecucao: item.municipioExecucao, mesReferencia: mes, dataEnvioEscopo: data, diasPlanejados: item.diasPlanejados,
        previstoRelatorio: previsto.relatorio, previstoCertificado: previsto.certificado, previstoLaudo: previsto.laudo, previstoArt: previsto.art, ...modelo, valorCentavos: item.liquidoCentavos, criadoEm: p.linha.decididaEm!, atualizadoEm: p.linha.decididaEm!,
      });
      return comExtras(linha, { servicoNome: s.nomeMapa!, previsto });
    }));
    return { os, cliente: p.cliente, escopos, proposta: p.linha };
  };
  /** Extras não enumeráveis: não vão para o insert. */
  const comExtras = <A extends object, B extends object>(a: A, b: B): A & B => {
    for (const [k, v] of Object.entries(b)) Object.defineProperty(a, k, { value: v, enumerable: false, writable: true });
    return a as A & B;
  };

  /* ---------- Agenda ---------- */
  // Quem aparece nos exemplos fixos (vitrine, no fim) já nasce ocupado: o sorteio não pode criar conflito de agenda por acaso.
  const ocupado: { quem: string; de: Data; ate: Data }[] = [
    { quem: tecnicoDemo.id, de: somarDias(hoje, -2), ate: somarDias(hoje, 3) },
    ...[tecnicos[1]!.id, tecnicos[2]!.id, veiculos[4]!.id].map((quem) => ({ quem, de: hoje, ate: hoje })),
    { quem: tecnicos[4]!.id, de: somarDias(hoje, -5), ate: somarDias(hoje, -3) },
  ];
  const livre = (quem: string, de: Data, fim: Data) => !ocupado.some((o) => o.quem === quem && o.de <= fim && de <= o.ate);
  const reservar = (quem: string, de: Data, fim: Data) => { ocupado.push({ quem, de, ate: fim }); return quem; };
  const buscarVaga = (de: Data, dias: number): { de: Data; fim: Data; prof: string; veiculo: string } => {
    for (let d = diaUtil(de); ; d = diaUtil(somarDias(d, 1))) {
      const fim = diaUtil(somarDias(d, Math.max(0, dias - 1)));
      const desloc = entre(0, tecnicos.length - 1);
      const prof = tecnicos.map((_, i) => tecnicos[(i + desloc) % tecnicos.length]!.id).find((p) => livre(p, d, fim));
      const veiculo = veiculos.map((v) => v.id).find((v) => livre(v, d, fim));
      if (prof && veiculo) return { de: d, fim, prof: reservar(prof, d, fim), veiculo: reservar(veiculo, d, fim) };
    }
  };

  const anexo = (dono: { atendimentoId?: string; documentoId?: string; notaId?: string }, finalidade: (typeof t.FINALIDADES_ANEXO_BANCO)[number], nome: string, tipo: string, conteudo: Buffer, por: string, em: Date, legenda: string | null = null) => {
    const id = uuid();
    const caminho = `${id.slice(0, 2)}/${id}.${tipo === 'image/png' ? 'png' : 'pdf'}`;
    arquivos.push({ caminho, conteudo });
    return incluir(t.anexos, { id, finalidade, nome, tipo, tamanho: conteudo.length, sha256: sha256(conteudo), caminho, legenda, enviadoPor: por, criadoEm: em, tiradaEm: finalidade === 'foto' ? em : null, ...dono }) as Linha<typeof t.anexos>;
  };
  const TESTE_DO_SERVICO: Record<string, Teste> = { 'Insp. CALDEIRA': 'inspecoes.interna', 'Insp.': 'inspecoes.externa', 'Calib.PSV': 'instrumentos.calibracao', 'Calib.PI': 'instrumentos.calibracao', 'Calib.': 'instrumentos.calibracao', 'Eletr.': 'eletrica.inspecao', 'Manut.': 'caldeiraria.manutencao', 'Seg. Trab.': 'sst.ruido', 'Treinamento': 'treinamentos.nr12' };
  const TIPO_OS: Record<string, RegistroCampo['tiposServico'][number]> = { inspecao: 'inspecao', instrumentacao: 'calibracao', eletrica: 'manutencao', outros: 'visita_tecnica' };
  const nomeDe = (id: string) => tecnicos.find((x) => x.id === id)!.nome;

  type AtSpec = {
    o: OsSeed; escopos: Esc[]; de: Data; fim: Data; prof: string; veiculo: string | null; auxiliares?: string[]; estado: NonNullable<Novo<typeof t.atendimentos>['estado']>; horas?: [string, string];
    /** Por código de escopo; padrão = previsto. */ executado?: Record<string, Quantidades>; motivo?: string; dispensa?: boolean; inicioReal?: Date; foto?: boolean; despesas?: number; observacao?: string;
  };
  const atendimento = (s: AtSpec) => {
    const iniciado = ['em_andamento', 'pausado', 'concluido'].includes(s.estado);
    const concluido = s.estado === 'concluido';
    const inicioReal = iniciado ? (s.inicioReal ?? instante(s.de, '08:10')) : null;
    const terminoReal = concluido ? instante(s.fim, '16:40') : null;
    const at = comId(t.atendimentos, {
      osId: s.o.os.id, estado: s.estado, veiculoId: s.veiculo, dataInicio: s.de, dataFim: s.fim, horaInicio: s.horas?.[0] ?? null, horaFim: s.horas?.[1] ?? null, observacao: s.observacao ?? null, motivo: s.motivo ?? null, inicioReal, terminoReal,
      criadoPor: usuario.planejamento, criadoEm: new Date(Math.max(s.o.os.criadoEm!.getTime() + 3_600_000, instante(somarDias(s.de, -10)).getTime())), atualizadoEm: terminoReal ?? inicioReal ?? s.o.os.criadoEm!, versao: concluido ? 4 : iniciado ? 3 : 1,
      ...(s.dispensa ? { dispensaTipo: 'ausente' as const, dispensaObservacao: 'Contato não estava no local ao fim do serviço (exemplo).', dispensaEm: terminoReal, dispensaPor: usuario.tecnico } : {}),
    });
    incluir(t.atendimentoEquipe, { atendimentoId: at.id, profissionalId: s.prof, papel: 'responsavel' });
    for (const a of s.auxiliares ?? []) incluir(t.atendimentoEquipe, { atendimentoId: at.id, profissionalId: a, papel: 'auxiliar' });
    const checklist = s.escopos.flatMap((esc) => esc.atividades!.map((a) => ({ escopoId: esc.id, ...a }))).map((a, ordem) => comId(t.atendimentoChecklist, { atendimentoId: at.id, escopoId: a.escopoId, ordem, texto: a.texto, obrigatoria: a.obrigatoria }));
    const executados = s.escopos.map((esc) => ({ escopoId: esc.id, ...(s.executado?.[esc.codigo] ?? { ...SEM_DOCUMENTO, ...esc.previsto }) }));
    for (const x of executados) incluir(t.atendimentoEscopos, { atendimentoId: at.id, escopoId: x.escopoId, ...(concluido ? { executadoRelatorio: x.relatorio, executadoCertificado: x.certificado, executadoLaudo: x.laudo, executadoArt: x.art } : {}) });
    if (!iniciado) return { at, executados: null };

    const eq = s.o.cliente.equipamentos[0]!;
    const registro: RegistroCampo = {
      ...registroVazio(), equipamentos: [{ id: uuid(), equipamentoId: eq.id, nome: eq.nome, serie: eq.serie ?? null, marca: eq.marca ?? null, modelo: eq.modelo ?? null, patrimonio: eq.patrimonio ?? null, acessorios: null, atendido: true, observacao: null }],
      relatoCliente: 'Solicitação de exemplo registrada pelo cliente.', tiposServico: [...new Set(s.escopos.map((x) => TIPO_OS[x.grupo]!))], descricao: concluido ? `Serviço executado conforme o escopo ${s.escopos.map((x) => x.codigo).join(', ')}. Texto de demonstração.` : null,
      checklist: checklist.map((c, i) => ({ id: c.id, concluido: concluido || i < 3, observacao: null })),
      testes: s.escopos.flatMap((x) => { const k = TESTE_DO_SERVICO[x.servicoNome]; return k ? [{ teste: k, quantidade: Math.max(1, somaDocumentos(x.previsto) ?? 1), outro: null }] : []; }).filter((x, i, l) => l.findIndex((y) => y.teste === x.teste) === i),
      avarias: s.foto && concluido ? [{ id: uuid(), tipo: 'avaria', descricao: 'Marca de corrosão leve no suporte (exemplo).', anexoIds: [] }] : [],
      materiaisUsados: concluido && s.escopos.some((x) => x.servicoNome === 'Manut.') ? [{ id: uuid(), descricao: 'Junta de vedação de exemplo', quantidadeMilesimos: 2000, unidade: 'un' }] : [],
      executados: concluido ? executados : [],
    };
    const fim = terminoReal ?? agora;
    const fotos = s.foto ? [0, 1].map((i) => anexo({ atendimentoId: at.id }, 'foto', `foto-${i + 1}.png`, 'image/png', fotoExemplo(entre(1, 9)), usuario.tecnico, new Date(Math.min(agora.getTime(), inicioReal!.getTime() + (i + 1) * 600_000)), 'Foto de exemplo')) : [];
    incluir(t.registrosCampo, { atendimentoId: at.id, registro, atualizadoEm: fim, atualizadoPor: usuario.tecnico });

    // Horas, km e despesas
    for (const prof of [s.prof, ...(s.auxiliares ?? [])]) {
      const ap = comId(t.apontamentos, { atendimentoId: at.id, profissionalId: prof, criadoEm: inicioReal!, atualizadoEm: fim });
      for (let d = s.de; d <= s.fim && d <= hoje; d = somarDias(d, 1)) if (diaUtil(d) === d) for (const [a, b] of [['08:10', '12:00'], ['13:00', '16:40']] as const)
        if (instante(d, b) <= fim) comId(t.apontamentoHoras, { apontamentoId: ap.id, inicio: instante(d, a), fim: instante(d, b), tarifaCentavos: tarifa('hora', prof, d) });
      if (prof !== s.prof) continue;
      if (s.veiculo && concluido) { const km = entre(20_000, 90_000) * 1000; comId(t.deslocamentos, { apontamentoId: ap.id, data: s.de, veiculoId: s.veiculo, kmInicialMetros: km, kmFinalMetros: km + entre(15, 180) * 1000, tarifaCentavos: tarifa('km', null, s.de) }); }
      for (let i = 0; i < (s.despesas ?? 0); i++) {
        const recente = diasEntre(s.de, hoje) < 20;
        const semFoto = chance(0.3);
        const situacao = recente ? 'pendente' : chance(0.08) ? 'recusada' : 'aprovada';
        const comp = semFoto ? null : anexo({ atendimentoId: at.id }, 'comprovante', 'comprovante.png', 'image/png', fotoExemplo(entre(1, 9)), usuario.tecnico, inicioReal!);
        comId(t.despesas, { apontamentoId: ap.id, data: s.de, categoria: um(['alimentacao', 'pedagio', 'combustivel', 'hospedagem'] as const), valorCentavos: entre(1500, 28000), descricao: 'Despesa de exemplo', fornecedor: 'Fornecedor Fictício', formaPagamento: um(['colaborador', 'empresa'] as const),
          comprovanteId: comp?.id ?? null, justificativaSemComprovante: semFoto ? 'Comprovante extraviado (exemplo)' : null, situacao, motivoRecusa: situacao === 'recusada' ? 'Fora do período do atendimento (exemplo)' : null, ...(recente ? {} : { decididaPor: usuario.controladoria, decididaEm: instante(somarDias(s.de, 12)) }) });
      }
    }
    for (const m of registro.materiaisUsados) { const esc = s.escopos.find((x) => x.servicoNome === 'Manut.')!; incluir(t.lancamentosCusto, { id: m.id, escopoId: esc.id, fase: 'realizado', tipo: 'material', descricao: m.descricao, quantidade: m.quantidadeMilesimos, tarifaCentavos: chance(0.7) ? entre(1200, 9000) : null, data: s.de, atendimentoId: at.id }); }
    if (!concluido) return { at, executados: null };

    // Assinaturas e retrato
    const conteudoSha256 = hashConteudoAssinado(registro, fotos);
    const assinar = (papel: 'tecnico' | 'cliente', nome: string, cargo: string, minuto: number) => {
      const imagem = rabisco(entre(1, 60));
      const em = new Date(terminoReal!.getTime() - minuto * 60_000);
      const img = anexo({ atendimentoId: at.id }, 'assinatura', `assinatura-${papel}.png`, 'image/png', imagem, usuario.tecnico, em);
      return { ...comId(t.assinaturas, { atendimentoId: at.id, revisao: 1, papel, nome, cargo, documento: null, anexoId: img.id, colhidaPor: usuario.tecnico, emAparelho: em, emServidor: new Date(em.getTime() + 4000), offline: false, textoAceiteVersao: 1, conteudoSha256, ip: '192.0.2.10', navegador: 'Navegador de demonstração' }), imagemSha: img.sha256 };
    };
    const assinaturas = [assinar('tecnico', nomeDe(s.prof), 'Técnico', 3), ...(s.dispensa ? [] : [assinar('cliente', s.o.cliente.contato.nome, s.o.cliente.contato.cargo!, 1)])];
    const conteudo: ConteudoRetrato = {
      revisao: 1, os: numeroOs(s.o.os.numero), cliente: { razaoSocial: s.o.cliente.razaoSocial, cpfCnpj: s.o.cliente.cpfCnpj ?? null },
      endereco: { ...pick(s.o.cliente.endereco, ['id', 'logradouro', 'cidade', 'uf']), rotulo: s.o.cliente.endereco.rotulo ?? null, numero: s.o.cliente.endereco.numero ?? null, complemento: null, bairro: s.o.cliente.endereco.bairro ?? null, cep: null, principal: true },
      contato: { id: s.o.cliente.contato.id, nome: s.o.cliente.contato.nome, cargo: s.o.cliente.contato.cargo ?? null, telefone: s.o.cliente.contato.telefone ?? null, email: s.o.cliente.contato.email ?? null, principal: true },
      responsavel: nomeDe(s.prof), auxiliares: (s.auxiliares ?? []).map(nomeDe), inicioReal: inicioReal!.toISOString(), terminoReal: terminoReal!.toISOString(),
      escopos: s.escopos.map((x) => ({ codigo: x.codigo, servico: servicos[x.servicoNome]!.nome, descricao: x.descricao ?? null })), registro, checklist: checklist.map((c) => ({ id: c.id, escopoId: c.escopoId, texto: c.texto, obrigatoria: c.obrigatoria! })),
      fotos: fotos.map((f) => ({ id: f.id, sha256: f.sha256, legenda: f.legenda ?? null })),
      assinaturas: assinaturas.map((a) => ({ id: a.id, papel: a.papel, nome: a.nome, cargo: a.cargo ?? null, documento: null, colhidaPor: 'Técnico Demonstração', emAparelho: a.emAparelho.toISOString(), emServidor: a.emServidor!.toISOString(), offline: false, textoAceiteVersao: 1, revisao: 1, sha256: a.imagemSha, ip: a.ip ?? null, navegador: a.navegador ?? null })),
      dispensaCliente: s.dispensa ? { tipo: 'ausente', observacao: at.dispensaObservacao!, em: terminoReal!.toISOString(), autor: 'Técnico Demonstração' } : null, textoAceite,
    };
    const texto = JSON.stringify(conteudo);
    comId(t.retratos, { atendimentoId: at.id, revisao: 1, conteudo: texto, sha256: sha256(texto), autorId: usuario.tecnico, criadoEm: terminoReal! });
    return { at, executados };
  };
  const [aceite] = await db.select().from(t.textosAceite).where(eq(t.textosAceite.versao, 1));
  const textoAceite = aceite!.texto;

  /* ---------- Documentos e notas ---------- */
  type DatasDoc = { tecnica: Data | null; inicioRev: Data | null; terminoRev: Data | null; cliente: Data | null };
  let numeroDoc = 0;
  const documento = (esc: Esc, o: OsSeed, atendimentoId: string | null, tipo: (typeof TIPOS)[number] | 'art', quantidade: number, d: DatasDoc, forcar: Partial<Novo<typeof t.documentos>> = {}) => {
    const estado = !d.tecnica ? 'em_elaboracao' : !d.inicioRev ? 'aguardando_revisao' : !d.terminoRev ? 'em_revisao' : !d.cliente ? 'liberado' : 'enviado';
    const ref = d.tecnica ?? hoje;
    const doc = comId(t.documentos, { escopoId: esc.id, atendimentoId, tipo, numero: `${{ relatorio: 'REL', certificado: 'CER', laudo: 'LAU', art: 'ART' }[tipo]}-DEMO-${String(++numeroDoc).padStart(5, '0')}`, titulo: `${servicos[esc.servicoNome]!.nome} — ${o.cliente.nomeFantasia}`, quantidade, estado,
      sensivel: esc.servicoNome === 'Seg. Trab.', revisaoAtual: 1, responsavelRevisaoId: d.inicioRev ? usuario.suporte : null, inicioRevisao: d.inicioRev, terminoRevisao: d.terminoRev, liberacaoTecnicaEm: d.tecnica, liberadoEm: d.terminoRev, enviadoClienteEm: d.cliente,
      criadoPor: usuario.planejamento, criadoEm: instante(somarDias(ref, -1)), atualizadoEm: instante(d.cliente ?? d.terminoRev ?? d.inicioRev ?? ref), ...forcar });
    const pdf = pdfExemplo(['DOCUMENTO DE DEMONSTRACAO', `${doc.numero} - revisao 1`, `Escopo ${esc.codigo}`, 'Sem valor tecnico ou legal.']);
    const an = anexo({ documentoId: doc.id }, 'documento', `${doc.numero}.pdf`, 'application/pdf', pdf, usuario.planejamento, doc.criadoEm!);
    comId(t.documentoRevisoes, { documentoId: doc.id, revisao: 1, anexoId: an.id, autorId: usuario.planejamento, criadaEm: doc.criadoEm!, liberadaEm: d.terminoRev ? instante(d.terminoRev) : null });
    return doc;
  };
  const documentosDoEscopo = (esc: Esc, o: OsSeed, atId: string | null, q: Quantidades, d: DatasDoc) => {
    for (const tipo of TIPOS) {
      const n = q[tipo] ?? 0;
      if (n > 12 && chance(0.5)) { documento(esc, o, atId, tipo, Math.floor(n / 2), d); documento(esc, o, atId, tipo, n - Math.floor(n / 2), d); } else if (n) documento(esc, o, atId, tipo, n, d);
    }
    if (q.art) { const a = documento(esc, o, atId, 'art', 1, d); incluir(t.arts, { documentoId: a.id, numero: `DEMO-${a.numero}`, uf: 'SP', tipo: 'obra_servico', profissional: 'Responsável Técnico Fictício', registroProfissional: 'DEMO-0000', dataRegistro: d.tecnica, situacao: 'registrada' }); }
  };
  const CNPJ_EMPRESA = cnpjDemo(9999);
  let numeroNota = 500;
  const nota = (o: OsSeed, data: Data, partes: { esc: Esc; valor: number }[], extra: Partial<Novo<typeof t.notas>> = {}) => {
    const bruto = partes.reduce((s, p) => s + p.valor, 0);
    const n = comId(t.notas, { emitenteCnpj: CNPJ_EMPRESA, tipo: 'servico', serie: '1', numero: String(++numeroNota), dataEmissao: data, clienteId: o.cliente.id, municipioEmissor: 'São José dos Campos', valorBrutoCentavos: bruto, criadoEm: instante(data), atualizadoEm: instante(data), ...extra });
    for (const p of partes) incluir(t.notaEscopos, { notaId: n.id, escopoId: p.esc.id, valorCentavos: p.valor });
    // Alíquota só para demonstrar o campo; não é orientação fiscal.
    if (chance(0.3)) comId(t.notaRetencoes, { notaId: n.id, tributo: 'iss', descricao: 'Exemplo', baseCentavos: bruto, aliquotaBp: 200, valorCentavos: Math.round(bruto * 0.02) });
    return n;
  };
  const custoPrevisto = (esc: Esc, d: Data) => {
    const add = (tipo: 'hora' | 'km' | 'material' | 'despesa', descricao: string, quantidade: number, tarifaCentavos: number | null, ordem: number) => comId(t.lancamentosCusto, { escopoId: esc.id, fase: 'previsto', tipo, descricao, quantidade, tarifaCentavos, ordem, criadoEm: instante(d) });
    add('hora', 'Mão de obra', Math.max(1, esc.diasPlanejados ?? 1) * 450, 5200, 0); add('km', 'Deslocamento', entre(30, 160) * 1000, 145, 1);
    if (chance(0.5)) add('material', 'Materiais do escopo', entre(1, 6) * 1000, entre(1500, 9000), 2);
    if (chance(0.4)) add('despesa', 'Alimentação e pedágio', 1, entre(4000, 20000), 3);
  };

  /* ---------- Histórico: 12 meses ---------- */
  const PESOS: [string, number][] = [['Calib.PSV', 24], ['Insp.', 22], ['Calib.PI', 18], ['Calib.', 7], ['Manut.', 7], ['Assess. Tecnica', 6], ['Seg. Trab.', 5], ['Eletr.', 5], ['Treinamento', 4], ['Insp. CALDEIRA', 3], ['Adequação e Proc.', 3]];
  const sortearServico = (semEletrica: boolean) => {
    const l = PESOS.filter(([n]) => !(semEletrica && n === 'Eletr.'));
    let x = sorteio() * l.reduce((s, [, p]) => s + p, 0);
    return l.find(([, p]) => (x -= p) < 0)?.[0] ?? 'Insp.';
  };
  const VOLUME = [9, 11, 15, 18, 22, 26, 12, 19, 14, 24, 17, 13, 12];
  /** Ritmo dos prazos por mês: 1 = rápido, 4 = lento. */ const RITMO = [2, 1, 2, 3, 5, 7, 2, 1, 1, 3, 4, 2, 1];
  const MULT = [0.6, 0.8, 1, 1.3, 1.5, 1.7, 0.7, 1.2, 0.9, 1.6, 1.1, 0.8, 1];
  for (let k = 0; k <= 12; k++) {
    const mes = somarMeses(mesDe(hoje), k - 12);
    for (let i = 0; i < VOLUME[k]!; i++) {
      const criada = diaUtil(somarDias(`${mes}-01`, Math.floor((i / VOLUME[k]!) * 27)));
      if (criada > hoje) break;
      const itens: ItemSpec[] = Array.from({ length: um([1, 1, 2, 2, 3, 4]) }, () => {
        const servico = sortearServico(k === 3 || k === 7);
        const quantidade = POR_PECA.has(servico) ? Math.ceil(entre(4, 26) * MULT[k]!) : servico === 'Insp.' ? entre(1, 5) : 1;
        return { servico, quantidade, unitario: Math.round((PRECO[servico]! * entre(90, 115)) / 100), desconto: chance(0.15) ? { tipo: 'percentual', valor: 500 } : null };
      });
      const enviada = diaUtil(somarDias(criada, entre(0, 3)));
      const decidida = diaUtil(somarDias(enviada, entre(1, 9)));
      const desconto: Desconto | null = chance(0.2) ? { tipo: 'percentual', valor: um([300, 500, 750]) } : null;
      if (enviada > hoje) { proposta({ criada, itens, estado: 'rascunho', desconto }); continue; }
      if (decidida > hoje) { proposta({ criada, itens, estado: 'enviada', enviada, desconto }); continue; }
      const sorte = sorteio();
      if (sorte < 0.12) { proposta({ criada, itens, estado: 'recusada', enviada, decidida, desconto, motivo: um(['Preço acima do esperado (exemplo)', 'Serviço adiado pelo cliente (exemplo)']) }); continue; }
      if (sorte < 0.15) { proposta({ criada, itens, estado: 'cancelada', enviada, decidida, desconto, motivo: 'Pedido duplicado (exemplo)' }); continue; }
      const o = aprovar(proposta({ criada, itens, estado: 'aprovada', enviada, decidida, desconto }));
      const metade = o.escopos.length > 2 ? [o.escopos.slice(0, 2), o.escopos.slice(2)] : [o.escopos];
      const enviados: { esc: Esc; em: Data }[] = [];
      for (const grupo of metade) {
        const dias = Math.max(...grupo.map((x) => Math.min(5, x.diasPlanejados ?? 1)));
        const v = buscarVaga(somarDias(decidida, entre(4, 20)), dias);
        const aux = chance(0.35) ? tecnicos.find((x) => x.id !== v.prof && livre(x.id, v.de, v.fim))?.id : undefined;
        if (aux) reservar(aux, v.de, v.fim);
        const passado = v.fim < hoje;
        const a = atendimento({ o, escopos: grupo, de: v.de, fim: v.fim, prof: v.prof, veiculo: v.veiculo, auxiliares: aux ? [aux] : [], estado: passado ? 'concluido' : v.de < hoje ? 'em_andamento' : diasEntre(hoje, v.de) < 6 ? 'encaminhado' : 'agendado', dispensa: passado && chance(0.07), foto: k > 10 && chance(0.4), despesas: chance(0.45) ? entre(1, 3) : 0 });
        for (const esc of grupo) {
          if (chance(0.55)) custoPrevisto(esc, decidida);
          if (chance(0.5)) incluir(t.escopoOsPapel, { escopoId: esc.id, numero: String(70000 + o.os.numero) });
          if (!passado) continue;
          const r = RITMO[k]!;
          const tecnica = ate(diaUtil(somarDias(v.fim, entre(r, 4 + r * 5)))), inicioRev = tecnica && ate(diaUtil(somarDias(tecnica, entre(1, 1 + r)))), terminoRev = inicioRev && ate(diaUtil(somarDias(inicioRev, entre(0, 1 + r))));
          const cliente = terminoRev && ate(diaUtil(somarDias(terminoRev, entre(0, 4 + r * 2)))), controladoria = terminoRev && ate(diaUtil(somarDias(terminoRev, entre(1, 1 + r * 3))));
          documentosDoEscopo(esc, o, a.at.id, a.executados!.find((x) => x.escopoId === esc.id)!, { tecnica, inicioRev, terminoRev, cliente });
          esc.dataLiberacao = tecnica; esc.envioControladoria = controladoria; esc.versao = tecnica ? 2 : 1;
          if (controladoria) enviados.push({ esc, em: controladoria });
        }
      }
      if (!enviados.length) continue;
      const ultimo = enviados.map((x) => x.em).sort().at(-1)!;
      const comValor = enviados.filter((x) => x.esc.valorCentavos);
      if (comValor.length > 1 && enviados.length === o.escopos.length && chance(0.5)) {
        const dataNota = ate(diaUtil(somarDias(ultimo, entre(1, 9))));
        if (dataNota) { nota(o, dataNota, comValor.map((x) => ({ esc: x.esc, valor: x.esc.valorCentavos! }))); for (const x of comValor) x.esc.devolucaoSuporte = dataNota; }
      } else for (const x of comValor) {
        const dataNota = ate(diaUtil(somarDias(x.em, entre(1, 12))));
        if (!dataNota) continue;
        const parcial = chance(0.14);
        const parte = parcial ? Math.round(x.esc.valorCentavos! * 0.4) : x.esc.valorCentavos!;
        nota(o, dataNota, [{ esc: x.esc, valor: parte }]);
        if (parcial) { const segunda = diasEntre(dataNota, hoje) > 60 ? somarDias(dataNota, 30) : null; if (segunda) nota(o, segunda, [{ esc: x.esc, valor: x.esc.valorCentavos! - parte }]); else continue; }
        x.esc.devolucaoSuporte = dataNota;
      }
    }
  }

  /* ---------- Contrato mensal ---------- */
  {
    const mesInicial = somarMeses(mesDe(hoje), -7);
    const contrato = aprovar(proposta({ cliente: ativos[4]!, criada: diaUtil(`${somarMeses(mesInicial, -1)}-10`), enviada: diaUtil(`${somarMeses(mesInicial, -1)}-12`), decidida: diaUtil(`${somarMeses(mesInicial, -1)}-20`), estado: 'aprovada', contrato: { mesInicial, meses: 12 }, itens: [{ servico: 'Assess. Tecnica' }, { servico: 'Acerto de NF', unitario: 0 }] }));
    for (const esc of contrato.escopos) {
      const m = esc.mesReferencia!;
      if (esc.servicoNome === 'Acerto de NF') {
        const d = diaUtil(`${m}-24`);
        if (d < hoje) Object.assign(esc, { conclusaoAdministrativa: d, dataLiberacao: d, envioControladoria: d, versao: 2 });
        continue;
      }
      if (`${m}-08` > somarDias(hoje, 25)) continue;
      const v = buscarVaga(`${m}-08`, 2);
      const passado = v.fim < hoje;
      const a = atendimento({ o: contrato, escopos: [esc], de: v.de, fim: v.fim, prof: v.prof, veiculo: v.veiculo, estado: passado ? 'concluido' : v.de < hoje ? 'em_andamento' : 'agendado' });
      if (!passado) continue;
      const tecnica = ate(diaUtil(somarDias(v.fim, 5))), rev = tecnica && ate(diaUtil(somarDias(tecnica, 2))), fimRev = rev && ate(diaUtil(somarDias(rev, 1))), cli = fimRev && ate(diaUtil(somarDias(fimRev, 1)));
      documentosDoEscopo(esc, contrato, a.at.id, esc.previsto, { tecnica, inicioRev: rev, terminoRev: fimRev, cliente: cli });
      Object.assign(esc, { dataLiberacao: tecnica, envioControladoria: cli, versao: 2 });
      const dn = cli && ate(diaUtil(somarDias(cli, 3)));
      if (dn) { nota(contrato, dn, [{ esc, valor: esc.valorCentavos! }]); esc.devolucaoSuporte = dn; }
    }
  }

  /* ---------- Vitrine: um exemplo fixo de cada situação ---------- */
  const d = (n: number) => { let x = somarDias(hoje, n); while (diaUtil(x) !== x) x = somarDias(x, -1); return x; };
  const novaOs = (n: number, itens: ItemSpec[], quando = -20) => aprovar(proposta({ cliente: ativos[n % ativos.length]!, criada: d(quando - 6), enviada: d(quando - 4), decidida: d(quando), estado: 'aprovada', itens }));
  const seis = { ...SEM_DOCUMENTO, certificado: 6 };
  const feito = (o: OsSeed, i: number, executado?: Quantidades, extra: Partial<AtSpec> = {}) => {
    return atendimento({ o, escopos: [o.escopos[i]!], de: d(-9), fim: d(-9), prof: um(tecnicos.slice(1)).id, veiculo: null, estado: 'concluido', executado: executado ? { [o.escopos[i]!.codigo]: executado } : undefined, ...extra }).at;
  };
  {
    const c = { servico: 'Calib.PSV', quantidade: 6, previsto: seis };
    const a = novaOs(0, [c, c, c, c]); // agendar · aguardando suprimentos · aguardando cliente · devolvido
    a.escopos[1]!.material = 'aguardando_material'; a.escopos[2]!.material = 'aguardando_cliente'; a.escopos[3]!.material = 'devolvido';
    const b = novaOs(1, [c, c, c, { servico: 'Insp.', quantidade: 2 }]); // reagendar · relatório · revisar escopo · executado
    feito(b, 0, { ...seis, certificado: 4 }); feito(b, 1, undefined, { foto: true, despesas: 2 }); feito(b, 2, { ...seis, certificado: 9 }, { dispensa: true });
    const semPrevisto = b.escopos[3]!;
    Object.assign(semPrevisto, { previstoRelatorio: null, previstoCertificado: null, previstoLaudo: null, previstoArt: null });
    feito(b, 3, { ...SEM_DOCUMENTO, relatorio: 2 });
    comId(t.escopoHistorico, { escopoId: semPrevisto.id, em: instante(d(-6)), autorId: usuario.planejamento, motivo: 'Quantidade a confirmar com o cliente (exemplo)', alteracoes: [{ campo: 'previsto.relatorio', rotulo: 'Relatórios previstos', antes: '2', depois: null }] });
    semPrevisto.versao = 2;
    const e = novaOs(2, [c, { servico: 'Manut.' }, { servico: 'Insp. CALDEIRA' }]); // cancelado · atrasado · caldeira agendada sem ART
    Object.assign(e.escopos[0]!, { canceladoEm: instante(d(-5)), canceladoMotivo: 'Cliente desistiu do item (exemplo)', canceladoPor: usuario.comercial, versao: 2 });
    atendimento({ o: e, escopos: [e.escopos[1]!], de: d(-3), fim: d(-3), prof: tecnicos[4]!.id, veiculo: null, estado: 'agendado' });
    const vg = buscarVaga(somarDias(hoje, 8), 2);
    atendimento({ o: e, escopos: [e.escopos[2]!], ...vg, estado: 'agendado' });
    const f = novaOs(3, [c, c], -15); // não realizado e cancelado
    atendimento({ o: f, escopos: [f.escopos[0]!], de: d(-4), fim: d(-4), prof: tecnicos[5]!.id, veiculo: null, estado: 'nao_realizado', motivo: 'Local fechado na chegada (exemplo)' });
    atendimento({ o: f, escopos: [f.escopos[1]!], de: d(-3), fim: d(-3), prof: tecnicos[6]!.id, veiculo: null, estado: 'cancelado', motivo: 'Data trocada pelo cliente (exemplo)' });

    // Documentos em cada estado
    const g = novaOs(5, [{ ...c, quantidade: 7, previsto: { ...seis, certificado: 7 } }], -40);
    const esc = g.escopos[0]!;
    const at = feito(g, 0);
    const base: DatasDoc = { tecnica: d(-7), inicioRev: null, terminoRev: null, cliente: null };
    documento(esc, g, at.id, 'certificado', 1, { ...base, tecnica: null });
    documento(esc, g, at.id, 'certificado', 1, base);
    documento(esc, g, at.id, 'certificado', 1, { ...base, inicioRev: d(-5) });
    const pend = documento(esc, g, at.id, 'certificado', 1, { ...base, inicioRev: d(-5) }, { estado: 'pendente' });
    comId(t.documentoPendencias, { documentoId: pend.id, motivo: 'Falta a foto da placa de identificação (exemplo)', destino: 'tecnico', abertaEm: instante(d(-4)), autorId: usuario.suporte });
    documento(esc, g, at.id, 'certificado', 1, { ...base, inicioRev: d(-6), terminoRev: d(-4) });
    documento(esc, g, at.id, 'certificado', 1, { ...base, inicioRev: d(-6), terminoRev: d(-5), cliente: d(-3) });
    documento(esc, g, at.id, 'certificado', 1, { ...base, tecnica: null }, { estado: 'cancelado', motivoCancelamento: 'Registrado em duplicidade (exemplo)' });
    // Faturamento: parcial, encerrado com saldo, nota cancelada e a faturar
    const h = novaOs(6, [c, c, c, c], -45);
    h.escopos.forEach((x, i) => {
      const r = feito(h, i);
      documentosDoEscopo(x, h, r.id, seis, { tecnica: d(-8), inicioRev: d(-7), terminoRev: d(-6), cliente: i === 3 ? null : d(-5) });
      Object.assign(x, { dataLiberacao: d(-8), envioControladoria: d(-5), versao: 2 });
    });
    const metade = Math.round(h.escopos[0]!.valorCentavos! / 2);
    nota(h, d(-3), [{ esc: h.escopos[0]!, valor: metade }]);
    nota(h, d(-3), [{ esc: h.escopos[1]!, valor: metade }]);
    Object.assign(h.escopos[1]!, { encerramentoFaturamentoEm: instante(d(-2)), encerramentoFaturamentoMotivo: 'Saldo abatido em acordo comercial (exemplo)', encerramentoFaturamentoPor: usuario.controladoria });
    nota(h, d(-4), [{ esc: h.escopos[2]!, valor: h.escopos[2]!.valorCentavos! }], { status: 'cancelada', canceladaEm: d(-2), canceladaMotivo: 'Dados do tomador incorretos (exemplo)', canceladaPor: usuario.controladoria });

    // Hoje, para o técnico de demonstração
    const j = novaOs(0, [c, { servico: 'Insp.', quantidade: 2 }, { servico: 'Calib.PI', quantidade: 8 }], -10);
    const demo = { prof: tecnicoDemo.id, de: hoje, fim: hoje };
    atendimento({ o: j, escopos: [j.escopos[0]!], ...demo, veiculo: veiculos[4]!.id, estado: 'em_andamento', horas: ['07:30', '10:30'], inicioReal: new Date(Math.min(instante(hoje, '07:35').getTime(), agora.getTime() - 60_000)), foto: true });
    const m = novaOs(4, [{ servico: 'Insp.', quantidade: 3 }], -8);
    const proximo = atendimento({ o: m, escopos: m.escopos, ...demo, veiculo: veiculos[4]!.id, auxiliares: [tecnicos[1]!.id], estado: 'encaminhado', horas: ['13:30', '16:30'], observacao: 'Entrar pela portaria 2 e pedir integração (exemplo).' });
    comId(t.notificacoes, { usuarioId: usuario.tecnico, tipo: 'atendimento_encaminhado', titulo: 'Novo atendimento', texto: `${m.cliente.nomeFantasia}, hoje às 13:30`, link: `/campo/${proximo.at.id}`, criadoEm: new Date(agora.getTime() - 5_400_000) });
    atendimento({ o: j, escopos: [j.escopos[1]!, j.escopos[2]!], prof: tecnicoDemo.id, de: diaUtil(somarDias(hoje, 1)), fim: diaUtil(somarDias(hoje, 1)), veiculo: null, estado: 'encaminhado', horas: ['08:00', '12:00'] });
    const n = novaOs(7, [{ servico: 'Eletr.' }], -12);
    const pausado = atendimento({ o: n, escopos: n.escopos, prof: tecnicos[2]!.id, auxiliares: [tecnicoDemo.id], de: hoje, fim: hoje, veiculo: null, estado: 'pausado', horas: ['10:45', '13:15'], inicioReal: new Date(Math.min(instante(hoje, '10:45').getTime(), agora.getTime() - 120_000)) });
    comId(t.atendimentoPausas, { atendimentoId: pausado.at.id, inicio: new Date(agora.getTime() - 60_000), motivo: 'Aguardando liberação da área (exemplo)' });
    comId(t.ocorrencias, { atendimentoId: pausado.at.id, tipo: 'acesso', texto: 'Área em uso pela produção; previsão de liberação em 1 hora (exemplo).', em: new Date(agora.getTime() - 60_000), autorId: usuario.tecnico });
    comId(t.notificacoes, { usuarioId: usuario.planejamento, tipo: 'ocorrencia', titulo: 'Ocorrência em campo', texto: `${numeroOs(n.os.numero)}: problema de acesso`, link: `/atendimentos/${pausado.at.id}`, criadoEm: new Date(agora.getTime() - 60_000) });

    // O único conflito de agenda da demonstração: a mesma pessoa em dois lugares no mesmo horário.
    const choque = novaOs(9, [{ servico: 'Insp.' }, { servico: 'Calib.PI', quantidade: 5 }], -7);
    const vc = buscarVaga(somarDias(hoje, 1), 1);
    atendimento({ o: choque, escopos: [choque.escopos[0]!], ...vc, estado: 'agendado', horas: ['08:00', '12:00'] });
    atendimento({ o: choque, escopos: [choque.escopos[1]!], ...vc, veiculo: null, estado: 'agendado', horas: ['10:00', '16:00'], observacao: 'Conflito proposital: serve para mostrar o aviso (exemplo).' });

    // Propostas em aberto
    proposta({ criada: d(-3), itens: [{ servico: 'Insp.', quantidade: 1, unitario: 14900, desconto: { tipo: 'percentual', valor: 500 } }], estado: 'rascunho' });
    proposta({ criada: d(-50), enviada: d(-48), validade: d(-18), itens: [{ servico: 'Seg. Trab.' }, { servico: 'Treinamento' }], estado: 'enviada' });
    const revisada = proposta({ criada: d(-12), enviada: d(-2), itens: [{ servico: 'Manut.' }], estado: 'enviada', desconto: { tipo: 'valor', valor: 15000 }, revisao: 2 });
    revisada.linha.versao = 4;
    const l = revisada.linha;
    const anterior: Proposta = {
      id: l.id, numero: l.numero, revisao: 1, cliente: { id: revisada.cliente.id, nome: revisada.cliente.razaoSocial }, tipo: 'SPOT', estado: 'enviada', vencida: false, validade: d(18), criadoEm: l.criadoEm!.toISOString(), enviadaEm: d(-10), decididaEm: null,
      contatoId: l.contatoId ?? null, enderecoId: l.enderecoId ?? null, contrato: null, desconto: null, observacao: null, condicoes: l.condicoes ?? null, motivo: null, os: null, revisoes: [], autor: 'Comercial Demonstração', avisos: [], versao: 2,
      subtotalCentavos: l.subtotalCentavos!, descontoCentavos: 0, totalMensalCentavos: l.subtotalCentavos!, totalCentavos: l.subtotalCentavos!,
      itens: revisada.linhasItem.map((i) => ({ id: i.id, servico: { id: i.servicoId, nome: 'Manut.' }, descricao: i.descricao ?? null, quantidadeMilesimos: i.quantidadeMilesimos, unitarioCentavos: i.unitarioCentavos, desconto: null, natureza: 'servico', municipioExecucao: i.municipioExecucao ?? null, previsto: i.previsto ?? null, diasPlanejados: i.diasPlanejados ?? null, escopo: null, motivoEscopo: null, subtotalCentavos: i.subtotalCentavos, descontoItemCentavos: 0, descontoRateadoCentavos: 0, liquidoCentavos: i.subtotalCentavos })),
    };
    comId(t.propostaRevisoes, { propostaId: l.id, revisao: 1, estado: 'enviada', totalCentavos: anterior.totalCentavos, conteudo: anterior, autorId: usuario.comercial, criadaEm: instante(d(-4)) });
  }

  /* ---------- Metas e indicadores manuais ---------- */
  const vendas = new Map<Mes, number>();
  for (const p of (linhas.get(t.propostas) ?? []) as Linha<typeof t.propostas>[]) if (p.estado === 'aprovada') { const m = mesDe(dataSP(p.decididaEm!)); vendas.set(m, (vendas.get(m) ?? 0) + p.totalCentavos!); }
  const ALCANCE = [112, 96, 78, 64, 104, 88, 0, 121, 100, 71, 93, 108, 60];
  ALCANCE.forEach((pct, k) => {
    const mes = somarMeses(mesDe(hoje), k - 12);
    if (pct) incluir(t.metasVendas, { mes, valorCentavos: Math.max(100_000, Math.round(((vendas.get(mes) ?? 0) * 100) / pct)), autorId: usuario.diretoria, criadoEm: instante(`${mes}-01`) });
  });
  const MANUAIS: Record<string, (number | null)[]> = {
    nao_conformidades: [1, 0, 3, 5, 2, 0, null, 1, 4, 2, 0, 1], absenteismo: [0.8, 1.6, 2.4, 3.5, 1.9, 1, 1.2, null, 2.8, 1.4, 0.9, 1.7], precisao_estoque: [82, 80, 71, 58, 66, 85, 80, 79, null, 88, 90, 74], saving_compras: [5.5, 4.2, 3.1, 2, 4, null, 3.6, 5, 6.1, 2.4, 4.8, 3.3],
    avaliacao_fornecedores: [9.2, 7.5, 6.4, 5.8, 8, 7.1, null, 9, 8.6, 6, 7.7, 8.9], hoteis_reprovados: [0, 1, 0, 2, 0, 3, 0, 1, 0, 0, null, 1], satisfacao_clientes: [96.5, 88, 72, 91], acidentes: [0, 1, 0, 0], programa_5s: [81, 63], treinamentos: [8], satisfacao_colaborador: [7.4],
  };
  let primeiro: Linha<typeof t.indicadorLancamentos> | null = null;
  for (const [codigo, valores] of Object.entries(MANUAIS)) {
    const def = definicaoIndicador(codigo as never);
    const passo = { mensal: 1, trimestral: 3, semestral: 6, anual: 12 }[def.periodicidade];
    valores.forEach((valor, i) => {
      const mes = somarMeses(mesDe(hoje), -passo * (valores.length - i));
      if (valor == null) return;
      const l = comId(t.indicadorLancamentos, { codigo: codigo as never, periodo: periodoDoMes(mes, def.periodicidade), valor, observacao: i === 3 ? 'Lançamento de demonstração' : null, autorId: usuario.qualidade, criadoEm: instante(`${somarMeses(mes, passo)}-01`), atualizadoEm: instante(`${somarMeses(mes, passo)}-01`) });
      primeiro ??= l;
    });
  }
  Object.assign(primeiro!, { versao: 2 });
  comId(t.indicadorCorrecoes, { lancamentoId: primeiro!.id, autorId: usuario.qualidade, motivo: 'Uma ocorrência foi reclassificada (exemplo)', alteracoes: [{ campo: 'valor', rotulo: 'Valor', antes: '2', depois: '1' }] });

  /* ---------- Gravação ---------- */
  const ORDEM: PgTable[] = [t.profissionais, t.usuarios, t.usuarioPerfis, t.veiculos, t.tarifasCusto, t.clientes, t.clienteEnderecos, t.clienteContatos, t.equipamentos, t.propostas, t.propostaItens, t.propostaRevisoes, t.ordensServico, t.escopos, t.escopoOsPapel, t.escopoHistorico,
    t.atendimentos, t.atendimentoEquipe, t.atendimentoEscopos, t.atendimentoChecklist, t.atendimentoPausas, t.registrosCampo, t.ocorrencias, t.documentos, t.notas, t.anexos, t.apontamentos, t.apontamentoHoras, t.deslocamentos, t.despesas, t.assinaturas, t.retratos,
    t.documentoRevisoes, t.documentoPendencias, t.arts, t.notaEscopos, t.notaRetencoes, t.lancamentosCusto, t.indicadorLancamentos, t.indicadorCorrecoes, t.metasVendas, t.notificacoes, t.auditoria];
  for (const k of linhas.keys()) if (!ORDEM.includes(k)) throw new Error(`Tabela fora da ordem: ${getTableName(k)}`);
  if (opcoes.pastaAnexos) for (const a of arquivos) {
    const destino = join(opcoes.pastaAnexos, a.caminho);
    await mkdir(dirname(destino), { recursive: true });
    await writeFile(destino, a.conteudo);
  }
  await db.transaction(async (tx) => {
    for (const tabela of ORDEM) {
      const l = linhas.get(tabela) ?? [];
      for (let i = 0; i < l.length; i += 300) await tx.insert(tabela).values(l.slice(i, i + 300));
    }
    for (const [nome, preco] of Object.entries(PRECO)) await tx.update(t.servicos).set({ precoPadraoCentavos: preco, exigeArt: nome === 'Insp. CALDEIRA' }).where(eq(t.servicos.nomeMapa, nome));
    await tx.update(t.configuracoes).set({ razaoSocial: 'RRVM Demonstração (dados fictícios)', cnpj: CNPJ_EMPRESA, endereco: 'Rua dos Exemplos, 1 — São José dos Campos/SP', telefone: '(12) 5550-0000', email: 'contato@demo.rrvm', proximoNumeroProposta: numeroProposta + 1, proximoNumeroOs: numeroSeqOs + 1 });
  });
  await db.execute(sql`analyze`);
  return Object.fromEntries(ORDEM.map((x) => [getTableName(x), linhas.get(x)?.length ?? 0]));
}
const pick = <T extends object, K extends keyof T>(o: T, ks: K[]): Pick<T, K> => Object.fromEntries(ks.map((k) => [k, o[k]])) as Pick<T, K>;
