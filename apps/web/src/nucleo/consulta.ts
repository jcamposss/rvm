import { type NomeRota, rotas, type SaidaDe } from '@rrvm/shared';
import { keepPreviousData, QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { api, ErroApi, type Pedido } from '../api.ts';
import { useDialogos } from '../ui/dialogos.tsx';

export const clienteConsultas = new QueryClient({
  defaultOptions: { queries: {
    staleTime: 15_000, refetchOnWindowFocus: false, networkMode: 'always',
    retry: (n, e) => !(e instanceof ErroApi) && n < 1,
  } },
});

/** Leitura tipada. `manter`: segura a página anterior enquanto busca a próxima (listas). */
export function useApi<N extends NomeRota>(nome: N, pedido?: Pedido<N>, o: { ativo?: boolean; intervalo?: number | false; manter?: boolean } = {}) {
  const p = pedido as { params?: unknown; query?: unknown } | undefined;
  return useQuery<SaidaDe<N>, Error>({
    queryKey: [nome, p?.params ?? null, p?.query ?? null],
    queryFn: ({ signal }) => (api as (n: N, p: unknown) => Promise<SaidaDe<N>>)(nome, { ...p, signal }),
    enabled: o.ativo ?? true,
    refetchInterval: o.intervalo ?? false,
    ...(o.manter ? { placeholderData: keepPreviousData } : {}),
  });
}

export type Erros = Record<string, string>;
const SEM_REDE = 'Sem conexão com o servidor. Nada foi gravado; tente de novo.';
export const mensagemDe = (e: unknown): string => (e instanceof ErroApi ? e.message : e instanceof TypeError ? SEM_REDE : 'Algo deu errado nesta tela. Recarregue a página.');

/** Mensagens padrão do Zod vêm em inglês; aqui viram instruções. */
export const traduzirProblema = (i: { code?: string; message: string }): string => {
  if (i.message === 'Identificador inválido') return 'Escolha uma opção';
  if (!/^(Invalid|Too|Unrecognized|Expected|Required)/.test(i.message)) return i.message;
  if (i.code === 'too_big') return 'O valor é maior que o permitido';
  if (i.code === 'too_small') return 'Informe um valor maior';
  return 'Preencha este campo';
};
export function validarCorpo(nome: NomeRota, corpo: unknown): Erros | null {
  const rota = rotas[nome] as { corpo?: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string; code?: string }[] } } } };
  const r = rota.corpo?.safeParse(corpo);
  if (!r || r.success) return null;
  const erros: Erros = {};
  for (const i of r.error!.issues) erros[i.path.join('.')] ??= traduzirProblema(i);
  return erros;
}

/** A partir daqui a pessoa começa a duvidar se algo travou: a tela explica. */
export const DEMORA_MS = 5000;
type Versionado = { versao?: number };
/**
 * Escrita com o comportamento comum do contrato: valida com o schema antes de enviar, abre o diálogo de confirmação (409),
 * o de conflito de versão, e devolve os erros por campo. `enviar` devolve null se nada foi gravado.
 */
export function useAcao<N extends NomeRota>(nome: N, o: { sucesso?: string | ((r: SaidaDe<N>) => string); /** Escolheu ficar com a versão do servidor. */ aoDescartar?: () => void } = {}) {
  const fila = useQueryClient();
  const dialogos = useDialogos();
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const enviar = async (pedido?: Pedido<N>): Promise<SaidaDe<N> | null> => {
    const p = { ...pedido } as { params?: Record<string, string>; corpo?: Record<string, unknown>; arquivos?: Record<string, Blob> };
    if (p.corpo) {
      const invalidos = validarCorpo(nome, p.corpo);
      if (invalidos) { setErros(invalidos); return null; }
    }
    setErros({});
    setEnviando(true);
    try {
      for (;;) {
        try {
          const demora = setTimeout(() => dialogos.avisar('Ainda enviando. A conexão está lenta; não feche esta tela.'), DEMORA_MS);
          const r = await (api as (n: N, p: unknown) => Promise<SaidaDe<N>>)(nome, p).finally(() => clearTimeout(demora));
          const texto = typeof o.sucesso === 'function' ? o.sucesso(r) : o.sucesso;
          if (texto) dialogos.avisar(texto);
          await fila.invalidateQueries();
          return r;
        } catch (e) {
          if (!(e instanceof ErroApi)) throw e;
          const { codigo, confirmacoes, atual, campos } = e.erro;
          if (codigo === 'confirmacao_necessaria' && confirmacoes?.length) {
            const r = await dialogos.confirmarPedido(e.message, confirmacoes);
            if (!r) return null;
            const antes = (p.corpo?.confirmacoes as string[] | undefined) ?? [];
            p.corpo = { ...p.corpo, confirmacoes: [...new Set([...antes, ...confirmacoes.map((c) => c.codigo)])], motivoConfirmacao: r.motivo || (p.corpo?.motivoConfirmacao ?? null) };
            continue;
          }
          if (codigo === 'versao_desatualizada' && atual && p.corpo) {
            const escolha = await dialogos.resolverConflito(p.corpo, atual as Record<string, unknown>);
            const versao = (atual as Versionado).versao ?? (atual as { escopo?: Versionado }).escopo?.versao;
            if (escolha === 'minha' && versao != null) { p.corpo = { ...p.corpo, versao }; continue; }
            if (escolha === 'atual') { await fila.invalidateQueries(); o.aoDescartar?.(); }
            return null;
          }
          if (campos?.length) setErros(Object.fromEntries(campos.map((c) => [c.caminho, c.mensagem])));
          throw e;
        }
      }
    } catch (e) {
      dialogos.avisar(mensagemDe(e), 'erro');
      return null;
    } finally { setEnviando(false); }
  };
  return { enviar, enviando, erros, limparErros: useCallback(() => setErros({}), []) };
}
