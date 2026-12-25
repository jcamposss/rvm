import { formatarCpfCnpj } from '@rrvm/shared';
import { api } from '../api.ts';
import type { OpcaoBusca } from './campos.tsx';

export const buscarClientes = async (q: string): Promise<OpcaoBusca[]> => (await api('clientes.listar', { query: { q, ativo: true, porPagina: 12 } })).itens.map((c) => ({ id: c.id, nome: c.nomeFantasia ?? c.razaoSocial, sub: [formatarCpfCnpj(c.cpfCnpj), c.cidade && `${c.cidade}/${c.uf}`].filter(Boolean).join(', ') }));
export const buscarOs = async (q: string): Promise<OpcaoBusca[]> => (await api('os.listar', { query: { q, aberta: true, porPagina: 12 } })).itens.map((o) => ({ id: o.id, nome: `${o.numero}, ${o.cliente.nome}`, sub: `Base ${o.codigoBase}` }));
