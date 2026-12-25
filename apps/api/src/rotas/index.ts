import type { NomeRota } from '@rrvm/shared';
import type { Manipulador } from '../http/registrar.ts';
import { acesso } from './acesso.ts';
import { atendimentos } from './atendimentos.ts';
import { cadastros } from './cadastros.ts';
import { campo } from './campo.ts';
import { controladoria } from './controladoria.ts';
import { documentos } from './documentos.ts';
import { escopos } from './escopos.ts';
import { importacoes } from './importacoes.ts';
import { pdf } from './pdf.ts';
import { propostas } from './propostas.ts';
import { qualidade } from './qualidade.ts';
import { suporte } from './suporte.ts';
import { transversal } from './transversal.ts';

/** Todas as rotas do contrato: faltar uma é erro de tipo. */
export const manipuladores: { [N in NomeRota]: Manipulador<N> } = {
  ...transversal, ...acesso, ...cadastros, ...propostas, ...escopos, ...atendimentos, ...campo, ...documentos, ...suporte, ...controladoria, ...qualidade, ...importacoes, ...pdf,
};
