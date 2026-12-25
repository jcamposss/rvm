import type { MapaImportacao } from '@rrvm/shared';
import { ErroApi } from '../http/erros.ts';
import type { Manipuladores } from '../http/registrar.ts';
import * as importador from '../importador/index.ts';
import { auditar } from '../nucleo/comum.ts';

export const importacoes = {
  'importacoes.listar': ({ db }) => importador.listar(db),
  'importacoes.simular': async (c) => {
    if (c.arquivos.some((a) => !a.conteudo.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4])))) throw new ErroApi('tipo_arquivo', 'O arquivo não é uma planilha .xlsx.');
    if (new Set(c.arquivos.map((a) => a.campo)).size !== c.arquivos.length) throw new ErroApi('validacao', 'Envie só um arquivo de cada mapa.');
    // Segue em segundo plano; a falha fica gravada na importação.
    const { importacao } = await importador.simular(c.db, { ano: c.corpo.ano, autorId: c.usuario.id, arquivos: c.arquivos.map((a) => ({ mapa: a.campo as MapaImportacao, nome: a.nome, conteudo: a.conteudo })) });
    await auditar(c.db, c, { acao: 'criar', entidade: 'importacao', entidadeId: importacao.id, resumo: `Simulou a importação dos mapas de ${c.corpo.ano}`, depois: { arquivos: importacao.arquivos } });
    return importacao;
  },
  'importacoes.obter': ({ db, params }) => importador.obter(db, params.id),
  'importacoes.linhas': ({ db, params, query }) => importador.linhas(db, params.id, query),
  'importacoes.unificar': async (c) => {
    const r = await importador.unificar(c.db, c.params.id, c.corpo.grupos);
    await auditar(c.db, c, { acao: 'alterar', entidade: 'importacao', entidadeId: r.id, resumo: `Decidiu ${c.corpo.grupos.length} unificação(ões) de nomes`, depois: { grupos: c.corpo.grupos } });
    return r;
  },
  'importacoes.confirmar': async (c) => {
    const { importacao } = await importador.confirmar(c.db, c.params.id, c.usuario.id);
    await auditar(c.db, c, { acao: 'transicao', entidade: 'importacao', entidadeId: importacao.id, resumo: `Mandou gravar a importação de ${importacao.ano}` });
    return importacao;
  },
  'importacoes.descartar': async (c) => {
    const importacao = await importador.descartar(c.db, c.params.id);
    await auditar(c.db, c, { acao: 'transicao', entidade: 'importacao', entidadeId: importacao.id, resumo: `Descartou a importação de ${importacao.ano}` });
    return importacao;
  },
} satisfies Manipuladores;
