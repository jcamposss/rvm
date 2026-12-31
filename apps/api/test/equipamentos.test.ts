import { type RegistroCampo, registroVazio } from '@rrvm/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashConteudoAssinado } from '../src/db/conteudo-assinado.ts';
import * as t from '../src/db/schema.ts';
import { type Ambiente, criarCliente, envio, executar, momento, servicoPorNome, subir, uuid } from './apoio.ts';

let a: Ambiente;
beforeAll(async () => { a = await subir(); }, 120_000);
afterAll(() => a.fechar());

type Linha = RegistroCampo['equipamentos'][number];
const novoEquipamento = (clienteId: string, nome: string, serie: string | null = null, extra = {}) => a.ok('comercial', 'equipamentos.criar', { params: { id: clienteId }, corpo: { nome, serie, ...extra } as never });
const linha = (x: Partial<Linha>): Linha => ({ id: uuid(), equipamentoId: null, nome: null, serie: null, marca: null, modelo: null, patrimonio: null, acessorios: null, atendido: true, observacao: null, ...x });
const criar = async (clienteId: string, equipamentoIds: string[], extra = {}) => {
  const s = await servicoPorNome(a, 'Insp.');
  return { corpo: { clienteId, tipo: 'SPOT', validade: '2099-12-31', itens: [{ servicoId: s.id, unitarioCentavos: 100, equipamentoIds }], ...extra } } as never;
};
async function aprovar(clienteId: string, equipamentoIds: string[]) {
  const p = await a.ok('comercial', 'propostas.criar', await criar(clienteId, equipamentoIds));
  const e = await a.ok('comercial', 'propostas.enviar', { params: { id: p.id }, corpo: { versao: p.versao } });
  const r = await a.ok('comercial', 'propostas.aprovar', { params: { id: p.id }, corpo: { versao: e.versao } });
  const os = await a.ok('admin', 'os.obter', { params: { id: r.os!.id } });
  return { proposta: r, osId: os.id, escopoId: os.escopos[0]!.id };
}
const historico = (id: string, quem = 'comercial') => a.ok(quem, 'equipamentos.historico', { params: { id } });

describe('equipamento da proposta ao histórico', () => {
  it('só aceita equipamento do cliente; repetido vira um; inativo só se já estava escolhido', async () => {
    const [c, outro] = [await criarCliente(a), await criarCliente(a)];
    const [e, alheio] = [await novoEquipamento(c.id, 'Vaso', 'A1'), await novoEquipamento(outro.id, 'Caldeira', 'A1')];
    const r = await a.chamar('comercial', 'propostas.criar', await criar(c.id, [e.id, alheio.id]));
    expect([r.status, r.corpo.erro!.campos![0]!.caminho]).toEqual([422, 'itens.0.equipamentoIds']);
    const p = await a.ok('comercial', 'propostas.criar', await criar(c.id, [e.id, e.id]));
    expect(p.itens[0]!.equipamentos!.map((x) => x.nome)).toEqual(['Vaso']);
    const { avisos: _a, clienteId: _c, id: _i, ...dados } = e;
    await a.ok('comercial', 'equipamentos.atualizar', { params: { id: e.id }, corpo: { ...dados, ativo: false } });
    expect((await a.chamar('comercial', 'propostas.criar', await criar(c.id, [e.id]))).status).toBe(422);
    const item = p.itens[0]!;
    const corpo = { clienteId: c.id, tipo: 'SPOT', validade: '2099-12-31', versao: p.versao, itens: [{ id: item.id, servicoId: item.servico.id, unitarioCentavos: 100, equipamentoIds: [e.id] }] };
    expect((await a.ok('comercial', 'propostas.atualizar', { params: { id: p.id }, corpo: corpo as never })).itens[0]!.equipamentos).toHaveLength(1);
  });

  it('os da proposta chegam ao escopo, ao técnico e ao histórico; o não atendido volta na próxima visita', async () => {
    const c = await criarCliente(a);
    const [vaso, psv] = [await novoEquipamento(c.id, 'Vaso', 'B1'), await novoEquipamento(c.id, 'PSV', 'B2')];
    const { osId, escopoId } = await aprovar(c.id, [vaso.id, psv.id]);
    expect((await a.ok('planejamento', 'escopos.obter', { params: { id: escopoId } })).equipamentos.map((x) => x.nome)).toEqual(['Vaso', 'PSV']);
    expect((await historico(vaso.id)).abertos.map((x) => x.id)).toEqual([escopoId]);

    // Sem responder, não conclui.
    const at = await a.ok('planejamento', 'atendimentos.criar', { corpo: { osId, escopoIds: [escopoId], responsavelId: a.ids.tecnico!.profissional, dataInicio: '2026-01-05', dataFim: '2026-01-05', encaminhar: true } as never });
    const params = { id: at.id };
    let campo = await a.ok('tecnico', 'campo.obter', { params });
    expect(campo.detalhesEscopos[0]!.equipamentos.map((x) => x.serie)).toEqual(['B1', 'B2']);
    campo = await a.ok('tecnico', 'campo.iniciar', { params, corpo: { ...envio(), versao: at.versao, ...momento(30) } });
    const falta = await a.chamar('tecnico', 'campo.concluir', { params, corpo: { ...envio(), versao: campo.versao, ...momento() } });
    expect(falta.corpo.erro!.campos!.map((x) => x.caminho)).toEqual(expect.arrayContaining([`equipamentos.${vaso.id}.atendido`, `equipamentos.${psv.id}.atendido`]));

    const feita = await executar(a, osId, [{ escopoId, relatorio: 0 }], { registro: { equipamentos: [linha({ equipamentoId: vaso.id, nome: 'Vaso', serie: 'B1', observacao: 'Trocar a junta' }), linha({ equipamentoId: psv.id, nome: 'PSV', serie: 'B2', atendido: false, observacao: 'Em operação' })] } });
    const h = await historico(vaso.id);
    expect(h.visitas).toMatchObject([{ atendimentoId: feita.id, atendido: true, observacao: 'Trocar a junta', vinculo: 'cadastro', estado: 'concluido', descricao: 'Serviço de teste' }]);
    expect(h.abertos).toEqual([]);
    const hp = await historico(psv.id);
    expect([hp.visitas[0]!.atendido, hp.abertos.length]).toEqual([false, 1]);
    const [r] = await a.db.select().from(t.retratos).where(eq(t.retratos.atendimentoId, feita.id));
    expect(JSON.parse(r!.conteudo).registro.equipamentos).toHaveLength(2);
    expect((await a.chamar('planejamento', 'atendimentos.pdf', { params: { id: feita.id } })).status).toBe(200);
    expect((await a.chamar('planejamento', 'os.pdf', { params: { id: osId } })).status).toBe(200);

    const volta = await a.ok('planejamento', 'atendimentos.criar', { corpo: { osId, escopoIds: [escopoId], responsavelId: a.ids.tecnico!.profissional, dataInicio: '2026-02-05', dataFim: '2026-02-05', encaminhar: true } as never });
    expect((await a.ok('tecnico', 'campo.obter', { params: { id: volta.id } })).detalhesEscopos[0]!.equipamentos.map((x) => x.nome)).toEqual(['PSV']);
    // A visita encerrada mostra o que foi registrado, não a previsão.
    expect((await a.ok('planejamento', 'atendimentos.obter', { params: { id: feita.id } })).equipamentos).toHaveLength(2);
  });

  it('o Planejamento troca os equipamentos e o histórico do escopo mostra os nomes', async () => {
    const c = await criarCliente(a);
    const [um, dois] = [await novoEquipamento(c.id, 'Tanque', 'C1'), await novoEquipamento(c.id, 'Tanque', 'C2')];
    const { escopoId } = await aprovar(c.id, [um.id]);
    const e = await a.ok('planejamento', 'escopos.obter', { params: { id: escopoId } });
    const n = await a.ok('planejamento', 'escopos.atualizar', { params: { id: escopoId }, corpo: { versao: e.versao, motivo: 'Cliente trocou', equipamentoIds: [dois.id] } });
    expect(n.equipamentos.map((x) => x.serie)).toEqual(['C2']);
    const h = await a.ok('planejamento', 'escopos.historico', { params: { id: escopoId } });
    expect(h[0]!.alteracoes).toEqual([{ campo: 'equipamentos', rotulo: 'Equipamentos', antes: 'Tanque, série C1', depois: 'Tanque, série C2' }]);
    const outro = await novoEquipamento((await criarCliente(a)).id, 'Alheio');
    expect((await a.chamar('planejamento', 'escopos.atualizar', { params: { id: escopoId }, corpo: { versao: n.versao, motivo: 'Cliente trocou', equipamentoIds: [outro.id] } })).status).toBe(422);
  });

  it('digitado em campo: liga pela série ou quando o escritório cadastra a partir dele; série repetida não adivinha', async () => {
    const c = await criarCliente(a);
    const serie = await novoEquipamento(c.id, 'Compressor', 'Xy-9');
    const { osId, escopoId } = await aprovar(c.id, []);
    const semSerie = linha({ nome: 'Bomba sem placa' });
    const feita = await executar(a, osId, [{ escopoId, relatorio: 0 }], { registro: { equipamentos: [linha({ nome: 'Compressor de ar', serie: ' xy-9 ' }), semSerie] } });
    expect((await historico(serie.id)).visitas).toMatchObject([{ vinculo: 'serie' }]);
    const ids = async () => (await a.ok('comercial', 'atendimentos.obter', { params: { id: feita.id } })).equipamentos.map((x) => x.cadastroId);
    expect(await ids()).toEqual([serie.id, null]);
    const bomba = await novoEquipamento(c.id, 'Bomba', null, { origemRegistroId: semSerie.id });
    expect(await ids()).toEqual([serie.id, bomba.id]);
    expect((await historico(bomba.id)).visitas).toMatchObject([{ vinculo: 'cadastro' }]);
    await novoEquipamento(c.id, 'Outro com a mesma série', 'XY-9');
    expect((await historico(serie.id)).visitas).toEqual([]);
    // Outro cliente com a mesma série não herda a visita.
    const alheio = await novoEquipamento((await criarCliente(a)).id, 'Compressor', 'XY-9');
    expect((await historico(alheio.id)).visitas).toEqual([]);
  });

  it('registro gravado no formato antigo entra no histórico, e a assinatura antiga continua valendo', async () => {
    const c = await criarCliente(a);
    const e = await novoEquipamento(c.id, 'Caldeira', 'D1');
    const { osId, escopoId } = await aprovar(c.id, []);
    const { id } = await executar(a, osId, [{ escopoId, relatorio: 0 }], { registro: { equipamento: { equipamentoId: e.id, nome: 'Caldeira', serie: 'D1', marca: null, modelo: null, patrimonio: null, acessorios: null } } });
    const [l] = await a.db.select().from(t.registrosCampo).where(eq(t.registrosCampo.atendimentoId, id));
    const { equipamentos: _, ...antigo } = l!.registro;
    await a.db.update(t.registrosCampo).set({ registro: antigo as never }).where(eq(t.registrosCampo.atendimentoId, id));
    expect((await historico(e.id)).visitas).toMatchObject([{ atendimentoId: id, atendido: true }]);
    expect((await a.ok('planejamento', 'atendimentos.obter', { params: { id } })).assinaturas.every((s) => s.valida)).toBe(true);
    expect(hashConteudoAssinado(antigo as never, [])).toBe(hashConteudoAssinado({ ...registroVazio(), ...antigo } as never, []));
  });

  it('o técnico não registra equipamento de outro cliente nem repetido, e não abre a ficha', async () => {
    const c = await criarCliente(a);
    const meu = await novoEquipamento(c.id, 'Vaso', 'E1'), alheio = await novoEquipamento((await criarCliente(a)).id, 'Vaso', 'E2');
    const { osId, escopoId } = await aprovar(c.id, [meu.id]);
    const at = await a.ok('planejamento', 'atendimentos.criar', { corpo: { osId, escopoIds: [escopoId], responsavelId: a.ids.tecnico!.profissional, dataInicio: '2026-03-05', dataFim: '2026-03-05', encaminhar: true } as never });
    const params = { id: at.id };
    const i = await a.ok('tecnico', 'campo.iniciar', { params, corpo: { ...envio(), versao: at.versao, ...momento(5) } });
    const salvar = (equipamentos: Linha[]) => a.chamar('tecnico', 'campo.salvarRegistro', { params, corpo: { ...envio(), versao: i.versao, registro: { ...registroVazio(), equipamentos } } });
    expect((await salvar([linha({ equipamentoId: alheio.id, nome: 'Vaso' })])).status).toBe(422);
    expect((await salvar([linha({ equipamentoId: meu.id, nome: 'Vaso' }), linha({ equipamentoId: meu.id, nome: 'Vaso' })])).status).toBe(422);
    expect((await a.chamar('tecnico', 'equipamentos.historico', { params: { id: meu.id } })).status).toBe(403);
    expect((await a.chamar('comercial', 'equipamentos.historico', { params: { id: uuid() } })).status).toBe(404);
  });
});
