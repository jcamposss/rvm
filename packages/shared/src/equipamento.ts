/** O bastante para reconhecer o equipamento no local, sem os dados de NR-13. */
export type EquipamentoRef = { id: string; nome: string; serie: string | null; marca: string | null; modelo: string | null; patrimonio: string | null; acessorios: string | null };
type Identificacao = { nome: string | null; serie?: string | null; patrimonio?: string | null };
/** "Vaso de ar, série 123". Sem série, usa o patrimônio. */
export const nomeEquipamento = (e: Identificacao): string => [e.nome ?? 'Equipamento sem nome', e.serie ? `série ${e.serie}` : e.patrimonio ? `patrimônio ${e.patrimonio}` : null].filter(Boolean).join(', ');
export const detalheEquipamento = (e: Pick<EquipamentoRef, 'marca' | 'modelo' | 'serie' | 'patrimonio'>): string => [e.marca, e.modelo, e.serie && `série ${e.serie}`, e.patrimonio && `patrimônio ${e.patrimonio}`].filter(Boolean).join(', ');
