import { type ModeloEscopo, type ModeloTecnico, ROTULO_TIPO_PREVISTO, TIPOS_DOCUMENTO_PREVISTO } from '@rrvm/shared';
import { formatarQuantidade, novoId } from '../nucleo/util.ts';
import { GrupoMarcar, Linhas, ListaTextos, Marcar, Numero, Texto } from './campos.tsx';
import { CamposQuantidades } from './dominio.tsx';

export type FormModelo = Omit<ModeloEscopo, 'atividades' | 'materiais' | 'profissionais'> & {
  atividades: (ModeloEscopo['atividades'][number] & { k: string })[];
  materiais: { k: string; descricao: string; quantidadeMilesimos: number | null; unidade: string; porUnidade?: boolean }[];
  profissionais: { k: string; funcao: string; quantidade: number | null }[];
};
export type FormTecnico = Omit<FormModelo, 'diasPlanejados' | 'previsto' | 'previstoPorUnidade'>;
export const abrirTecnico = (m?: ModeloTecnico): FormTecnico => ({
  atividades: (m?.atividades ?? []).map((a) => ({ ...a, k: novoId() })), materiais: (m?.materiais ?? []).map((a) => ({ ...a, k: novoId() })), profissionais: (m?.profissionais ?? []).map((a) => ({ ...a, k: novoId() })),
  ferramentas: m?.ferramentas ?? [], epis: m?.epis ?? [], instrumentos: m?.instrumentos ?? [],
});
export const abrirModelo = (m?: ModeloEscopo): FormModelo => ({
  ...abrirTecnico(m), diasPlanejados: m?.diasPlanejados ?? null, previsto: m?.previsto ?? { relatorio: null, certificado: null, laudo: null, art: null }, previstoPorUnidade: m?.previstoPorUnidade ?? [],
});
/** Linhas totalmente vazias são ignoradas. */
export const fecharTecnico = (f: FormTecnico) => ({
  atividades: f.atividades.filter((a) => a.texto.trim()).map(({ k: _, ...a }) => a),
  materiais: f.materiais.filter((a) => a.descricao.trim()).map(({ k: _, porUnidade, ...a }) => ({ ...a, quantidadeMilesimos: a.quantidadeMilesimos ?? 0, ...(porUnidade && { porUnidade }) })),
  profissionais: f.profissionais.filter((a) => a.funcao.trim()).map(({ k: _, ...a }) => ({ ...a, quantidade: a.quantidade ?? 0 })),
  ferramentas: f.ferramentas, epis: f.epis, instrumentos: f.instrumentos,
});
export const fecharModelo = (f: FormModelo) => ({ ...fecharTecnico(f), diasPlanejados: f.diasPlanejados, previsto: f.previsto, ...(f.previstoPorUnidade?.length && { previstoPorUnidade: f.previstoPorUnidade }) });
/** O mesmo editor no catálogo e no escopo: o que se faz, com o quê e o que se entrega. porUnidade: só no catálogo, onde a quantidade ainda não é conhecida. */
export function EditorModelo({ f, muda, prefixo, porUnidade }: { f: FormModelo; muda: (p: Partial<FormModelo>) => void; prefixo: string; porUnidade?: boolean }) {
  return (
    <div className="grid gap-7">
      <div className="grid gap-4 lg:grid-cols-[1fr_10rem]"><CamposQuantidades rotulo="Documentos previstos" nome={`${prefixo}previsto`} valor={f.previsto} aoMudar={(previsto) => muda({ previsto })} /><Numero rotulo="Dias planejados" nome={`${prefixo}diasPlanejados`} valor={f.diasPlanejados} aoMudar={(diasPlanejados) => muda({ diasPlanejados })} /></div>
      {porUnidade && <GrupoMarcar rotulo="Multiplicar pela quantidade cotada" nome={`${prefixo}previstoPorUnidade`} opcoes={TIPOS_DOCUMENTO_PREVISTO.map((k) => [k, ROTULO_TIPO_PREVISTO[k]] as const)} valor={f.previstoPorUnidade ?? []} aoMudar={(previstoPorUnidade) => muda({ previstoPorUnidade })} />}
      <EditorTecnico f={f} muda={muda} prefixo={prefixo} porUnidade={porUnidade} />
    </div>
  );
}
export function EditorTecnico({ f, muda, prefixo, porUnidade }: { f: FormTecnico; muda: (p: Partial<FormTecnico>) => void; prefixo: string; porUnidade?: boolean }) {
  return (
    <div className="grid gap-7">
      <Linhas titulo="Atividades" mover itens={f.atividades} chave={(a) => a.k} aoMudar={(atividades) => muda({ atividades })} novo={() => ({ k: novoId(), texto: '', obrigatoria: true })} textoNovo="Incluir atividade" vazio="As atividades viram o checklist do técnico.">{(a, m, i) => (
        <div className="grid items-center gap-x-4 lg:grid-cols-[1fr_auto]"><Texto rotulo={`Atividade ${i + 1}`} semRotulo nome={`${prefixo}atividades.${i}.texto`} max={300} valor={a.texto} aoMudar={(texto) => m({ texto })} exemplo="Ex.: conferir válvula de segurança" /><Marcar rotulo="Obrigatória" valor={a.obrigatoria} aoMudar={(obrigatoria) => m({ obrigatoria })} /></div>)}</Linhas>
      <Linhas titulo="Materiais" itens={f.materiais} chave={(a) => a.k} aoMudar={(materiais) => muda({ materiais })} novo={() => ({ k: novoId(), descricao: '', quantidadeMilesimos: 1000, unidade: 'un' })} textoNovo="Incluir material">{(a, m, i) => (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_7rem]"><Texto className="max-sm:col-span-2" rotulo="Material" nome={`${prefixo}materiais.${i}.descricao`} max={200} valor={a.descricao} aoMudar={(descricao) => m({ descricao })} /><Numero rotulo="Quantidade" escala={1000} nome={`${prefixo}materiais.${i}.quantidadeMilesimos`} valor={a.quantidadeMilesimos} aoMudar={(quantidadeMilesimos) => m({ quantidadeMilesimos })} /><Texto rotulo="Unidade" nome={`${prefixo}materiais.${i}.unidade`} max={20} valor={a.unidade} aoMudar={(unidade) => m({ unidade })} />{porUnidade && <div className="col-span-full"><Marcar rotulo="Multiplicar pela quantidade cotada" valor={!!a.porUnidade} aoMudar={(x) => m({ porUnidade: x })} /></div>}</div>)}</Linhas>
      <Linhas titulo="Profissionais" itens={f.profissionais} chave={(a) => a.k} aoMudar={(profissionais) => muda({ profissionais })} novo={() => ({ k: novoId(), funcao: '', quantidade: 1 })} textoNovo="Incluir profissional">{(a, m, i) => (
        <div className="grid grid-cols-[1fr_7rem] gap-2"><Texto rotulo="Função" nome={`${prefixo}profissionais.${i}.funcao`} max={100} valor={a.funcao} aoMudar={(funcao) => m({ funcao })} /><Numero rotulo="Quantos" nome={`${prefixo}profissionais.${i}.quantidade`} valor={a.quantidade} aoMudar={(quantidade) => m({ quantidade })} /></div>)}</Linhas>
      <div className="grid gap-5 lg:grid-cols-3">
        <ListaTextos rotulo="Ferramentas" nome={`${prefixo}ferramentas`} itens={f.ferramentas} aoMudar={(ferramentas) => muda({ ferramentas })} /><ListaTextos rotulo="EPIs" nome={`${prefixo}epis`} itens={f.epis} aoMudar={(epis) => muda({ epis })} /><ListaTextos rotulo="Instrumentos" nome={`${prefixo}instrumentos`} itens={f.instrumentos} aoMudar={(instrumentos) => muda({ instrumentos })} />
      </div>
    </div>
  );
}
/** O escopo como o Planejamento e o técnico vão ler. */
export function QuadroTecnico({ m }: { m: ModeloTecnico }) {
  const bloco = (t: string, l: string[]) => <div><h3 className="mb-1">{t}</h3>{l.length ? <ul className="list-disc pl-5">{l.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="text-tinta2">Nada informado</p>}</div>;
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {bloco('Atividades', m.atividades.map((a) => a.texto + (a.obrigatoria ? '' : ' (opcional)')))}{bloco('Materiais', m.materiais.map((x) => `${formatarQuantidade(x.quantidadeMilesimos)} ${x.unidade} de ${x.descricao}`))}
      {bloco('Ferramentas', m.ferramentas)}{bloco('EPIs', m.epis)}{bloco('Instrumentos', m.instrumentos)}{bloco('Equipe necessária', m.profissionais.map((p) => `${p.quantidade} ${p.funcao}`))}
    </div>
  );
}
