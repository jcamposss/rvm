import { type Perfil, PERFIS } from './enums.ts';

/**
 * Matriz da seção 4 dos requisitos.
 * A = lê e altera · L = lê · R = lê parte (campos de valor ausentes) · PA / PL = só os próprios (altera / lê) · '-' = nada.
 */
type Nivel = 'A' | 'L' | 'R' | 'PA' | 'PL' | '-';
// Ordem das colunas: admin comercial planejamento tecnico suporte controladoria qualidade diretoria
const MATRIZ = {
  clientes:            'A A L PL L L L L',
  catalogo:            'A A A - L L L L',   // preço padrão: ver `precos`
  precos:              'A A - - - L - L',   // propostas, preços e descontos
  proposta_decisao:    'A A - - - - - A',   // aprovar, recusar, cancelar, encerrar contrato
  escopos:             'A A A PL L L L L',  // OS e escopo, dados técnicos
  escopo_valor:        'A A - - - L - L',
  escopo_cancelar:     'A A - - - - - A',
  agenda:              'A L A PL L - L L',  // agenda, equipe, veículo, material
  execucao:            'A L A PA L L L L',
  apontamentos:        'A - A PA - A - L',  // horas, km e despesas
  conclusao_admin:     'A A A - A - - -',   // concluir escopo sem campo
  liberacao_tecnica:   'A - A - L - L L',
  documentos:          'A L A PA A - L L',
  documentos_revisao:  'A L L - A - L L',
  envio_controladoria: 'A - - - A L - L',
  notas:               'A L - - R A - L',
  custos:              'A - - - - A - L',
  indicadores:         'A L L - L L A L',
  lancamentos:         'A - - - - - A L',   // lançamentos manuais e faixas
  meta_vendas:         'A L - - - - L A',
  administracao:       'A - - - - - - -',   // usuários, perfis, importador, configuração, reativar escopo
  auditoria:           'L - - - - - R L',
} as const;

export type Recurso = keyof typeof MATRIZ;
export type Acao = 'ler' | 'alterar';
export type Permissao = `${Recurso}:${Acao}`;
export const RECURSOS = Object.keys(MATRIZ) as Recurso[];

export const nivel = (perfil: Perfil, recurso: Recurso): Nivel => MATRIZ[recurso].split(' ')[PERFIS.indexOf(perfil)] as Nivel;

/** tudo > parcial > proprios. "parcial" = lê sem os campos de valor. */
export type Alcance = 'tudo' | 'parcial' | 'proprios';
const ALCANCE: Record<Acao, Partial<Record<Nivel, Alcance>>> = {
  ler: { A: 'tudo', L: 'tudo', R: 'parcial', PA: 'proprios', PL: 'proprios' },
  alterar: { A: 'tudo', PA: 'proprios' },
};
/** Maior alcance entre os perfis do usuário (vale a soma das permissões); null = sem acesso. */
export function alcance(perfis: readonly Perfil[], permissao: Permissao): Alcance | null {
  const [recurso, acao] = permissao.split(':') as [Recurso, Acao];
  const achados = perfis.map((p) => ALCANCE[acao][nivel(p, recurso)]);
  return (['tudo', 'parcial', 'proprios'] as const).find((a) => achados.includes(a)) ?? null;
}
/** Acesso geral, sem contar "só os próprios". Use em menus, botões e campos. */
export const pode = (perfis: readonly Perfil[], permissao: Permissao): boolean => {
  const a = alcance(perfis, permissao);
  return a === 'tudo' || a === 'parcial';
};

/** Documento marcado "sensível" (decisão 5): só estes perfis, e cada acesso é auditado. */
export const PERFIS_DOCUMENTO_SENSIVEL: readonly Perfil[] = ['admin', 'planejamento', 'suporte'];

/** Nenhuma resposta das rotas `campo.*` pode conter chaves que casem com isto (teste recursivo na API). */
export const CHAVES_PROIBIDAS_CAMPO = /preco|desconto|subtotal|unitario|liquido|saldo|faturad|notas|custo|tarifa|margem|valorEscopo|^valorCentavos$/i;
