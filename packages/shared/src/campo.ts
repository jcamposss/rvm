import type { z } from 'zod';
import type { zRegistroCampo } from './entradas.ts';

export type RegistroCampo = z.output<typeof zRegistroCampo>;
export type PendenciaConclusao = { caminho: string; mensagem: string };
export type ContextoConclusao = {
  checklist: { id: string; texto: string; obrigatoria: boolean }[];
  escopos: { id: string; codigo: string }[];
  assinaturaTecnicoValida: boolean;
  /** Assinatura válida do cliente ou dispensa registrada. */
  clienteResolvido: boolean;
};
/** RF-302.c e RF-303: o que falta para concluir. Usada na tela e na API (422 regra_violada com `campos`). */
export function pendenciasParaConcluir(r: RegistroCampo, ctx: ContextoConclusao): PendenciaConclusao[] {
  const p: PendenciaConclusao[] = [];
  const falta = (caminho: string, mensagem: string) => p.push({ caminho, mensagem });
  const feitos = new Set(r.checklist.filter((c) => c.concluido).map((c) => c.id));
  for (const c of ctx.checklist) if (c.obrigatoria && !feitos.has(c.id)) falta(`checklist.${c.id}`, `Checklist: ${c.texto}`);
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
  equipamento: { equipamentoId: null, nome: null, serie: null, marca: null, modelo: null, patrimonio: null, acessorios: null },
  relatoCliente: null, tiposServico: [], tipoServicoOutro: null, descricao: null, observacoes: null,
  checklist: [], testes: [], avarias: [], materiaisUsados: [], executados: [],
});
