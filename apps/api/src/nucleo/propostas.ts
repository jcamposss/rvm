import { type Aviso, calcularProposta, type Data, type Desconto, escopoDoItem, hojeSP, numeroOs, type Proposta, type PropostaCalculada, type PropostaLista, retiradasDoEscopo, textoRetiradas } from '@rrvm/shared';
import { and, asc, desc, eq, inArray, or, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../db/cliente.ts';
import * as t from '../db/schema.ts';
import { naoEncontrado } from '../http/erros.ts';
import type { Contexto } from '../http/registrar.ts';
import { type Corte, instanteEntre, iso, isoOuNull, ordem, paginar, regra, totalLinhas } from './comum.ts';
import { buscaCliente } from '../rotas/cadastros.ts';
import { conferirEquipamentos, lerEquipamentos, naOrdem } from './equipamentos.ts';

const P = t.propostas;
const desconto = (x: { descontoTipo: Desconto['tipo'] | null; descontoValor: number | null }): Desconto | null => (x.descontoTipo ? { tipo: x.descontoTipo, valor: x.descontoValor! } : null);
export const estaVencida = (p: { estado: string; validade: Data | null }): boolean => p.estado === 'enviada' && p.validade != null && p.validade < hojeSP();

export function listarPropostas(tx: Db, f: Contexto<'propostas.csv'>['query'], corte: Corte) {
  const vencida = sql`(${P.estado} = 'enviada' and ${P.validade} < ${hojeSP()}::date)`;
  const filtro: SQL | undefined = and(f.estado?.length ? inArray(P.estado, f.estado) : undefined, f.tipo ? eq(P.tipo, f.tipo) : undefined, f.clienteId ? eq(P.clienteId, f.clienteId) : undefined, instanteEntre(P.criadoEm, f.de, f.ate),
    f.vencida === undefined ? undefined : f.vencida ? vencida : sql`${vencida} is not true`, f.q ? or(buscaCliente(f.q), /^\d{1,9}$/.test(f.q) ? eq(P.numero, Number(f.q)) : undefined) : undefined);
  const col = { numero: P.numero, criadoEm: P.criadoEm, validade: P.validade, cliente: t.clientes.razaoBusca }[f.ordenar]!;
  return paginar(corte, (l, d) => tx.select({ p: P, cliente: { id: t.clientes.id, nome: t.clientes.razaoSocial }, qtdItens: sql<number>`(select count(*)::int from proposta_itens i where i.proposta_id = ${P.id})`, total: totalLinhas }).from(P)
    .innerJoin(t.clientes, eq(t.clientes.id, P.clienteId)).where(filtro).orderBy(ordem(col, f.direcao), P.id).limit(l).offset(d),
  (ls): PropostaLista[] => ls.map(({ p, cliente, qtdItens }) => ({ ...cabecalho(p, cliente), qtdItens, totalCentavos: p.totalCentavos })));
}
const cabecalho = (p: typeof P.$inferSelect, cliente: { id: string; nome: string }) => ({
  id: p.id, numero: p.numero, revisao: p.revisao, cliente, tipo: p.tipo, estado: p.estado, vencida: estaVencida(p), validade: p.validade, criadoEm: iso(p.criadoEm), enviadaEm: p.enviadaEm, decididaEm: isoOuNull(p.decididaEm),
});
export async function lerProposta(tx: Db, id: string): Promise<Proposta> {
  const [l] = await tx.select({ p: P, cliente: { id: t.clientes.id, nome: t.clientes.razaoSocial }, autor: t.usuarios.nome, os: { id: t.ordensServico.id, numero: t.ordensServico.numero } }).from(P)
    .innerJoin(t.clientes, eq(t.clientes.id, P.clienteId)).innerJoin(t.usuarios, eq(t.usuarios.id, P.autorId)).leftJoin(t.ordensServico, eq(t.ordensServico.propostaId, P.id)).where(eq(P.id, id));
  if (!l) throw naoEncontrado();
  const { p } = l;
  const itens = await tx.select({ i: t.propostaItens, servico: { id: t.servicos.id, nome: t.servicos.nome }, modelo: t.servicos.modelo }).from(t.propostaItens).innerJoin(t.servicos, eq(t.servicos.id, t.propostaItens.servicoId)).where(eq(t.propostaItens.propostaId, id)).orderBy(asc(t.propostaItens.ordem));
  const equipamentos = await lerEquipamentos(tx, itens.flatMap(({ i }) => i.equipamentoIds));
  const revisoes = await tx.select({ revisao: t.propostaRevisoes.revisao, criadaEm: t.propostaRevisoes.criadaEm, estado: t.propostaRevisoes.estado, totalCentavos: t.propostaRevisoes.totalCentavos }).from(t.propostaRevisoes).where(eq(t.propostaRevisoes.propostaId, id)).orderBy(desc(t.propostaRevisoes.revisao));
  const vencida = estaVencida(p);
  const avisos: Aviso[] = vencida ? [{ codigo: 'proposta_vencida', mensagem: 'A validade desta proposta já passou.' }] : [];
  return {
    ...cabecalho(p, l.cliente), contatoId: p.contatoId, enderecoId: p.enderecoId, contrato: p.contratoMesInicial ? { mesInicial: p.contratoMesInicial, meses: p.contratoMeses! } : null, desconto: desconto(p),
    itens: itens.map(({ i, servico, modelo }) => ({
      id: i.id, servico, descricao: i.descricao, quantidadeMilesimos: i.quantidadeMilesimos, unitarioCentavos: i.unitarioCentavos, desconto: desconto(i), natureza: i.natureza, municipioExecucao: i.municipioExecucao, previsto: i.previsto, diasPlanejados: i.diasPlanejados, escopo: i.escopo, motivoEscopo: i.motivoEscopo, escopoPronto: escopoDoItem(modelo, i), equipamentos: naOrdem(equipamentos, i.equipamentoIds),
      subtotalCentavos: i.subtotalCentavos, descontoItemCentavos: i.descontoItemCentavos, descontoRateadoCentavos: i.descontoRateadoCentavos, liquidoCentavos: i.liquidoCentavos,
    })),
    subtotalCentavos: p.subtotalCentavos, descontoCentavos: p.descontoCentavos, totalMensalCentavos: p.totalMensalCentavos, totalCentavos: p.totalCentavos, observacao: p.observacao, condicoes: p.condicoes, motivo: p.motivo,
    os: l.os ? { id: l.os.id, numero: numeroOs(l.os.numero) } : null, revisoes: revisoes.map((r) => ({ ...r, criadaEm: iso(r.criadaEm) })), autor: l.autor, avisos, versao: p.versao,
  };
}
type Corpo = Contexto<'propostas.criar'>['corpo'];
const TETO = 100_000_000_000_00;
function calcular(c: Corpo): PropostaCalculada {
  let r: PropostaCalculada;
  try { r = calcularProposta(c.itens, c.desconto, c.contrato?.meses ?? 1); } catch (e) { throw regra(`${(e as Error).message}.`, 'desconto'); }
  if (r.subtotalCentavos * (c.contrato?.meses ?? 1) > TETO) throw regra('O valor da proposta passa do limite aceito. Confira quantidades e preços.', 'itens');
  return r;
}
/** Confere referências, calcula e grava os itens. Devolve as colunas da proposta. */
export async function prepararProposta(tx: Db, c: Corpo, atual?: { id: string; clienteId: string }) {
  const [cliente] = await tx.select().from(t.clientes).where(eq(t.clientes.id, c.clienteId));
  if (!cliente) throw regra('Cliente não encontrado.', 'clienteId');
  if (!cliente.ativo && atual?.clienteId !== c.clienteId) throw regra('Este cliente está inativo.', 'clienteId');
  await conferirContatoEndereco(tx, c.clienteId, c);
  const ids = [...new Set(c.itens.map((i) => i.servicoId))];
  const servicos = ids.length ? await tx.select({ id: t.servicos.id, ativo: t.servicos.ativo, modelo: t.servicos.modelo }).from(t.servicos).where(inArray(t.servicos.id, ids)) : [];
  const anteriores = atual ? await tx.select({ id: t.propostaItens.id, servicoId: t.propostaItens.servicoId, equipamentoIds: t.propostaItens.equipamentoIds }).from(t.propostaItens).where(eq(t.propostaItens.propostaId, atual.id)) : [];
  const meus = new Set(anteriores.map((a) => a.id));
  const vistos = new Set<string>();
  for (const [i, item] of c.itens.entries()) {
    const s = servicos.find((x) => x.id === item.servicoId);
    if (!s) throw regra('Serviço não encontrado.', `itens.${i}.servicoId`);
    if (!s.ativo && !anteriores.some((a) => a.servicoId === s.id)) throw regra('Este serviço está inativo.', `itens.${i}.servicoId`);
    if (item.id && (!meus.has(item.id) || vistos.has(item.id))) throw regra('Este item não é da proposta.', `itens.${i}.id`);
    if (item.id) vistos.add(item.id);
    item.equipamentoIds = await conferirEquipamentos(tx, c.clienteId, item.equipamentoIds, anteriores.flatMap((a) => a.equipamentoIds), `itens.${i}.equipamentoIds`);
    const r = retiradasDoEscopo(s.modelo, item.escopo);
    if (!r.epis.length && !r.atividades.length) item.motivoEscopo = null;
    else if ((item.motivoEscopo?.length ?? 0) < 5) throw regra(`Explique por que tirou do escopo: ${textoRetiradas(r)}.`, `itens.${i}.motivoEscopo`);
  }
  const k = calcular(c);
  return {
    colunas: {
      clienteId: c.clienteId, contatoId: c.contatoId, enderecoId: c.enderecoId, tipo: c.tipo, validade: c.validade, contratoMesInicial: c.contrato?.mesInicial ?? null, contratoMeses: c.contrato?.meses ?? null, descontoTipo: c.desconto?.tipo ?? null, descontoValor: c.desconto?.valor ?? null,
      subtotalCentavos: k.subtotalCentavos, descontoCentavos: k.descontoCentavos, totalMensalCentavos: k.totalMensalCentavos, totalCentavos: k.totalCentavos, observacao: c.observacao, condicoes: c.condicoes,
    },
    gravarItens: async (propostaId: string) => {
      await tx.delete(t.propostaItens).where(eq(t.propostaItens.propostaId, propostaId));
      if (c.itens.length) await tx.insert(t.propostaItens).values(c.itens.map(({ id, desconto: d, ...item }, ordemItem) => ({ ...(id && { id }), propostaId, ordem: ordemItem, ...item, descontoTipo: d?.tipo ?? null, descontoValor: d?.valor ?? null, ...k.itens[ordemItem]! })));
    },
  };
}
export async function conferirContatoEndereco(tx: Db, clienteId: string, c: { contatoId?: string | null; enderecoId?: string | null }): Promise<void> {
  if (c.contatoId && !(await tx.select({ id: t.clienteContatos.id }).from(t.clienteContatos).where(and(eq(t.clienteContatos.id, c.contatoId), eq(t.clienteContatos.clienteId, clienteId)))).length) throw regra('Este contato não é do cliente.', 'contatoId');
  if (c.enderecoId && !(await tx.select({ id: t.clienteEnderecos.id }).from(t.clienteEnderecos).where(and(eq(t.clienteEnderecos.id, c.enderecoId), eq(t.clienteEnderecos.clienteId, clienteId)))).length) throw regra('Este endereço não é do cliente.', 'enderecoId');
}
