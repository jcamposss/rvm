/** Traços próprios, 24×24. Sempre decorativos: o texto ou o aria-label do controle diz o que ele faz. */
const T = {
  inicio: 'M4 11 12 4l8 7v9h-5v-6H9v6H4z',
  proposta: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h5',
  cliente: 'M4 21V8l8-4v17M12 9h8v12M4 21h17M7.5 11v0M7.5 15v0M15 13h2M15 17h2',
  servico: 'M14.5 5.5a4.5 4.5 0 0 0-5.9 5.9L3.5 16.5l4 4 5.1-5.1a4.5 4.5 0 0 0 5.9-5.9l-3 3-3-3z',
  os: 'M8 4H5v17h14V4h-3M9 2.5h6v4H9zM9 11l1.5 1.5L13 10M9 16.5h6',
  quadro: 'M4 4h5v16H4zM10.5 4h5v11h-5zM17 4h3v7h-3z',
  agenda: 'M4 6h16v14H4zM4 10.5h16M8 3v5M16 3v5',
  campo: 'M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21zM12 7v5M9.500 9.5h5',
  equipe: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-4 2.500-6 6.500-6s6.500 2 6.500 6M16 4.500a3.200 3.200 0 0 1 0 6M18 14.500c2.300.8 3.500 2.600 3.500 5.500',
  suporte: 'M4 5h16v12h-9l-4 4v-4H4zM8.500 11l2.300 2.300 4.700-4.600',
  documento: 'M6 3h9l4 4v14H6zM14 3v5h5',
  faturar: 'M3 6h18v12H3zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6 9v0M18 15v0',
  nota: 'M5 3v18l2.500-1.800L10 21l2-1.800L14 21l2.500-1.800L19 21V3zM8.500 8h7M8.500 12h7',
  despesa: 'M4 7h16v13H4zM4 7l3-4h10l3 4M9 11a3 3 0 0 0 6 0',
  custo: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  indicador: 'M4 17a8 8 0 1 1 16 0M12 17l4-6M4 17h2M18 17h2M12 9V7',
  meta: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9zM12 12v0',
  usuario: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4.500 3-7 8-7s8 2.500 8 7',
  importar: 'M12 3v11M7.500 10 12 14.500 16.500 10M4 16v5h16v-5',
  baixar: 'M12 4v11M7.500 11 12 15.500 16.500 11M5 20h14',
  configurar: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  auditoria: 'M12 3l8 3v6c0 4.500-3.200 7.700-8 9-4.800-1.300-8-4.500-8-9V6zM9 12l2 2 4-4',
  busca: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5',
  sino: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
  menu: 'M4 7h16M4 12h16M4 17h16',
  fechar: 'M6 6l12 12M18 6 6 18',
  mais: 'M12 5v14M5 12h14',
  editar: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  lixo: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10.500 11v5M13.500 11v5',
  voltar: 'M15 5l-7 7 7 7', avancar: 'M9 5l7 7-7 7', baixo: 'M6 9l6 6 6-6', cima: 'M6 15l6-6 6 6',
  certo: 'M5 12.500l4.500 4.500L19 7.500',
  alerta: 'M12 4 2.500 20h19zM12 10v5M12 17.500v0',
  relogio: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5.500l3.500 2',
  camera: 'M4 8h4l1.500-3h5L16 8h4v12H4zM12 17a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z',
  iniciar: 'M7 4l13 8-13 8z', pausar: 'M8 5v14M16 5v14',
  assinar: 'M3 17c3-8 6-11 7.500-9.500S8 16 9.500 16.500 13 11 14.500 12s-1 4 1 4.500 3-1 5-1M3 21h18',
  telefone: 'M6 3h4l1.500 5-2.500 2a12 12 0 0 0 5 5l2-2.500 5 1.500v4c0 1.500-1 2-2 2C11 20 4 13 4 5c0-1 .5-2 2-2z',
  carro: 'M3 16v-4l2.500-6h13L21 12v4zM3 12h18M7 19v-3M17 19v-3M7 14v0M17 14v0',
  anexo: 'M18 11l-7 7a4 4 0 0 1-6-6l8-8a2.700 2.700 0 0 1 4 4l-8 8a1.300 1.300 0 0 1-2-2l7-7',
  sair: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
  sol: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.500V5M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300 7 7M17 17l1.700 1.700M18.700 5.300 17 7M7 17l-1.700 1.700',
  copiar: 'M9 9h11v12H9zM15 9V4H4v11h5',
  filtro: 'M4 5h16l-6 8v6l-4 2v-8z',
  nuvem: 'M7 18a4.500 4.500 0 0 1-.5-9 6 6 0 0 1 11.500 1.500A3.800 3.800 0 0 1 17.500 18zM12 15v-5M9.500 12 12 9.500 14.500 12',
  aparelho: 'M7 3h10v18H7zM11 18h2',
  fila: 'M4 6h16M4 12h10M4 18h6M17 14v7M14 18l3 3 3-3',
} as const;
export type NomeIcone = keyof typeof T;
export function Icone({ nome, tam = 20, className }: { nome: NomeIcone; tam?: number; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width={tam} height={tam} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className ?? ''}`}>
      <path d={T[nome]} />
    </svg>
  );
}
