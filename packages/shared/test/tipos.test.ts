import { expectTypeOf, test } from 'vitest';
import type { CorpoDe, EntradaCorpo, EntradaQuery, Escopo, Pagina, EscopoLista, ParamsDe, QueryDe, SaidaDe } from '../src/index.ts';

test('tipos derivados do contrato', () => {
  expectTypeOf<SaidaDe<'escopos.obter'>>().toEqualTypeOf<Escopo>();
  expectTypeOf<SaidaDe<'escopos.listar'>>().toEqualTypeOf<Pagina<EscopoLista>>();
  expectTypeOf<ParamsDe<'escopos.obter'>>().toEqualTypeOf<{ id: string }>();
  expectTypeOf<ParamsDe<'indicadores.composicaoCsv'>>().toEqualTypeOf<{ codigo: string }>();
  expectTypeOf<ParamsDe<'campo.removerFoto'>>().toEqualTypeOf<{ id: string; anexoId: string }>();
  expectTypeOf<ParamsDe<'saude'>>().toEqualTypeOf<Record<never, never>>();
  expectTypeOf<QueryDe<'saude'>>().toEqualTypeOf<undefined>();
  expectTypeOf<QueryDe<'escopos.listar'>['pagina']>().toEqualTypeOf<number>();
  expectTypeOf<EntradaQuery<'escopos.listar'>['pagina']>().toEqualTypeOf<number | string | undefined>();
  expectTypeOf<CorpoDe<'clientes.criar'>['nomeFantasia']>().toEqualTypeOf<string | null>();
  expectTypeOf<EntradaCorpo<'clientes.criar'>['nomeFantasia']>().toEqualTypeOf<string | null | undefined>();
});
