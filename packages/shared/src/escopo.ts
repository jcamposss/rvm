import type { Quantidades } from './status.ts';
import type { ModeloEscopo, ModeloTecnico } from './respostas.ts';

/** Documentos que podem crescer com a quantidade cotada. */
export const TIPOS_DOCUMENTO_PREVISTO = ['relatorio', 'certificado', 'laudo', 'art'] as const;
export const ROTULO_TIPO_PREVISTO = { relatorio: 'Relatórios', certificado: 'Certificados', laudo: 'Laudos', art: 'ART' } as const;
const LIMITE_DOCUMENTOS = 1_000_000;
const LIMITE_MATERIAL = 1_000_000_000;

/** Documentos previstos para a quantidade cotada. Fração arredonda para cima: 1,5 conjunto pede 2 certificados. */
export function previstoPelaQuantidade(modelo: Pick<ModeloEscopo, 'previsto' | 'previstoPorUnidade'>, quantidadeMilesimos: number): Quantidades {
  const r = { ...modelo.previsto };
  for (const k of modelo.previstoPorUnidade ?? []) if (r[k] != null) r[k] = Math.min(LIMITE_DOCUMENTOS, Math.ceil((r[k] * quantidadeMilesimos) / 1000));
  return r;
}
/** Conteúdo técnico pronto para o escopo: materiais "por unidade" já multiplicados, sem a marca do modelo. */
export function tecnicoPelaQuantidade(m: ModeloTecnico, quantidadeMilesimos: number): ModeloTecnico {
  return {
    atividades: m.atividades, ferramentas: m.ferramentas, epis: m.epis, instrumentos: m.instrumentos, profissionais: m.profissionais,
    materiais: m.materiais.map(({ porUnidade, ...x }) => (porUnidade ? { ...x, quantidadeMilesimos: Math.min(LIMITE_MATERIAL, Math.max(1, Math.ceil((x.quantidadeMilesimos * quantidadeMilesimos) / 1000))) } : x)),
  };
}
export type ItemComEscopo = { quantidadeMilesimos: number; escopo?: ModeloTecnico | null; previsto?: Quantidades | null; diasPlanejados?: number | null };
/** O escopo que a aprovação cria para o item. O que o comercial definiu vale mais que o modelo do serviço. */
export function escopoDoItem(modelo: ModeloEscopo, item: ItemComEscopo): Omit<ModeloEscopo, 'previstoPorUnidade'> {
  return { ...tecnicoPelaQuantidade(item.escopo ?? modelo, item.quantidadeMilesimos), previsto: item.previsto ?? previstoPelaQuantidade(modelo, item.quantidadeMilesimos), diasPlanejados: item.diasPlanejados ?? modelo.diasPlanejados };
}

const chave = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
/** EPIs e atividades obrigatórias do serviço que o item deixou de ter. Atividade que virou opcional também conta. Havendo alguma, exige motivo. */
export function retiradasDoEscopo(modelo: Pick<ModeloTecnico, 'epis' | 'atividades'>, escopo: Pick<ModeloTecnico, 'epis' | 'atividades'> | null | undefined): { epis: string[]; atividades: string[] } {
  if (!escopo) return { epis: [], atividades: [] };
  const epis = new Set(escopo.epis.map(chave)), obrigatorias = new Set(escopo.atividades.filter((a) => a.obrigatoria).map((a) => chave(a.texto)));
  return { epis: modelo.epis.filter((e) => !epis.has(chave(e))), atividades: modelo.atividades.filter((a) => a.obrigatoria && !obrigatorias.has(chave(a.texto))).map((a) => a.texto) };
}
export const textoRetiradas = (r: { epis: string[]; atividades: string[] }): string =>
  [r.epis.length && `EPI: ${r.epis.join('; ')}`, r.atividades.length && `atividade obrigatória: ${r.atividades.join('; ')}`].filter(Boolean).join('. ');
