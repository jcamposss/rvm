import type { Perfil, Permissao } from '@rrvm/shared';
import { pode } from '@rrvm/shared';
import type { NomeIcone } from '../ui/icones.tsx';
import { soCampo } from './sessao.tsx';

export type ItemMenu = { para: string; texto: string; icone: NomeIcone; exige?: Permissao | readonly Permissao[]; tecnico?: true; /** Telas de detalhe que pertencem a este item. */ tambem?: string };
export const MENU: { grupo: string | null; itens: ItemMenu[] }[] = [
  { grupo: null, itens: [{ para: '/', texto: 'Início', icone: 'inicio' }] },
  { grupo: 'Comercial', itens: [
    { para: '/propostas', texto: 'Propostas', icone: 'proposta', exige: 'precos:ler' },
    { para: '/clientes', texto: 'Clientes', icone: 'cliente', exige: 'clientes:ler', tambem: '/equipamentos' },
    { para: '/servicos', texto: 'Serviços', icone: 'servico', exige: 'catalogo:ler' },
  ] },
  { grupo: 'Execução', itens: [
    { para: '/os', texto: 'Ordens de serviço', icone: 'os', exige: 'escopos:ler' },
    { para: '/planejamento', texto: 'Planejamento', icone: 'quadro', exige: 'escopos:ler', tambem: '/escopos' },
    { para: '/agenda', texto: 'Agenda', icone: 'agenda', exige: 'agenda:ler', tambem: '/atendimentos' },
    { para: '/campo', texto: 'Meus atendimentos', icone: 'campo', tecnico: true },
    { para: '/equipe', texto: 'Equipe e veículos', icone: 'equipe', exige: 'agenda:ler' },
  ] },
  { grupo: 'Entrega', itens: [{ para: '/suporte', texto: 'Suporte ao Cliente', icone: 'suporte', exige: 'documentos:ler' }, { para: '/documentos', texto: 'Documentos', icone: 'documento', exige: 'documentos:ler' }] },
  { grupo: 'Controladoria', itens: [
    { para: '/faturamento', texto: 'A faturar', icone: 'faturar', exige: 'escopo_valor:ler' },
    { para: '/notas', texto: 'Notas', icone: 'nota', exige: 'notas:ler' },
    { para: '/despesas', texto: 'Despesas', icone: 'despesa', exige: 'apontamentos:ler' },
    { para: '/custos', texto: 'Custos', icone: 'custo', exige: 'custos:ler' },
  ] },
  { grupo: 'Qualidade', itens: [
    { para: '/indicadores', texto: 'Indicadores', icone: 'indicador', exige: 'indicadores:ler' },
    { para: '/meta-vendas', texto: 'Meta de vendas', icone: 'meta', exige: 'meta_vendas:ler' },
  ] },
  { grupo: 'Administração', itens: [
    { para: '/usuarios', texto: 'Usuários', icone: 'usuario', exige: 'administracao:ler' },
    { para: '/importacoes', texto: 'Importar planilhas', icone: 'importar', exige: 'administracao:ler' },
    { para: '/configuracao', texto: 'Configuração', icone: 'configurar', exige: 'administracao:ler' },
    { para: '/auditoria', texto: 'Auditoria', icone: 'auditoria', exige: 'auditoria:ler' },
  ] },
];
export function menuDe(perfis: readonly Perfil[], temProfissional: boolean) {
  const vale = (i: ItemMenu) => (i.tecnico ? perfis.includes('tecnico') || temProfissional : !i.exige || (typeof i.exige === 'string' ? pode(perfis, i.exige) : i.exige.some((p) => pode(perfis, p))));
  return MENU.map((g) => ({ ...g, itens: g.itens.filter(vale) })).filter((g) => g.itens.length);
}
/** Quatro atalhos da barra do celular, por ordem de uso de cada perfil. */
const ATALHOS: Record<Perfil, string[]> = {
  tecnico: ['/campo'], planejamento: ['/planejamento', '/agenda', '/os'], suporte: ['/suporte', '/documentos', '/os'], controladoria: ['/faturamento', '/notas', '/despesas'], comercial: ['/propostas', '/clientes', '/os'],
  qualidade: ['/indicadores', '/planejamento', '/os'], diretoria: ['/indicadores', '/propostas', '/planejamento'], admin: ['/planejamento', '/agenda', '/propostas'],
};
export function atalhosDe(perfis: readonly Perfil[], temProfissional: boolean): ItemMenu[] {
  const todos = menuDe(perfis, temProfissional).flatMap((g) => g.itens);
  if (soCampo(perfis)) return todos.filter((i) => i.para === '/campo');
  const ordem = [...new Set(['/', ...(Object.keys(ATALHOS) as Perfil[]).filter((p) => perfis.includes(p)).flatMap((p) => ATALHOS[p])])];
  return ordem.flatMap((p) => todos.find((i) => i.para === p) ?? []).slice(0, 4);
}
