import type { z } from 'zod';
import type { zRegistroCampo } from './entradas.ts';
import { type EquipamentoRef, nomeEquipamento } from './equipamento.ts';

export type RegistroCampo = z.output<typeof zRegistroCampo>;
export type EquipamentoCampo = RegistroCampo['equipamentos'][number];
export type PendenciaConclusao = { caminho: string; mensagem: string };
export type ContextoConclusao = {
  checklist: { id: string; texto: string; obrigatoria: boolean }[];
  escopos: { id: string; codigo: string }[];
  /** Do escopo, menos os já atendidos em outra visita. */ equipamentosPrevistos: EquipamentoRef[];
  assinaturaTecnicoValida: boolean;
  /** Assinatura válida do cliente ou dispensa registrada. */
  clienteResolvido: boolean;
};
const VAZIO = { equipamentoId: null, nome: null, serie: null, marca: null, modelo: null, patrimonio: null, acessorios: null };
/** Equipamentos da visita. Registro no formato antigo vira uma lista de um. */
export function equipamentosDoRegistro(r: Pick<RegistroCampo, 'equipamento'> & Partial<Pick<RegistroCampo, 'equipamentos'>>): EquipamentoCampo[] {
  if (r.equipamentos?.length) return r.equipamentos;
  const q = r.equipamento;
  if (!q || !Object.values(q).some(Boolean)) return [];
  // O id só precisa ser estável: o formato antigo tinha no máximo um equipamento por visita.
  return [{ ...VAZIO, ...q, id: q.equipamentoId ?? '00000000-0000-4000-8000-000000000000', atendido: true, observacao: null }];
}
/** Lista que a tela mostra e os PDFs imprimem: os previstos primeiro, com ou sem resposta, e depois os incluídos no local. */
export function equipamentosDaVisita(r: Parameters<typeof equipamentosDoRegistro>[0], previstos: EquipamentoRef[]): (EquipamentoCampo & { previsto: boolean })[] {
  const lista = equipamentosDoRegistro(r);
  const ids = new Set(previstos.map((p) => p.id));
  return [
    ...previstos.map((p) => { const { id, ...dados } = p; return { ...(lista.find((x) => x.equipamentoId === id) ?? { id, equipamentoId: id, ...dados, atendido: null, observacao: null }), previsto: true }; }),
    ...lista.filter((x) => !x.equipamentoId || !ids.has(x.equipamentoId)).map((x) => ({ ...x, previsto: false })),
  ];
}
/** RF-302.c e RF-303: o que falta para concluir. Usada na tela e na API (422 regra_violada com `campos`). */
export function pendenciasParaConcluir(r: RegistroCampo, ctx: ContextoConclusao): PendenciaConclusao[] {
  const p: PendenciaConclusao[] = [];
  const falta = (caminho: string, mensagem: string) => p.push({ caminho, mensagem });
  const feitos = new Set(r.checklist.filter((c) => c.concluido).map((c) => c.id));
  for (const c of ctx.checklist) if (c.obrigatoria && !feitos.has(c.id)) falta(`checklist.${c.id}`, `Checklist: ${c.texto}`);
  for (const q of equipamentosDaVisita(r, ctx.equipamentosPrevistos)) {
    if (!q.nome) falta(`equipamentos.${q.id}.nome`, 'Informe o nome do equipamento incluído');
    else if (q.atendido == null) falta(`equipamentos.${q.id}.atendido`, `${nomeEquipamento(q)}: diga se foi atendido`);
    else if (!q.atendido && !q.observacao) falta(`equipamentos.${q.id}.observacao`, `${nomeEquipamento(q)}: diga por que não foi atendido`);
  }
  if (!r.descricao) falta('descricao', 'Descreva o serviço executado');
  if (r.tiposServico.includes('outros') && !r.tipoServicoOutro) falta('tipoServicoOutro', 'Descreva o outro tipo de serviço');
  r.testes.forEach((t, i) => { if (t.teste.endsWith('.outros') && !t.outro) falta(`testes.${i}.outro`, 'Descreva o teste "Outros"'); });
  r.avarias.forEach((a, i) => { if (!a.descricao) falta(`avarias.${i}.descricao`, 'Descreva a avaria ou reprovação'); });
  for (const e of ctx.escopos) {
    const x = r.executados.find((q) => q.escopoId === e.id);
    for (const t of ['relatorio', 'certificado', 'laudo'] as const)
      if (x?.[t] == null) falta(`executados.${e.id}.${t}`, `${e.codigo}: informe a quantidade de ${{ relatorio: 'relatórios', certificado: 'certificados', laudo: 'laudos' }[t]} (0 é aceito)`);
  }
  if (!ctx.assinaturaTecnicoValida) falta('assinaturas.tecnico', 'Falta a assinatura do técnico');
  if (!ctx.clienteResolvido) falta('assinaturas.cliente', 'Falta a assinatura do cliente ou o motivo da dispensa');
  return p;
}
export const registroVazio = (): RegistroCampo => ({
  equipamento: { ...VAZIO }, equipamentos: [],
  relatoCliente: null, tiposServico: [], tipoServicoOutro: null, descricao: null, observacoes: null,
  checklist: [], testes: [], avarias: [], materiaisUsados: [], executados: [],
});
