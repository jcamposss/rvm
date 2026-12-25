/**
 * Mede as listas com 10.000 escopos em PostgreSQL. APAGA o banco indicado.
 * TEST_DATABASE_URL=postgres://.../banco_vazio npx tsx test/carga.ts
 */
import { mesDe, hojeSP } from '@rrvm/shared';
import { sql } from 'drizzle-orm';
import { subir } from './apoio.ts';

if (!process.env.TEST_DATABASE_URL) throw new Error('Defina TEST_DATABASE_URL com um banco descartável');
const a = await subir();
const autor = a.ids.admin!.usuario;
const rodar = (q: string) => a.db.execute(sql.raw(q));
const N = 10_000;
await rodar(`insert into clientes (razao_social) select 'Cliente Fictício ' || lpad(g::text, 4, '0') from generate_series(1, 1500) g`);
await rodar(`insert into profissionais (nome) select 'Técnico Carga ' || g from generate_series(1, 60) g`);
await rodar(`insert into ordens_servico (numero, codigo_base, cliente_id, tipo) select g, (20000 + g)::text, (select id from clientes order by razao_busca offset (g % 1500) limit 1), case when g % 5 = 0 then 'CONTRATO' else 'SPOT' end from generate_series(1, ${N / 4}) g`);
await rodar(`insert into escopos (os_id, codigo, ano, indice, servico_id, grupo, exige_campo, data_envio_escopo, previsto_relatorio, previsto_certificado, valor_centavos)
  select o.id, o.codigo_base || chr(65 + i), 2026, i, s.id, s.grupo, true, current_date - ((o.numero * 7 + i) % 360), 1 + (o.numero % 3), i % 2, 100000 + o.numero * 13 from ordens_servico o cross join generate_series(0, 3) i
  join lateral (select * from servicos order by nome_busca offset ((o.numero + i) % 12) limit 1) s on true`);
// 85% com atendimento; destes, a maior parte concluída.
await rodar(`create temp table x as select e.id as escopo_id, e.os_id, gen_random_uuid() as at_id, e.data_envio_escopo + 5 as d, row_number() over (order by e.id) as n, e.previsto_relatorio as r, e.previsto_certificado as c, e.valor_centavos as v from escopos e`);
await rodar(`insert into atendimentos (id, os_id, estado, data_inicio, data_fim, inicio_real, termino_real) select at_id, os_id, case when d <= current_date - 1 then 'concluido' else 'encaminhado' end, d, d + 1, case when d <= current_date - 1 then d + time '11:00' end, case when d <= current_date - 1 then d + time '20:00' end from x where n % 100 < 85`);
await rodar(`insert into atendimento_escopos (atendimento_id, escopo_id, executado_relatorio, executado_certificado, executado_laudo) select x.at_id, x.escopo_id, case when a.estado = 'concluido' then x.r end, case when a.estado = 'concluido' then x.c end, case when a.estado = 'concluido' then 0 end from x join atendimentos a on a.id = x.at_id`);
await rodar(`insert into atendimento_equipe (atendimento_id, profissional_id, papel) select x.at_id, p.id, 'responsavel' from x join atendimentos a on a.id = x.at_id join (select id, row_number() over () as k from profissionais) p on p.k = 1 + x.n % 60`);
await rodar(`insert into apontamentos (atendimento_id, profissional_id) select atendimento_id, profissional_id from atendimento_equipe`);
await rodar(`insert into apontamento_horas (apontamento_id, inicio, fim, tarifa_centavos) select p.id, a.data_inicio + time '11:00', a.data_inicio + time '20:00', 6000 from apontamentos p join atendimentos a on a.id = p.atendimento_id`);
await rodar(`update escopos e set data_liberacao = d + 3 from x join atendimentos a on a.id = x.at_id and a.estado = 'concluido' where e.id = x.escopo_id and d + 3 <= current_date and n % 10 < 9`);
for (const [tipo, col] of [['relatorio', 'r'], ['certificado', 'c']]) await rodar(`insert into documentos (escopo_id, tipo, titulo, quantidade, estado, liberacao_tecnica_em, inicio_revisao, termino_revisao, liberado_em, enviado_cliente_em)
  select escopo_id, '${tipo}', 'Documento de carga', ${col}, case when n % 5 = 0 then 'em_revisao' else 'enviado' end, d + 3, d + 5, case when n % 5 > 0 then d + 8 end, case when n % 5 > 0 then d + 8 end, case when n % 5 > 0 then d + 9 end from x join escopos e on e.id = x.escopo_id where e.data_liberacao is not null and ${col} > 0`);
await rodar(`update escopos e set envio_controladoria = d + 10 from x where e.id = x.escopo_id and e.data_liberacao is not null and d + 10 <= current_date and n % 5 > 0`);
await rodar(`insert into notas (emitente_cnpj, tipo, numero, data_emissao, cliente_id, valor_bruto_centavos) select '11222333000181', 'servico', (50000 + n)::text, d + 11, o.cliente_id, v from x join escopos e on e.id = x.escopo_id join ordens_servico o on o.id = e.os_id where e.envio_controladoria is not null and d + 11 <= current_date and n % 3 > 0`);
await rodar(`insert into nota_escopos (nota_id, escopo_id, valor_centavos) select nt.id, x.escopo_id, x.v from x join notas nt on nt.numero = (50000 + x.n)::text`);
await rodar(`insert into propostas (numero, cliente_id, tipo, estado, enviada_em, decidida_em, autor_id, subtotal_centavos, total_mensal_centavos, total_centavos) select 100000 + g, (select id from clientes order by razao_busca offset (g % 1500) limit 1), 'SPOT', 'aprovada', current_date - g % 360, now() - make_interval(days => g % 360), '${autor}', 100000, 100000, 100000 from generate_series(1, 2500) g`);
await rodar(`insert into auditoria (acao, entidade, entidade_id, resumo) select 'alterar', 'escopo', escopo_id::text, 'Carga' from x, generate_series(1, 5)`);
await rodar('analyze');

const mes = mesDe(hojeSP());
const escopo = (await a.ok('admin', 'escopos.listar', { query: { porPagina: 1 } })).itens[0]!;
const os = (await a.ok('admin', 'os.listar', { query: { porPagina: 1 } })).itens[0]!;
const casos: [string, () => Promise<unknown>][] = [
  ['escopos.listar (padrão, 25)', () => a.ok('admin', 'escopos.listar')], ['escopos.listar (100, por status)', () => a.ok('admin', 'escopos.listar', { query: { status: ['relatorio', 'reagendar', 'em_atendimento'], porPagina: 100 } })],
  ['escopos.listar (busca por cliente)', () => a.ok('admin', 'escopos.listar', { query: { q: 'ficticio 0123' } })], ['escopos.listar (última página)', () => a.ok('admin', 'escopos.listar', { query: { pagina: 390 } })], ['escopos.contagem', () => a.ok('admin', 'escopos.contagem')],
  ['escopos.obter', () => a.ok('admin', 'escopos.obter', { params: { id: escopo.id } })], ['os.listar', () => a.ok('admin', 'os.listar')], ['os.obter', () => a.ok('admin', 'os.obter', { params: { id: os.id } })], ['os.linhaTempo', () => a.ok('admin', 'os.linhaTempo', { params: { id: os.id } })],
  ['atendimentos.listar', () => a.ok('admin', 'atendimentos.listar')], ['agenda (31 dias)', () => a.ok('admin', 'agenda', { query: { de: `${mes}-01`, ate: `${mes}-28` } })], ['suporte.fila', () => a.ok('admin', 'suporte.fila')], ['documentos.listar', () => a.ok('admin', 'documentos.listar')],
  ['faturamento.listar', () => a.ok('admin', 'faturamento.listar')], ['notas.listar', () => a.ok('admin', 'notas.listar')], ['custos.listar', () => a.ok('admin', 'custos.listar')], ['custos.listar (por desvio)', () => a.ok('admin', 'custos.listar', { query: { ordenar: 'desvio' } })],
  ['propostas.listar', () => a.ok('admin', 'propostas.listar')], ['clientes.listar', () => a.ok('admin', 'clientes.listar')], ['auditoria.listar', () => a.ok('admin', 'auditoria.listar')], ['busca', () => a.ok('admin', 'busca', { query: { q: '2012' } })], ['painel (admin)', () => a.ok('admin', 'painel')],
  ['indicadores.painel', () => a.ok('admin', 'indicadores.painel')], ['indicadores.historico (12 meses)', () => a.ok('admin', 'indicadores.historico', { params: { codigo: 'prazo_documentos' } })], ['escopos.csv (tudo)', () => a.chamar('admin', 'escopos.csv')],
];
const p = (v: number[], q: number) => Math.round([...v].sort((x, y) => x - y)[Math.min(v.length - 1, Math.floor(v.length * q))]!);
const total = (await a.ok('admin', 'escopos.listar', { query: { exigeCampo: 'todos' } })).total;
console.log(`${total} escopos. Milissegundos: mediana e p95 de 20 pedidos em série; p95 com 20 simultâneos; p95 com 20 simultâneos e outra pessoa gravando.`);
/** Uma gravação qualquer: o cache deixa de valer. */
const gravar = () => rodar(`insert into auditoria (acao, entidade, resumo) values ('alterar', 'escopo', 'Carga')`);
for (const [nome, f] of casos) {
  await f();
  const serie: number[] = [];
  for (let i = 0; i < 20; i++) { await gravar(); const t0 = performance.now(); await f(); serie.push(performance.now() - t0); }
  const vinte = async () => { await gravar(); return Promise.all(Array.from({ length: 20 }, async () => { const t0 = performance.now(); await f(); return performance.now() - t0; })); };
  const juntos = nome.includes('csv') ? [] : await vinte();
  // O pior caso: uma gravação a cada 50 ms, o tempo todo.
  let fim = false;
  const gravando = juntos.length ? (async () => { while (!fim) { await gravar(); await new Promise((r) => setTimeout(r, 50)); } })() : null;
  const disputado = juntos.length ? await vinte() : [];
  fim = true;
  await gravando;
  console.log(nome.padEnd(38), String(p(serie, 0.5)).padStart(6), String(p(serie, 0.95)).padStart(6), juntos.length ? String(p(juntos, 0.95)).padStart(8) : '', disputado.length ? String(p(disputado, 0.95)).padStart(8) : '');
}
await a.fechar();
