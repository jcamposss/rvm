import {
  ENTIDADES, type Faixa, formatarBp, formatarCpfCnpj, formatarData, formatarReais, type Material, type Perfil, ROTULO_ENTIDADE, ROTULO_ESTADO_ATENDIMENTO, ROTULO_MATERIAL, ROTULO_STATUS, type EstadoAtendimento,
  type EstadoDocumento, type EstadoProposta, type SituacaoFaturamento, type Status, type StatusSuporte,
} from '@rrvm/shared';
import type { Tom } from '../ui/basicos.tsx';
import { formatarQuantidade, maiuscula } from './util.ts';

export const TOM_STATUS: Record<Status, Tom> = {
  cancelado: 'neutro', aguardando_suprimentos: 'amarelo', reagendar: 'vermelho', finalizado: 'verde', relatorio: 'azul', executado_revisar_escopo: 'amarelo',
  devolvido: 'amarelo', aguardando_cliente: 'amarelo', agendar: 'neutro', agendado: 'azul', em_atendimento: 'azul', executado: 'azul',
};
/** Uma frase por status: o que falta acontecer. */
export const DICA_STATUS: Record<Status, string> = {
  cancelado: 'Não será executado.', aguardando_suprimentos: 'Falta material para começar.', reagendar: 'Foi executado menos que o previsto. Marque nova visita ou revise o previsto.',
  finalizado: 'Documentos entregues ao Suporte.', relatorio: 'Serviço feito. Falta entregar os documentos ao Suporte.', executado_revisar_escopo: 'Foi executado mais que o previsto. Revise o escopo.',
  devolvido: 'O material foi devolvido.', aguardando_cliente: 'Falta uma resposta ou material do cliente.', agendar: 'Falta marcar data e equipe.', agendado: 'Com data e equipe marcadas.',
  em_atendimento: 'A equipe está em campo.', executado: 'Terminou em campo. Falta informar o previsto ou o executado.',
};
export const TOM_ATENDIMENTO: Record<EstadoAtendimento, Tom> = { agendado: 'neutro', encaminhado: 'azul', em_andamento: 'azul', pausado: 'amarelo', concluido: 'verde', nao_realizado: 'vermelho', cancelado: 'neutro' };
export const TOM_PROPOSTA: Record<EstadoProposta, Tom> = { rascunho: 'neutro', enviada: 'azul', aprovada: 'verde', recusada: 'vermelho', cancelada: 'neutro' };
export const TOM_DOCUMENTO: Record<EstadoDocumento, Tom> = { em_elaboracao: 'neutro', aguardando_revisao: 'amarelo', em_revisao: 'azul', pendente: 'vermelho', liberado: 'verde', enviado: 'verde', cancelado: 'neutro' };
export const TOM_SUPORTE: Record<StatusSuporte, Tom> = { finalizado: 'verde', pendencia: 'amarelo' };
export const TOM_FATURAMENTO: Record<SituacaoFaturamento, Tom> = { a_faturar: 'amarelo', parcial: 'azul', faturado: 'verde', encerrado: 'neutro', valor_nao_informado: 'vermelho', sem_valor: 'neutro' };
export const TOM_FAIXA: Record<Faixa, Tom> = { A: 'verde', B: 'azul', C: 'amarelo', D: 'vermelho' };
export const TOM_MATERIAL: Record<Material, Tom> = { nao_aplicavel: 'neutro', aguardando_material: 'amarelo', aguardando_cliente: 'amarelo', entregue: 'verde', devolvido: 'neutro' };
export const RESUMO_PERFIL: Record<Perfil, string> = {
  admin: 'Acesso a tudo, inclusive usuários e importação', comercial: 'Clientes, propostas, preços e escopos', planejamento: 'Agenda, equipe, material e liberação técnica',
  tecnico: 'Só os próprios atendimentos, sem preços', suporte: 'Revisão, liberação e envio de documentos', controladoria: 'Faturamento, notas, despesas e custos',
  qualidade: 'Indicadores, lançamentos e faixas', diretoria: 'Consulta geral, aprovação de proposta e meta de vendas',
};

/** Nomes de campo para gente: usados no conflito de versão e na auditoria. */
const CAMPOS: Record<string, string> = {
  razaoSocial: 'Razão social', nomeFantasia: 'Nome fantasia', cpfCnpj: 'CPF ou CNPJ', observacao: 'Observação', observacoes: 'Observações', enderecos: 'Endereços', contatos: 'Contatos', ativo: 'Ativo', nome: 'Nome',
  serie: 'Série', marca: 'Marca', modelo: 'Modelo', patrimonio: 'Patrimônio', acessorios: 'Acessórios', nr13: 'Dados NR-13', grupo: 'Grupo', natureza: 'Natureza', exigeCampo: 'Exige atendimento em campo', exigeArt: 'Exige ART',
  precoPadraoCentavos: 'Preço padrão', tipo: 'Tipo', validade: 'Validade', contrato: 'Contrato', desconto: 'Desconto', itens: 'Itens', condicoes: 'Condições', descricao: 'Descrição', municipioExecucao: 'Município de execução',
  dataEnvioEscopo: 'Envio do escopo', diasPlanejados: 'Dias planejados', previsto: 'Documentos previstos', atividades: 'Atividades', materiais: 'Materiais', ferramentas: 'Ferramentas', epis: 'EPIs', instrumentos: 'Instrumentos',
  profissionais: 'Profissionais', valorCentavos: 'Valor', material: 'Situação do material', osPapel: 'OS de papel', observacaoPlanejamento: 'Observação do Planejamento', dataInicio: 'Data de início', dataFim: 'Data de término',
  horaInicio: 'Hora de início', horaFim: 'Hora de término', email: 'E-mail', perfis: 'Perfis', funcao: 'Função', registro: 'Registro', placa: 'Placa', numero: 'Número', titulo: 'Título', quantidade: 'Quantidade', sensivel: 'Sensível',
  dataEmissao: 'Data de emissão', valorBrutoCentavos: 'Valor bruto', municipioEmissor: 'Município emissor', chaveAcesso: 'Chave de acesso', retencoes: 'Retenções', alocacoes: 'Valor por escopo', textoAceite: 'Texto de aceite', empresa: 'Dados da empresa',
  proximoNumeroProposta: 'Próximo número de proposta', proximoNumeroOs: 'Próximo número de OS', relatoCliente: 'Relato do cliente', tiposServico: 'Tipos de serviço', tipoServicoOutro: 'Outro tipo de serviço', checklist: 'Checklist', testes: 'Testes',
  avarias: 'Avarias e reprovações', materiaisUsados: 'Materiais usados', executados: 'Quantidade executada', equipamento: 'Equipamento', equipamentos: 'Equipamentos', equipamentoIds: 'Equipamentos', atendido: 'Atendido', horas: 'Horas', deslocamentos: 'Deslocamentos', despesas: 'Despesas', valor: 'Valor', estado: 'Situação',
  dataLiberacao: 'Liberação técnica', envioCliente: 'Envio ao cliente', envioControladoria: 'Envio à Controladoria', motivo: 'Motivo', concluido: 'Feito', liquidoCentavos: 'Valor líquido', totalCentavos: 'Total', status: 'Situação',
  veiculoId: 'Veículo', responsavelId: 'Responsável', auxiliarIds: 'Auxiliares', escopoIds: 'Escopos', clienteId: 'Cliente', contatoId: 'Contato', enderecoId: 'Endereço', cidade: 'Cidade', uf: 'UF', senha: 'Senha', art: 'ART', faixas: 'Faixas',
  vigenciaInicio: 'Início da vigência', versao: 'Versão', id: 'Código interno', executado: 'Executado', liberado: 'Liberado',
};
export const rotuloCampo = (c: string) => CAMPOS[c] ?? maiuscula(c.replace(/(Centavos|Id|Ids)$/, '').replace(/([A-Z])/g, ' $1').replace(/_/g, ' ').toLowerCase());

const VALORES: Record<string, string> = { ...ROTULO_STATUS, ...ROTULO_ESTADO_ATENDIMENTO, ...ROTULO_MATERIAL };
/** Resumo legível de qualquer valor de campo. */
export function resumir(campo: string, v: unknown): string {
  if (v == null || v === '') return '';
  if (typeof v === 'boolean') return v ? 'Sim' : 'Não';
  if (typeof v === 'number') return /Centavos$/.test(campo) ? formatarReais(v) : /Bp$/.test(campo) ? formatarBp(v) : /Milesimos$/.test(campo) ? formatarQuantidade(v) : v.toLocaleString('pt-BR');
  if (typeof v === 'string' && /cnpj/i.test(campo)) return formatarCpfCnpj(v);
  if (typeof v === 'string') return /^\d{4}-\d{2}-\d{2}$/.test(v) ? formatarData(v) : (VALORES[v] ?? v);
  if (Array.isArray(v)) {
    if (!v.length) return 'Nenhum';
    const partes = v.map((x) => (typeof x === 'string' ? x : resumirObjeto(x as Record<string, unknown>)));
    return `${v.length} ${v.length === 1 ? 'item' : 'itens'}: ${partes.slice(0, 4).join('; ')}${v.length > 4 ? '…' : ''}`;
  }
  return resumirObjeto(v as Record<string, unknown>);
}
const resumirObjeto = (o: Record<string, unknown>): string => {
  const principal = o.texto ?? o.nome ?? o.descricao ?? o.razaoSocial ?? o.logradouro ?? o.codigo;
  if (typeof principal === 'string') return principal;
  return Object.entries(o).filter(([k, v]) => v != null && !/^id$|Id$/.test(k)).map(([k, v]) => `${rotuloCampo(k)}: ${resumir(k, v)}`).join(', ');
};
const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;
/** Compara só o que as duas versões têm em comum e dá para explicar em texto. */
export function diferencas(minha: Record<string, unknown>, atual: Record<string, unknown>, iguais: (a: unknown, b: unknown) => boolean) {
  return Object.keys(minha).flatMap((k) => {
    if (['versao', 'motivo', 'confirmacoes', 'motivoConfirmacao', 'clientRequestId'].includes(k) || !(k in atual) || iguais(minha[k], atual[k])) return [];
    const a = resumir(k, minha[k]), b = resumir(k, atual[k]);
    return a === b || ID.test(a) || ID.test(b) ? [] : [{ rotulo: rotuloCampo(k), minha: a, atual: b }];
  });
}
export const OPCOES_ENTIDADE = ENTIDADES.map((e) => [e, ROTULO_ENTIDADE[e]] as [string, string]);
