import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { type Alcance, alcance, type CorpoDe, esquemaParams, type NomeRota, type ParamsDe, type Permissao, PREFIXO_API, type QueryDe, type Rota, rotas, type SaidaDe, type Sessao } from '@rrvm/shared';
import type { z } from 'zod';
import type { Db } from '../db/cliente.ts';
import { ErroApi } from './erros.ts';

export type ArquivoRecebido = { campo: string; nome: string; tipo: string; conteudo: Buffer };
export type Contexto<N extends NomeRota> = {
  params: ParamsDe<N>; query: QueryDe<N>; corpo: CorpoDe<N>; arquivos: ArquivoRecebido[];
  /** Rotas públicas não têm usuário: não o use nelas. */
  usuario: Sessao;
  /** 'proprios' → filtre pelo profissional do usuário (404 se não for dele); 'parcial' → omita os campos de valor. */
  alcance: Alcance;
  db: Db; req: FastifyRequest; resp: FastifyReply;
};
/** Em csv, pdf e arquivo, responda por `resp` e devolva o próprio `resp`. */
export type Manipulador<N extends NomeRota> = (c: Contexto<N>) => Promise<SaidaDe<N> | FastifyReply>;
export type Manipuladores = { [N in NomeRota]?: Manipulador<N> };
export type Autenticar = (req: FastifyRequest, resp: FastifyReply) => Promise<Sessao | null>;

const ORDEM: Alcance[] = ['tudo', 'parcial', 'proprios'];
function autorizar(rota: Rota, usuario: Sessao): Alcance {
  if (rota.permissao === 'autenticado' || rota.permissao === 'publica') return 'tudo';
  const exigidas = (typeof rota.permissao === 'string' ? [rota.permissao] : rota.permissao) as readonly Permissao[];
  const achados = exigidas.map((p) => alcance(usuario.perfis, p)).filter((a) => a && (a !== 'proprios' || rota.proprios));
  const melhor = ORDEM.find((a) => achados.includes(a));
  if (!melhor) throw new ErroApi('sem_permissao', 'Você não tem permissão para esta ação.');
  return melhor;
}
function validar(esquema: z.ZodType, valor: unknown): unknown {
  const r = esquema.safeParse(valor);
  if (r.success) return r.data;
  const campos = r.error.issues.map((i) => ({ caminho: i.path.join('.'), mensagem: i.message }));
  throw new ErroApi('validacao', 'Confira os campos destacados.', { campos });
}
async function lerMultipart(rota: Rota, req: FastifyRequest): Promise<{ dados: unknown; arquivos: ArquivoRecebido[] }> {
  if (!req.isMultipart()) throw new ErroApi('validacao', 'Envie como multipart/form-data.');
  let dados: unknown;
  const arquivos: ArquivoRecebido[] = [];
  for await (const parte of req.parts({ limits: { files: rota.arquivos!.length, fields: 1, fieldSize: 1_000_000, fileSize: Math.max(...rota.arquivos!.map((a) => a.maxBytes)) } })) {
    if (parte.type === 'field') {
      if (parte.fieldname !== 'dados') throw new ErroApi('validacao', `Parte desconhecida: ${parte.fieldname}`);
      try { dados = JSON.parse(String(parte.value)); } catch { throw new ErroApi('validacao', 'A parte "dados" não é JSON.'); }
      continue;
    }
    const regra = rota.arquivos!.find((a) => a.campo === parte.fieldname);
    if (!regra) throw new ErroApi('validacao', `Arquivo inesperado: ${parte.fieldname}`);
    if (!regra.tipos.includes(parte.mimetype)) throw new ErroApi('tipo_arquivo', 'Tipo de arquivo não aceito.');
    arquivos.push({ campo: parte.fieldname, nome: parte.filename, tipo: parte.mimetype, conteudo: await parte.toBuffer() });
  }
  for (const a of rota.arquivos!) if (a.obrigatorio && !arquivos.some((x) => x.campo === a.campo)) throw new ErroApi('validacao', 'Falta o arquivo.', { campos: [{ caminho: a.campo, mensagem: 'Escolha um arquivo' }] });
  if (arquivos.length === 0) throw new ErroApi('validacao', 'Escolha ao menos um arquivo.');
  return { dados, arquivos };
}

/** Registra TODAS as rotas do contrato, na ordem: sessão → permissão → validação → manipulador. Sem manipulador → 501. */
export function registrarContrato(app: FastifyInstance, db: Db, autenticar: Autenticar, manipuladores: Manipuladores): void {
  for (const [nome, rota] of Object.entries(rotas) as [NomeRota, Rota][]) {
    const params = esquemaParams(rota);
    app.route({
      method: rota.metodo, url: PREFIXO_API + rota.caminho,
      handler: async (req, resp) => {
        let usuario: Sessao | null = null;
        let nivel: Alcance = 'tudo';
        if (rota.permissao !== 'publica') {
          usuario = await autenticar(req, resp);
          if (!usuario) throw new ErroApi('nao_autenticado', 'Entre para continuar.');
          if (usuario.trocarSenha && !nome.startsWith('auth.')) throw new ErroApi('sem_permissao', 'Troque a senha inicial para continuar.');
          nivel = autorizar(rota, usuario);
        }
        const p = validar(params, req.params);
        const query = rota.query ? validar(rota.query, req.query) : undefined;
        const envio = rota.arquivos ? await lerMultipart(rota, req) : { dados: req.body ?? {}, arquivos: [] };
        const corpo = rota.corpo ? validar(rota.corpo, envio.dados) : undefined;
        const executar = manipuladores[nome] as Manipulador<NomeRota> | undefined;
        if (!executar) throw new ErroApi('nao_implementado', `Rota ainda não implementada: ${nome}`);
        return executar({ params: p, query, corpo, arquivos: envio.arquivos, usuario, alcance: nivel, db, req, resp } as unknown as Contexto<NomeRota>);
      },
    });
  }
}
