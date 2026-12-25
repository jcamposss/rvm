import type { FastifyReply } from 'fastify';
import type { Manipuladores } from '../http/registrar.ts';
import { acessoCampo } from '../nucleo/atendimentos.ts';
import { auditar, semPermissao, tem } from '../nucleo/comum.ts';
import { lerOs } from '../nucleo/os.ts';
import { pdfAtendimento, pdfOs } from '../nucleo/pdf.ts';

const responder = (resp: FastifyReply, nome: string, conteudo: Buffer) => resp.header('content-type', 'application/pdf').header('content-disposition', `inline; filename="${nome}"`).header('cache-control', 'private, no-store').send(conteudo);

export const pdf = {
  'os.pdf': async (c) => {
    if (c.query.precos && !tem(c, 'precos:ler') && !tem(c, 'escopo_valor:ler')) throw semPermissao('Seu perfil não vê preços.');
    const os = await lerOs(c.db, c, c.params.id);
    const conteudo = await pdfOs(c.db, os, c.query.precos);
    await auditar(c.db, c, { acao: 'exportar', entidade: 'os', entidadeId: os.id, resumo: `Gerou o PDF da ${os.numero}${c.query.precos ? ' com preços' : ''}` });
    return responder(c.resp, `${os.numero}${c.query.precos ? '-precos' : ''}.pdf`, conteudo);
  },
  'atendimentos.pdf': async (c) => {
    await acessoCampo(c.db, c, c.params.id);
    const { nome, conteudo } = await pdfAtendimento(c.db, c.params.id, c.query.revisao);
    await auditar(c.db, c, { acao: 'exportar', entidade: 'atendimento', entidadeId: c.params.id, resumo: 'Gerou o PDF do atendimento' });
    return responder(c.resp, nome, conteudo);
  },
} satisfies Manipuladores;
