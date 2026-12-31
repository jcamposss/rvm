import {
  type Apontamento, CATEGORIAS_DESPESA, type CategoriaDespesa, cnpjValido, type DespesaCampo, detalheEquipamento, type Equipamento, type EquipamentoCampo, equipamentosDaVisita, equipamentosDoRegistro, nomeEquipamento, registroVazio, formatarData, formatarDataHora, formatarReais, type FormaPagamento, GRUPOS_TESTE, hojeSP, limparDocumento, MAX_FOTOS_ATENDIMENTO, type Ref,
  ROTULO_AVARIA, ROTULO_CATEGORIA_DESPESA, ROTULO_DISPENSA_ASSINATURA, ROTULO_FORMA_PAGAMENTO, ROTULO_MATERIAL, ROTULO_OCORRENCIA, ROTULO_SITUACAO_DESPESA, ROTULO_TIPO_DOCUMENTO,
  ROTULO_TIPO_SERVICO_OS, somaDocumentos, type Teste, type TipoAvaria, type TipoDocumento, type TipoOcorrencia, type DispensaAssinatura,
} from '@rrvm/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { useAcao } from '../nucleo/consulta.ts';
import { useSessao } from '../nucleo/sessao.tsx';
import { doCampoDataHora, formatarHora, formatarKm, formatarQuantidade, formatarTelefoneLink, juntar, novoId, opcoes, paraCampoDataHora, plural } from '../nucleo/util.ts';
import { Botao, BotaoIcone, Dados, Recado, Selo } from '../ui/basicos.tsx';
import { CampoArquivo, Dinheiro, Formulario, GrupoMarcar, Marcar, Numero, Selecao, Texto } from '../ui/campos.tsx';
import { Dialogo, useDialogos } from '../ui/dialogos.tsx';
import { CamposQuantidades, SeloDocumento, textoQuantidades } from '../ui/dominio.tsx';
import { Icone } from '../ui/icones.tsx';
import { reduzirFoto } from './imagem.ts';
import { type PropsSecao, previstosDe } from './telas.tsx';

const Folha = ({ children }: { children: React.ReactNode }) => <div className="grid gap-4 rounded-[6px] border border-linha bg-folha p-4">{children}</div>;
const Itens = ({ titulo, itens }: { titulo: string; itens: string[] }) => (itens.length ? <div><h3 className="mb-1">{titulo}</h3><ul className="list-disc pl-5">{itens.map((i) => <li key={i}>{i}</li>)}</ul></div> : null);

export function SecaoLocal({ d }: PropsSecao) {
  const { avisar } = useDialogos();
  const e = d.endereco;
  const texto = e ? `${e.logradouro}${e.numero ? `, ${e.numero}` : ''}${e.complemento ? `, ${e.complemento}` : ''}${e.bairro ? `, ${e.bairro}` : ''}, ${e.cidade}/${e.uf}${e.cep ? `, CEP ${e.cep}` : ''}` : null;
  return (
    <>
      <Folha>
        <div className="flex items-start justify-between gap-3"><div><p className="text-[0.8125rem] text-tinta2">Endereço</p><p className="font-medium">{texto ?? 'Não informado. Confirme com o Planejamento.'}</p></div>{texto && <Botao icone="copiar" aria-label="Copiar endereço" onClick={() => void navigator.clipboard.writeText(texto).then(() => avisar('Endereço copiado'), () => avisar('Não foi possível copiar', 'erro'))} />}</div>
        {d.contato && <div className="flex items-start justify-between gap-3"><div><p className="text-[0.8125rem] text-tinta2">Contato</p><p className="font-medium">{d.contato.nome}{d.contato.cargo && `, ${d.contato.cargo}`}</p></div>{d.contato.telefone && <a href={formatarTelefoneLink(d.contato.telefone)} className="inline-flex min-h-11 items-center gap-2 rounded-[4px] bg-marca px-3.5 font-semibold text-white"><Icone nome="telefone" tam={18} />Ligar</a>}</div>}
        <Dados colunas={2} itens={[['Responsável', d.responsavel.nome], ['Auxiliares', d.auxiliares.map((a) => a.nome).join(', ') || 'Nenhum'], ['Veículo', d.veiculo?.nome]]} />
        {d.observacao && <Recado titulo="Recado do Planejamento">{d.observacao}</Recado>}
      </Folha>
      {d.detalhesEscopos.map((x) => (
        <Folha key={x.id}>
          <div><h3>{x.codigo}: {x.servico}</h3>{x.descricao && <p className="mt-1 whitespace-pre-line">{x.descricao}</p>}<p className="mt-1 text-tinta2">{somaDocumentos(x.previsto) == null ? 'Quantidade de documentos não informada' : `Previsto: ${textoQuantidades(x.previsto)}`}</p></div>
          {x.material !== 'nao_aplicavel' && <p>Material: <Selo tom={x.material.startsWith('aguardando') ? 'amarelo' : 'neutro'}>{ROTULO_MATERIAL[x.material]}</Selo></p>}
          <Itens titulo="Equipamentos a atender" itens={(x.equipamentos ?? []).map((q) => [q.nome, detalheEquipamento(q)].filter(Boolean).join(': '))} />
          <div className="grid gap-4 sm:grid-cols-2"><Itens titulo="Materiais" itens={x.materiais.map((m) => `${formatarQuantidade(m.quantidadeMilesimos)} ${m.unidade} de ${m.descricao}`)} /><Itens titulo="Ferramentas" itens={x.ferramentas} /><Itens titulo="EPIs" itens={x.epis} /><Itens titulo="Instrumentos" itens={x.instrumentos} /></div>
        </Folha>
      ))}
    </>
  );
}

export function SecaoChecklist({ c, d, edita }: PropsSecao) {
  const [nota, setNota] = useState<string | null>(null);
  const estado = (id: string) => d.registro.checklist.find((x) => x.id === id) ?? { id, concluido: false, observacao: null };
  const muda = (id: string, p: Partial<{ concluido: boolean; observacao: string | null }>) => c.mudar((r) => ({ checklist: [...r.checklist.filter((x) => x.id !== id), { ...(r.checklist.find((x) => x.id === id) ?? { id, concluido: false, observacao: null }), ...p }] }));
  if (!d.checklist.length) return <p className="text-tinta2">Este serviço não tem checklist.</p>;
  return (
    <>{d.detalhesEscopos.map((e) => { const itens = d.checklist.filter((i) => i.escopoId === e.id); return itens.length ? (
      <div key={e.id}><h3 className="mb-2">{e.codigo}: {e.servico}</h3>
        <ul className="overflow-hidden rounded-[6px] border border-linha bg-folha">{itens.map((i) => { const x = estado(i.id); return (
          <li key={i.id} className="border-b border-linha last:border-0">
            <div className="flex items-center"><label className="flex min-h-14 flex-1 items-center gap-3.5 px-4 py-2.5"><input type="checkbox" className="size-6 shrink-0 accent-verde-cheio" checked={x.concluido} disabled={!edita} onChange={(ev) => muda(i.id, { concluido: ev.target.checked })} /><span className={x.concluido ? 'text-tinta2' : 'font-medium'}>{i.texto}{!i.obrigatoria && <span className="font-normal text-tinta2"> (opcional)</span>}{x.observacao && nota !== i.id && <span className="block font-normal text-tinta2">{x.observacao}</span>}</span></label>
              {edita && <BotaoIcone icone="editar" rotulo={`Observação de ${i.texto}`} className="mr-1 size-12" onClick={() => setNota(nota === i.id ? null : i.id)} />}</div>
            {nota === i.id && <div className="px-4 pb-3"><Texto rotulo="Observação" semRotulo exemplo="Observação deste item" foco max={500} valor={x.observacao} aoMudar={(v) => muda(i.id, { observacao: v || null })} /></div>}
          </li>); })}</ul></div>) : null; })}</>
  );
}

export function SecaoEquipamento({ c, d, edita }: PropsSecao) {
  const previstos = previstosDe(d);
  const lista = equipamentosDaVisita(d.registro, previstos);
  /** Grava sempre no formato novo; o que estava no antigo passa para a lista na primeira mudança. */
  const gravar = (f: (l: EquipamentoCampo[]) => EquipamentoCampo[]) => c.mudar((r) => ({ equipamentos: f(equipamentosDoRegistro(r)), equipamento: registroVazio().equipamento }));
  const muda = ({ previsto: _, ...q }: (typeof lista)[number], p: Partial<EquipamentoCampo>) => gravar((l) => (l.some((x) => x.id === q.id) ? l.map((x) => (x.id === q.id ? { ...x, ...p } : x)) : [...l, { ...q, ...p }]));
  const usados = new Set(lista.map((x) => x.equipamentoId));
  const livres = d.equipamentosCliente.filter((e) => !usados.has(e.id));
  const incluir = (e?: Equipamento) => gravar((l) => [...l, { id: novoId(), equipamentoId: e?.id ?? null, nome: e?.nome ?? null, serie: e?.serie ?? null, marca: e?.marca ?? null, modelo: e?.modelo ?? null, patrimonio: e?.patrimonio ?? null, acessorios: e?.acessorios ?? null, atendido: true, observacao: null }]);
  return (
    <fieldset disabled={!edita} className="grid min-w-0 gap-4">
      {lista.length === 0 && <p className="text-tinta2">Nenhum equipamento veio no escopo. Inclua os que você atender.</p>}
      {lista.map((q, n) => (
        <Folha key={q.id}>
          <div className="flex items-start justify-between gap-2"><div><h3>{q.nome ?? `Equipamento ${n + 1}`}</h3>{q.equipamentoId && <p className="text-tinta2">{[detalheEquipamento(q), q.acessorios].filter(Boolean).join('. ')}</p>}{!q.previsto && <p className="text-tinta2">Incluído no local</p>}</div>
            {edita && !q.previsto && <BotaoIcone icone="lixo" rotulo={`Tirar ${q.nome ?? 'equipamento'}`} onClick={() => gravar((l) => l.filter((x) => x.id !== q.id))} />}</div>
          {!q.equipamentoId && <>
            <Texto rotulo="Equipamento" obrigatorio valor={q.nome} max={200} aoMudar={(v) => muda(q, { nome: v || null })} />
            <div className="grid grid-cols-2 gap-3">{([['serie', 'Série'], ['patrimonio', 'Patrimônio'], ['marca', 'Marca'], ['modelo', 'Modelo']] as const).map(([k, t]) => <Texto key={k} rotulo={t} valor={q[k]} max={100} aoMudar={(v) => muda(q, { [k]: v || null })} />)}</div>
            <Texto rotulo="Acessórios" valor={q.acessorios} max={500} aoMudar={(v) => muda(q, { acessorios: v || null })} />
          </>}
          <div role="group" aria-label={`${nomeEquipamento(q)}: foi atendido?`} className="grid grid-cols-2 gap-2">{([[true, 'Atendido'], [false, 'Não atendido']] as const).map(([v, t]) => (
            <button key={t} type="button" aria-pressed={q.atendido === v} onClick={() => muda(q, { atendido: v })} className={juntar('min-h-12 rounded-[4px] border font-semibold', q.atendido === v ? 'border-marca bg-marca text-white' : 'border-controle')}>{t}</button>))}</div>
          <Texto rotulo={q.atendido === false ? 'Por que não foi atendido?' : 'Observação deste equipamento'} obrigatorio={q.atendido === false} linhas={2} max={1000} valor={q.observacao} aoMudar={(v) => muda(q, { observacao: v || null })} />
        </Folha>))}
      {edita && <Folha>
        <h3>Incluir equipamento</h3>
        {livres.length > 0 && <Selecao rotulo="Do cadastro do cliente" vazio="Escolha na lista" valor="" opcoes={livres.map((e) => [e.id, nomeEquipamento(e)] as const)} aoMudar={(id) => { const e = livres.find((x) => x.id === id); if (e) incluir(e); }} />}
        <Botao icone="mais" onClick={() => incluir()}>{livres.length ? 'Não está na lista, vou digitar' : 'Digitar equipamento'}</Botao>
      </Folha>}
      <Folha><Texto rotulo="Relato do cliente" ajuda="O que o cliente disse que precisa ou que está acontecendo." linhas={4} max={4000} valor={d.registro.relatoCliente} aoMudar={(v) => c.mudar({ relatoCliente: v || null })} /></Folha>
    </fieldset>
  );
}

export function SecaoServico({ c, d, edita }: PropsSecao) {
  const r = d.registro;
  const [m, setM] = useState<{ descricao: string; q: number | null; unidade: string }>({ descricao: '', q: 1000, unidade: 'un' });
  return (
    <fieldset disabled={!edita} className="grid gap-4">
      <Folha>
        <GrupoMarcar rotulo="Tipo de serviço" opcoes={opcoes(ROTULO_TIPO_SERVICO_OS)} valor={r.tiposServico} aoMudar={(tiposServico) => c.mudar({ tiposServico })} />
        {r.tiposServico.includes('outros') && <Texto rotulo="Qual outro serviço?" max={200} valor={r.tipoServicoOutro} aoMudar={(v) => c.mudar({ tipoServicoOutro: v || null })} />}
        <Texto rotulo="O que foi feito" obrigatorio linhas={6} max={8000} valor={r.descricao} aoMudar={(v) => c.mudar({ descricao: v || null })} />
        <Texto rotulo="Observações" linhas={3} max={4000} valor={r.observacoes} aoMudar={(v) => c.mudar({ observacoes: v || null })} />
      </Folha>
      <Folha>
        <div><h3>Quantidade executada</h3><p className="text-tinta2">Quantos documentos este atendimento vai gerar. Se nenhum, escreva 0.</p></div>
        {d.detalhesEscopos.map((e) => { const x = r.executados.find((y) => y.escopoId === e.id); return (
          <div key={e.id} className="grid gap-1.5"><CamposQuantidades rotulo={`${e.codigo}: ${e.servico}`} valor={x ?? {}} aoMudar={(q) => c.mudar((a) => ({ executados: [...a.executados.filter((y) => y.escopoId !== e.id), { escopoId: e.id, relatorio: q.relatorio, certificado: q.certificado, laudo: q.laudo, art: q.art }] }))} />
            <p className="text-[0.875rem] text-tinta2">{somaDocumentos(e.previsto) == null ? 'O previsto não foi informado.' : `Previsto: ${textoQuantidades(e.previsto)}.`} {(['relatorio', 'certificado', 'laudo'] as const).some((k) => x?.[k] == null) && edita && <button type="button" className="min-h-11 font-semibold text-elo underline" onClick={() => c.mudar((a) => ({ executados: [...a.executados.filter((y) => y.escopoId !== e.id), { escopoId: e.id, relatorio: x?.relatorio ?? 0, certificado: x?.certificado ?? 0, laudo: x?.laudo ?? 0, art: x?.art ?? null }] }))}>Pôr 0 nos vazios</button>}</p></div>); })}
      </Folha>
      <Folha>
        <h3>Materiais usados</h3>
        {r.materiaisUsados.length > 0 && <ul>{r.materiaisUsados.map((x) => <li key={x.id} className="flex items-center justify-between gap-3 border-b border-linha"><span>{formatarQuantidade(x.quantidadeMilesimos)} {x.unidade} de {x.descricao}</span>{edita && <BotaoIcone icone="lixo" rotulo={`Tirar ${x.descricao}`} onClick={() => c.mudar((a) => ({ materiaisUsados: a.materiaisUsados.filter((y) => y.id !== x.id) }))} />}</li>)}</ul>}
        {edita && <div className="grid grid-cols-2 items-end gap-2.5 sm:grid-cols-[1fr_6rem_6rem_auto]"><Texto className="max-sm:col-span-2" rotulo="Material" max={200} valor={m.descricao} aoMudar={(descricao) => setM({ ...m, descricao })} /><Numero rotulo="Quantidade" escala={1000} valor={m.q} aoMudar={(q) => setM({ ...m, q })} /><Texto rotulo="Unidade" max={20} valor={m.unidade} aoMudar={(unidade) => setM({ ...m, unidade })} />
          <Botao className="max-sm:col-span-2" icone="mais" disabled={!m.descricao.trim() || !m.q || !m.unidade.trim()} onClick={() => { c.mudar((a) => ({ materiaisUsados: [...a.materiaisUsados, { id: novoId(), descricao: m.descricao.trim(), quantidadeMilesimos: m.q!, unidade: m.unidade.trim() }] })); setM({ descricao: '', q: 1000, unidade: 'un' }); }}>Incluir</Botao></div>}
      </Folha>
    </fieldset>
  );
}

export function SecaoTestes({ c, d, edita }: PropsSecao) {
  const t = d.registro.testes;
  const por = (k: Teste) => t.find((x) => x.teste === k);
  const muda = (k: Teste, quantidade: number, outro?: string | null) => c.mudar((r) => { const a = r.testes.find((x) => x.teste === k); const resto = r.testes.filter((x) => x.teste !== k); return { testes: quantidade < 1 ? resto : [...resto, { teste: k, quantidade: Math.min(quantidade, 100_000), outro: outro === undefined ? (a?.outro ?? null) : outro }] }; });
  return (
    <>{Object.entries(GRUPOS_TESTE).map(([g, { rotulo, testes }]) => { const usados = t.filter((x) => x.teste.startsWith(`${g}.`)).length; return (
      <details key={g} open={usados > 0} className="rounded-[6px] border border-linha bg-folha">
        <summary className="flex min-h-13 items-center justify-between px-4 font-semibold">{rotulo}<span className="font-normal text-tinta2">{usados ? plural(usados, 'tipo', 'tipos') : 'Nenhum'}</span></summary>
        <ul className="border-t border-linha">{(Object.entries(testes) as [Teste, string][]).map(([k, nome]) => { const x = por(k); return (
          <li key={k} className="border-b border-linha px-4 py-1.5 last:border-0">
            <div className="flex items-center justify-between gap-3"><span className={x ? 'font-semibold' : ''}>{nome}</span>
              <div className="flex items-center gap-1"><button type="button" disabled={!edita || !x} aria-label={`Menos ${nome}`} className="grid size-11 place-content-center rounded-[4px] border border-controle text-xl font-bold disabled:opacity-40" onClick={() => muda(k, (x?.quantidade ?? 0) - 1)}>−</button>
                <input aria-label={`Quantidade de ${nome}`} inputMode="numeric" disabled={!edita} value={x?.quantidade ?? ''} placeholder="0" className="controle w-16 text-center" onChange={(ev) => muda(k, Number(ev.target.value.replace(/\D/g, '')) || 0)} />
                <button type="button" disabled={!edita} aria-label={`Mais ${nome}`} className="grid size-11 place-content-center rounded-[4px] border border-controle text-xl font-bold disabled:opacity-40" onClick={() => muda(k, (x?.quantidade ?? 0) + 1)}>+</button></div></div>
            {x && k.endsWith('.outros') && <div className="pb-2"><Texto rotulo="Qual teste?" max={200} desligado={!edita} valor={x.outro} aoMudar={(v) => muda(k, x.quantidade, v || null)} /></div>}
          </li>); })}</ul>
      </details>); })}</>
  );
}

function TirarFoto({ texto, aoEscolher, desligado, varias }: { texto: string; aoEscolher: (f: File[]) => void; desligado?: boolean; varias?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return <><input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" multiple={varias} className="hidden" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) aoEscolher(f); }} /><Botao icone="camera" className="min-h-13" disabled={desligado} onClick={() => ref.current?.click()}>{texto}</Botao></>;
}
/** Reduz e põe na fila. Devolve os ids das fotos. */
function useFotos({ c, d }: Pick<PropsSecao, 'c' | 'd'>) {
  const { avisar } = useDialogos();
  const [preparando, setPreparando] = useState(false);
  const enviar = async (arquivos: File[], extra: { finalidade: 'foto' | 'checklist' | 'avaria' | 'comprovante'; checklistId?: string }): Promise<string[]> => {
    const ids: string[] = [];
    setPreparando(true);
    try {
      const livres = extra.finalidade === 'comprovante' ? arquivos.length : MAX_FOTOS_ATENDIMENTO - d.fotos.filter((f) => f.finalidade !== 'comprovante').length;
      if (arquivos.length > livres) avisar(`O limite é de ${MAX_FOTOS_ATENDIMENTO} fotos por atendimento.`, 'erro');
      for (const a of arquivos.slice(0, Math.max(0, livres))) {
        const id = novoId();
        await c.agir('foto', { id, finalidade: extra.finalidade, legenda: null, tiradaEm: new Date(a.lastModified || Date.now()).toISOString(), checklistId: extra.checklistId ?? null }, await reduzirFoto(a));
        ids.push(id);
      }
    } catch (e) { avisar(e instanceof Error && !(e instanceof DOMException) ? e.message : 'O aparelho está sem espaço para guardar a foto.', 'erro'); } finally { setPreparando(false); }
    return ids;
  };
  return { enviar, preparando };
}
const FOTO_LOCAL = /^blob:/;
export function SecaoFotos({ c, d }: PropsSecao) {
  const { enviar, preparando } = useFotos({ c, d });
  const { perguntar } = useDialogos();
  const sessao = useSessao();
  const pode = d.estado === 'em_andamento' || d.estado === 'pausado';
  const fotos = d.fotos.filter((f) => f.finalidade !== 'comprovante');
  return (
    <>
      <p className="text-tinta2">As fotos são reduzidas no aparelho e ficam sem a localização. Evite rostos e documentos pessoais.</p>
      {pode && <TirarFoto varias texto={preparando ? 'Preparando…' : 'Tirar ou escolher fotos'} desligado={preparando} aoEscolher={(f) => void enviar(f, { finalidade: 'foto' })} />}
      {fotos.length === 0 ? <p className="text-tinta2">Nenhuma foto ainda.</p> : (
        <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">{fotos.map((f) => (
          <li key={f.id} className="overflow-hidden rounded-[6px] border border-linha bg-folha"><a href={f.url} target="_blank" rel="noopener"><img src={f.url} alt={f.legenda ?? `Foto de ${formatarDataHora(f.tiradaEm ?? f.criadoEm)}`} loading="lazy" className="aspect-4/3 w-full bg-realce object-cover" /></a>
            <div className="flex items-center justify-between gap-1 pl-2.5 text-[0.8125rem]"><span className={FOTO_LOCAL.test(f.url) && c.envios.some((e) => e.corpo.id === f.id) ? 'font-semibold text-amarelo' : 'text-tinta2'}>{c.envios.some((e) => e.corpo.id === f.id) ? 'No aparelho' : formatarHora(f.tiradaEm ?? f.criadoEm)}</span>
              {pode && (d.papel !== 'auxiliar' || f.enviadoPor === sessao.nome) && <BotaoIcone icone="lixo" rotulo="Apagar foto" onClick={() => void perguntar({ titulo: 'Apagar esta foto?', acao: 'Apagar', perigo: true }).then((r) => { if (!r) return; void c.agir('removerFoto', { anexoId: f.id }); if (d.registro.avarias.some((a) => a.anexoIds.includes(f.id))) c.mudar((x) => ({ avarias: x.avarias.map((a) => ({ ...a, anexoIds: a.anexoIds.filter((i) => i !== f.id) })) })); })} />}</div></li>
        ))}</ul>)}
    </>
  );
}

export function SecaoAvarias({ c, d, edita }: PropsSecao) {
  const { enviar, preparando } = useFotos({ c, d });
  const [o, setO] = useState<{ tipo: TipoOcorrencia | ''; texto: string } | null>(null);
  const muda = (id: string, p: Partial<(typeof d.registro.avarias)[number]>) => c.mudar((r) => ({ avarias: r.avarias.map((a) => (a.id === id ? { ...a, ...p } : a)) }));
  return (
    <>
      <Folha>
        <div><h3>Avarias e reprovações</h3><p className="text-tinta2">Problemas encontrados no equipamento. Saem impressos na OS.</p></div>
        {d.registro.avarias.map((a) => (
          <div key={a.id} className="grid gap-3 border-t border-linha pt-3">
            <div className="flex items-end gap-2"><Selecao className="flex-1" rotulo="Tipo" valor={a.tipo} desligado={!edita} opcoes={opcoes(ROTULO_AVARIA)} aoMudar={(tipo: TipoAvaria) => muda(a.id, { tipo })} />{edita && <BotaoIcone icone="lixo" rotulo="Tirar avaria" onClick={() => c.mudar((r) => ({ avarias: r.avarias.filter((x) => x.id !== a.id) }))} />}</div>
            <Texto rotulo="Descrição" obrigatorio linhas={3} max={2000} desligado={!edita} valor={a.descricao} aoMudar={(v) => muda(a.id, { descricao: v || null })} />
            <div className="flex flex-wrap items-center gap-2">{a.anexoIds.map((id) => { const f = d.fotos.find((x) => x.id === id); return f && <img key={id} src={f.url} alt="Foto da avaria" className="size-16 rounded-[4px] object-cover" />; })}
              {edita && <TirarFoto texto={preparando ? 'Preparando…' : 'Foto'} desligado={preparando} aoEscolher={(l) => void enviar(l, { finalidade: 'avaria' }).then((ids) => ids.length && c.mudar((r) => ({ avarias: r.avarias.map((x) => (x.id === a.id ? { ...x, anexoIds: [...x.anexoIds, ...ids] } : x)) })))} />}</div>
          </div>
        ))}
        {edita && <Botao icone="mais" onClick={() => c.mudar((r) => ({ avarias: [...r.avarias, { id: novoId(), tipo: 'avaria', descricao: null, anexoIds: [] }] }))}>Registrar avaria ou reprovação</Botao>}
      </Folha>
      <Folha>
        <div><h3>Ocorrências</h3><p className="text-tinta2">Avisam o Planejamento na hora: atraso, falta de acesso, condição insegura.</p></div>
        {d.ocorrencias.length > 0 && <ul className="grid gap-2">{d.ocorrencias.map((x) => <li key={x.id} className="border-t border-linha pt-2"><p className="font-semibold">{ROTULO_OCORRENCIA[x.tipo]} <span className="font-normal text-tinta2">{formatarDataHora(x.em)}, {x.autor}</span></p><p>{x.texto}</p></li>)}</ul>}
        {d.papel !== 'auxiliar' && !['concluido', 'cancelado', 'nao_realizado'].includes(d.estado) && <Botao icone="alerta" onClick={() => setO({ tipo: '', texto: '' })}>Avisar uma ocorrência</Botao>}
      </Folha>
      <Dialogo aberto={!!o} titulo="Avisar uma ocorrência" aoFechar={() => setO(null)} rodape={<><Botao onClick={() => setO(null)}>Voltar</Botao><Botao tom="principal" disabled={!o?.tipo || !o.texto.trim()} onClick={() => { void c.agir('ocorrencia', { tipo: o!.tipo, texto: o!.texto.trim(), em: new Date().toISOString() }); setO(null); }}>Enviar aviso</Botao></>}>
        {o && <><Selecao rotulo="O que aconteceu?" valor={o.tipo} opcoes={opcoes(ROTULO_OCORRENCIA)} aoMudar={(tipo) => setO({ ...o, tipo })} /><Texto rotulo="Detalhes" linhas={4} max={2000} valor={o.texto} aoMudar={(texto) => setO({ ...o, texto })} /></>}
      </Dialogo>
    </>
  );
}

type NovaDespesa = { data: string; categoria: CategoriaDespesa | ''; valor: number | null; formaPagamento: FormaPagamento | ''; descricao: string; fornecedor: string; fornecedorCnpj: string; documentoNumero: string; foto: File | null; justificativa: string };
export function SecaoHoras({ c, d }: PropsSecao) {
  const sessao = useSessao();
  const { enviar } = useFotos({ c, d });
  const equipe: Ref[] = d.papel === 'auxiliar' ? d.auxiliares.filter((a) => a.id === sessao.profissionalId) : [d.responsavel, ...d.auxiliares];
  const [quem, setQuem] = useState(() => equipe.find((e) => e.id === sessao.profissionalId)?.id ?? equipe[0]?.id ?? '');
  const ap: Pick<Apontamento, 'horas' | 'deslocamentos' | 'despesas' | 'avisos'> = d.apontamentos.find((a) => a.profissional.id === quem) ?? { horas: [], deslocamentos: [], despesas: [], avisos: [] };
  const pode = d.estado === 'em_andamento' || d.estado === 'pausado';
  const tudo = pode && d.papel !== 'auxiliar';
  const [janela, setJanela] = useState<'horas' | 'km' | 'despesa' | null>(null);
  const [erro, setErro] = useState<string>();
  const [h, setH] = useState({ inicio: '', fim: '' });
  const [k, setK] = useState<{ data: string; veiculoId: string; ini: number | null; fim: number | null; observacao: string }>({ data: hojeSP(), veiculoId: '', ini: null, fim: null, observacao: '' });
  const vazia: NovaDespesa = { data: hojeSP(), categoria: '', valor: null, formaPagamento: '', descricao: '', fornecedor: '', fornecedorCnpj: '', documentoNumero: '', foto: null, justificativa: '' };
  const [x, setX] = useState(vazia);
  const gravar = (p: Partial<typeof ap>) => {
    const n = { ...ap, ...p };
    void c.agir('apontamento', { profissionalId: quem, horas: n.horas, deslocamentos: n.deslocamentos, despesas: n.despesas.map(({ situacao: _s, motivoRecusa: _m, ...r }) => r) });
  };
  const abrir = (j: typeof janela) => {
    setErro(undefined); setJanela(j);
    if (j === 'horas') setH({ inicio: d.inicioReal ? paraCampoDataHora(ap.horas.at(-1)?.fim ?? d.inicioReal) : '', fim: paraCampoDataHora(new Date().toISOString()) });
    if (j === 'km') setK({ data: hojeSP(), veiculoId: d.veiculo?.id ?? '', ini: ap.deslocamentos.at(-1)?.kmFinalMetros ?? null, fim: null, observacao: '' });
    if (j === 'despesa') setX(vazia);
  };
  const salvar = async () => {
    if (janela === 'horas') {
      const [i, f] = [doCampoDataHora(h.inicio), doCampoDataHora(h.fim)];
      if (!i || !f || f <= i) return setErro('O fim precisa ser depois do início.');
      gravar({ horas: [...ap.horas, { id: novoId(), inicio: i, fim: f }] });
    }
    if (janela === 'km') {
      if (k.ini == null || k.fim == null) return setErro('Informe o km inicial e o final.');
      if (k.fim < k.ini) return setErro('O km final não pode ser menor que o inicial.');
      gravar({ deslocamentos: [...ap.deslocamentos, { id: novoId(), data: k.data, veiculoId: k.veiculoId || null, kmInicialMetros: k.ini, kmFinalMetros: k.fim, observacao: k.observacao.trim() || null }] });
    }
    if (janela === 'despesa') {
      if (!x.categoria || !x.valor || !x.formaPagamento || !x.data) return setErro('Preencha tipo, valor, data e quem pagou.');
      if (x.fornecedorCnpj && !cnpjValido(x.fornecedorCnpj)) return setErro('O CNPJ do fornecedor está incorreto.');
      if (!x.foto && !x.justificativa.trim()) return setErro('Anexe a foto do comprovante ou explique por que não tem.');
      const id = x.foto ? (await enviar([x.foto], { finalidade: 'comprovante' }))[0] : null;
      if (x.foto && !id) return;
      const nova: DespesaCampo = { id: novoId(), data: x.data, categoria: x.categoria, valorDespesaCentavos: x.valor, descricao: x.descricao.trim() || null, fornecedor: x.fornecedor.trim() || null, fornecedorCnpj: limparDocumento(x.fornecedorCnpj) || null, documentoNumero: x.documentoNumero.trim() || null, formaPagamento: x.formaPagamento, comprovanteId: id ?? null, justificativaSemComprovante: x.justificativa.trim() || null, situacao: 'pendente', motivoRecusa: null };
      gravar({ despesas: [...ap.despesas, nova] });
    }
    setJanela(null);
  };
  const Linha = ({ texto, sub, tirar }: { texto: string; sub?: string | null; tirar?: () => void }) => <li className="flex min-h-12 items-center justify-between gap-2 border-t border-linha"><span className="py-1.5"><span className="block font-medium">{texto}</span>{sub && <span className="block text-[0.875rem] text-tinta2">{sub}</span>}</span>{tirar && <BotaoIcone icone="lixo" rotulo={`Tirar ${texto}`} onClick={tirar} />}</li>;
  return (
    <>
      <Recado>Horas de execução do serviço. Não substitui o registro de ponto.</Recado>
      {equipe.length > 1 && <Selecao rotulo="Lançar para" valor={quem} opcoes={equipe.map((e) => [e.id, e.nome] as const)} aoMudar={setQuem} />}
      {ap.avisos.length > 0 && <Recado tom="amarelo">{ap.avisos.map((a) => <p key={a.codigo}>{a.mensagem}</p>)}</Recado>}
      <Folha><h3>Horas</h3><ul>{ap.horas.map((i) => <Linha key={i.id} texto={`${formatarDataHora(i.inicio)} até ${paraCampoDataHora(i.inicio).slice(0, 10) === paraCampoDataHora(i.fim).slice(0, 10) ? formatarHora(i.fim) : formatarDataHora(i.fim)}`} sub={duracao(i.inicio, i.fim)} tirar={pode ? () => gravar({ horas: ap.horas.filter((y) => y.id !== i.id) }) : undefined} />)}</ul>{!ap.horas.length && <p className="text-tinta2">Nenhuma hora lançada.</p>}{pode && <Botao icone="mais" onClick={() => abrir('horas')}>Lançar horas</Botao>}</Folha>
      <Folha><h3>Deslocamento</h3><ul>{ap.deslocamentos.map((i) => <Linha key={i.id} texto={formatarKm(i.kmFinalMetros - i.kmInicialMetros)} sub={[formatarData(i.data), d.veiculos.find((v) => v.id === i.veiculoId)?.nome, i.observacao].filter(Boolean).join(', ')} tirar={tudo ? () => gravar({ deslocamentos: ap.deslocamentos.filter((y) => y.id !== i.id) }) : undefined} />)}</ul>{!ap.deslocamentos.length && <p className="text-tinta2">Nenhum deslocamento.</p>}{tudo && <Botao icone="mais" onClick={() => abrir('km')}>Lançar km</Botao>}</Folha>
      <Folha><h3>Despesas</h3><ul>{ap.despesas.map((i) => <Linha key={i.id} texto={`${ROTULO_CATEGORIA_DESPESA[i.categoria]}, ${formatarReais(i.valorDespesaCentavos)}`} sub={`${formatarData(i.data)}. ${ROTULO_SITUACAO_DESPESA[i.situacao]}${i.motivoRecusa ? `: ${i.motivoRecusa}` : ''}${i.comprovanteId ? '' : '. Sem comprovante'}`} tirar={tudo && i.situacao !== 'aprovada' ? () => gravar({ despesas: ap.despesas.filter((y) => y.id !== i.id) }) : undefined} />)}</ul>{!ap.despesas.length && <p className="text-tinta2">Nenhuma despesa.</p>}{tudo && <Botao icone="mais" onClick={() => abrir('despesa')}>Lançar despesa</Botao>}</Folha>
      <Dialogo aberto={!!janela} titulo={janela === 'horas' ? 'Lançar horas' : janela === 'km' ? 'Lançar km' : 'Lançar despesa'} aoFechar={() => setJanela(null)} rodape={<><Botao onClick={() => setJanela(null)}>Voltar</Botao><Botao tom="principal" onClick={() => void salvar()}>Lançar</Botao></>}>
        {janela === 'horas' && <><Texto rotulo="Início" tipo="datetime-local" valor={h.inicio} aoMudar={(inicio) => setH({ ...h, inicio })} /><Texto rotulo="Fim" tipo="datetime-local" valor={h.fim} aoMudar={(fim) => setH({ ...h, fim })} /></>}
        {janela === 'km' && <><Texto rotulo="Data" tipo="date" valor={k.data} aoMudar={(data) => setK({ ...k, data })} /><Selecao rotulo="Veículo" vazio="Não informar" valor={k.veiculoId} opcoes={d.veiculos.map((v) => [v.id, v.nome] as const)} aoMudar={(veiculoId) => setK({ ...k, veiculoId })} /><div className="grid grid-cols-2 gap-3"><Numero rotulo="Km inicial" escala={1000} valor={k.ini} aoMudar={(ini) => setK({ ...k, ini })} /><Numero rotulo="Km final" escala={1000} valor={k.fim} aoMudar={(fim) => setK({ ...k, fim })} /></div><Texto rotulo="Observação" max={300} valor={k.observacao} aoMudar={(observacao) => setK({ ...k, observacao })} /></>}
        {janela === 'despesa' && <>
          <div className="grid grid-cols-2 gap-3"><Selecao rotulo="Tipo" valor={x.categoria} opcoes={CATEGORIAS_DESPESA.map((y) => [y, ROTULO_CATEGORIA_DESPESA[y]] as const)} aoMudar={(categoria) => setX({ ...x, categoria })} /><Dinheiro rotulo="Valor" valor={x.valor} aoMudar={(valor) => setX({ ...x, valor })} /></div>
          <div className="grid grid-cols-2 gap-3"><Texto rotulo="Data" tipo="date" maximo={hojeSP()} valor={x.data} aoMudar={(data) => setX({ ...x, data })} /><Selecao rotulo="Quem pagou" valor={x.formaPagamento} opcoes={opcoes(ROTULO_FORMA_PAGAMENTO)} aoMudar={(formaPagamento) => setX({ ...x, formaPagamento })} /></div>
          <CampoArquivo rotulo="Foto do comprovante" tipos="image/jpeg,image/png,image/webp" maxMB={10} valor={x.foto} aoMudar={(foto) => setX({ ...x, foto })} />
          {!x.foto && <Texto rotulo="Sem comprovante? Explique" max={300} valor={x.justificativa} aoMudar={(justificativa) => setX({ ...x, justificativa })} />}
          <details><summary className="flex min-h-11 items-center font-semibold text-elo">Mais dados do comprovante</summary><div className="grid gap-3 pt-2"><Texto rotulo="Fornecedor" max={200} valor={x.fornecedor} aoMudar={(fornecedor) => setX({ ...x, fornecedor })} /><div className="grid grid-cols-2 gap-3"><Texto rotulo="CNPJ" max={18} valor={x.fornecedorCnpj} aoMudar={(fornecedorCnpj) => setX({ ...x, fornecedorCnpj })} /><Texto rotulo="Nº do documento" max={60} valor={x.documentoNumero} aoMudar={(documentoNumero) => setX({ ...x, documentoNumero })} /></div><Texto rotulo="Descrição" max={300} valor={x.descricao} aoMudar={(descricao) => setX({ ...x, descricao })} /></div></details>
        </>}
        {erro && <p role="alert" className="font-semibold text-vermelho">{erro}</p>}
      </Dialogo>
    </>
  );
}
const duracao = (i: string, f: string) => { const m = Math.round((Date.parse(f) - Date.parse(i)) / 60_000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };

export function SecaoDocumentos({ d, c }: PropsSecao) {
  const [novo, setNovo] = useState<{ tipo: TipoDocumento | ''; escopoId: string; quantidade: number | null; titulo: string; numero: string } | null>(null);
  const [envio, setEnvio] = useState<{ id: string; versao: number; corrigir: boolean; arquivo: File | null; motivo: string } | null>(null);
  const registrar = useAcao('documentos.registrar', { sucesso: 'Documento registrado' });
  const mandar = useAcao('documentos.enviarArquivo', { sucesso: 'Arquivo enviado' });
  const corrigir = useAcao('documentos.corrigir', { sucesso: 'Correção enviada para revisão' });
  const terminou = d.estado === 'concluido';
  const pode = d.papel !== 'auxiliar';
  return (
    <>
      <p className="text-tinta2">Esta parte precisa de internet. {!terminou && 'Conclua o atendimento antes de registrar documentos.'}</p>
      {d.documentos.length === 0 ? <p className="text-tinta2">Nenhum documento registrado.</p> : <ul className="grid gap-2.5">{d.documentos.map((x) => (
        <li key={x.id} className="grid gap-2 rounded-[6px] border border-linha bg-folha p-4"><div className="flex items-start justify-between gap-3"><p className="font-semibold">{ROTULO_TIPO_DOCUMENTO[x.tipo]} {x.numero}<span className="block font-normal text-tinta2">{x.escopo.codigo}{x.titulo && `, ${x.titulo}`}, {plural(x.quantidade, 'documento', 'documentos')}</span></p><SeloDocumento estado={x.estado} /></div>
          {x.pendencia && <Recado tom="vermelho" titulo={x.pendencia.destino === 'tecnico' ? 'Correção pedida a você' : 'Correção pedida'}>{x.pendencia.motivo}</Recado>}
          {pode && (x.estado === 'em_elaboracao' || (x.estado === 'pendente' && x.pendencia?.destino === 'tecnico')) && <Botao icone="anexo" onClick={() => setEnvio({ id: x.id, versao: x.versao, corrigir: x.estado === 'pendente', arquivo: null, motivo: '' })}>{x.estado === 'pendente' ? 'Enviar correção' : 'Enviar PDF'}</Botao>}</li>))}</ul>}
      {pode && terminou && <Botao icone="mais" onClick={() => setNovo({ tipo: '', escopoId: d.escopos[0]?.id ?? '', quantidade: 1, titulo: '', numero: '' })}>Registrar documento</Botao>}
      <Dialogo aberto={!!novo} titulo="Registrar documento" aoFechar={() => setNovo(null)}>{novo && (
        <Formulario erros={registrar.erros} aoEnviar={() => void (async () => { const r = await registrar.enviar({ params: { id: novo.escopoId }, corpo: { tipo: novo.tipo as TipoDocumento, atendimentoId: d.id, quantidade: novo.quantidade ?? 0, titulo: novo.titulo, numero: novo.numero } }); if (r) { setNovo(null); await c.buscar(); } })()} className="gap-4">
          {d.escopos.length > 1 && <Selecao rotulo="Escopo" valor={novo.escopoId} opcoes={d.escopos.map((e) => [e.id, `${e.codigo} ${e.servico}`] as const)} aoMudar={(escopoId) => setNovo({ ...novo, escopoId })} />}
          <Selecao rotulo="Tipo" nome="tipo" valor={novo.tipo} opcoes={(['relatorio', 'certificado', 'laudo'] as const).map((t) => [t, ROTULO_TIPO_DOCUMENTO[t]] as const)} aoMudar={(tipo) => setNovo({ ...novo, tipo })} />
          <Numero rotulo="Quantos há no arquivo" nome="quantidade" valor={novo.quantidade} aoMudar={(quantidade) => setNovo({ ...novo, quantidade })} /><Texto rotulo="Número" nome="numero" max={60} valor={novo.numero} aoMudar={(numero) => setNovo({ ...novo, numero })} /><Texto rotulo="Título" nome="titulo" max={200} valor={novo.titulo} aoMudar={(titulo) => setNovo({ ...novo, titulo })} />
          <Botao type="submit" tom="principal" carregando={registrar.enviando}>Registrar</Botao>
        </Formulario>)}</Dialogo>
      <Dialogo aberto={!!envio} titulo={envio?.corrigir ? 'Enviar correção' : 'Enviar PDF'} aoFechar={() => setEnvio(null)}>{envio && (
        <Formulario erros={envio.corrigir ? corrigir.erros : mandar.erros} aoEnviar={() => void (async () => { if (!envio.arquivo) return; const p = { params: { id: envio.id }, arquivos: { arquivo: envio.arquivo } }; const r = envio.corrigir ? await corrigir.enviar({ ...p, corpo: { versao: envio.versao, motivo: envio.motivo } }) : await mandar.enviar({ ...p, corpo: { versao: envio.versao, motivo: envio.motivo } }); if (r) { setEnvio(null); await c.buscar(); } })()} className="gap-4">
          <CampoArquivo rotulo="Arquivo PDF" tipos="application/pdf" maxMB={25} valor={envio.arquivo} aoMudar={(arquivo) => setEnvio({ ...envio, arquivo })} />
          <Texto rotulo={envio.corrigir ? 'O que foi corrigido' : 'O que mudou, se já havia um arquivo'} nome="motivo" linhas={2} max={500} valor={envio.motivo} aoMudar={(motivo) => setEnvio({ ...envio, motivo })} />
          <Botao type="submit" tom="principal" disabled={!envio.arquivo} carregando={mandar.enviando || corrigir.enviando}>Enviar</Botao>
        </Formulario>)}</Dialogo>
    </>
  );
}

function QuadroAssinatura({ aoMudar }: { aoMudar: (png: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tracos = useRef<[number, number][][]>([]);
  const id = useId();
  const desenhar = () => {
    const c = ref.current!; const x = c.getContext('2d')!;
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = '#14222f'; x.fillStyle = '#14222f'; x.lineWidth = 4; x.lineCap = 'round'; x.lineJoin = 'round';
    for (const t of tracos.current) { x.beginPath(); t.forEach(([a, b], i) => (i ? x.lineTo(a * c.width, b * c.height) : x.moveTo(a * c.width, b * c.height))); if (t.length === 1) { x.arc(t[0]![0] * c.width, t[0]![1] * c.height, 2, 0, 7); x.fill(); } else x.stroke(); }
  };
  useEffect(desenhar, []);
  const ponto = (e: React.PointerEvent): [number, number] => { const r = ref.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  return (
    <div><p id={id} className="mb-1 font-medium">Assine com o dedo no quadro</p>
      <canvas ref={ref} width={900} height={420} role="img" aria-labelledby={id} className="aspect-900/420 w-full touch-none rounded-[4px] border-2 border-controle bg-white"
        onPointerDown={(e) => { e.preventDefault(); ref.current!.setPointerCapture(e.pointerId); tracos.current.push([ponto(e)]); desenhar(); }}
        onPointerMove={(e) => { if (!ref.current!.hasPointerCapture(e.pointerId)) return; tracos.current.at(-1)!.push(ponto(e)); desenhar(); }}
        onPointerUp={() => { const n = tracos.current.reduce((s, t) => s + t.length, 0); aoMudar(n > 8 ? ref.current!.toDataURL('image/png') : null); }} />
      <Botao tom="discreto" onClick={() => { tracos.current = []; desenhar(); aoMudar(null); }}>Limpar e assinar de novo</Botao></div>
  );
}
export function SecaoAssinaturas({ c, d, edita }: PropsSecao) {
  const sessao = useSessao();
  const [papel, setPapel] = useState<'tecnico' | 'cliente' | null>(null);
  const [f, setF] = useState({ nome: '', cargo: '', documento: '', png: null as string | null, leu: false });
  const [disp, setDisp] = useState<{ tipo: DispensaAssinatura | ''; observacao: string } | null>(null);
  const da = (p: 'tecnico' | 'cliente') => d.assinaturas.find((a) => a.papel === p && a.revisao === d.revisao);
  const abrir = (p: 'tecnico' | 'cliente') => { void c.descarregar(); setF({ nome: p === 'tecnico' ? sessao.nome : (d.contato?.nome ?? ''), cargo: p === 'cliente' ? (d.contato?.cargo ?? '') : '', documento: '', png: null, leu: p === 'tecnico' }); setPapel(p); };
  const invalidas = d.assinaturas.some((a) => a.revisao === d.revisao && !a.valida);
  return (
    <>
      {invalidas && <Recado tom="vermelho" titulo="Assine de novo">O registro ou as fotos mudaram depois da assinatura. Ela não vale mais para o que está escrito agora.</Recado>}
      {edita && <p className="text-tinta2">Deixe as assinaturas por último. Qualquer mudança no registro depois pede uma assinatura nova.</p>}
      {(['tecnico', 'cliente'] as const).map((p) => { const a = da(p); return (
        <Folha key={p}>
          <div className="flex items-center justify-between gap-3"><h3>{p === 'tecnico' ? 'Técnico' : 'Cliente'}</h3>{a ? <Selo tom={a.valida ? 'verde' : 'vermelho'}>{a.valida ? 'Assinado' : 'Não vale mais'}</Selo> : p === 'cliente' && d.dispensaCliente ? <Selo tom="amarelo">Sem assinatura</Selo> : <Selo>Falta</Selo>}</div>
          {a && <div className="flex flex-wrap items-center gap-4"><img src={a.url} alt={`Assinatura de ${a.nome}`} className={juntar('h-20 rounded-[3px] bg-white', !a.valida && 'opacity-40')} /><p>{a.nome}{a.cargo && <span className="block text-tinta2">{a.cargo}</span>}<span className="block text-tinta2">{formatarDataHora(a.emAparelho)}</span></p></div>}
          {!a && p === 'cliente' && d.dispensaCliente && <p>{ROTULO_DISPENSA_ASSINATURA[d.dispensaCliente.tipo]}: {d.dispensaCliente.observacao}</p>}
          {edita && <div className="flex flex-wrap gap-2"><Botao tom={a?.valida ? 'normal' : 'principal'} icone="assinar" className="min-h-12 flex-1" onClick={() => abrir(p)}>{a ? 'Assinar de novo' : 'Assinar'}</Botao>{p === 'cliente' && !a?.valida && <Botao className="min-h-12 flex-1" onClick={() => setDisp({ tipo: '', observacao: '' })}>Cliente não vai assinar</Botao>}</div>}
        </Folha>); })}
      <Dialogo aberto={!!papel} largo titulo={papel === 'cliente' ? 'Assinatura do cliente' : 'Assinatura do técnico'} aoFechar={() => setPapel(null)}
        rodape={<><Botao onClick={() => setPapel(null)}>Voltar</Botao><Botao tom="principal" disabled={!f.nome.trim() || !f.png || !f.leu} onClick={() => { void c.agir('assinar', { papel, nome: f.nome.trim(), cargo: f.cargo.trim() || null, documento: f.documento.trim() || null, imagemPng: f.png, emAparelho: new Date().toISOString(), offline: !navigator.onLine, textoAceiteVersao: d.textoAceite.versao }); setPapel(null); }}>Confirmar assinatura</Botao></>}>
        {papel === 'cliente' && <><details className="rounded-[4px] bg-realce px-3"><summary className="flex min-h-11 items-center font-semibold">Ver o que está sendo assinado</summary><div className="grid gap-1 pb-3"><p>{d.registro.descricao ?? 'Serviço ainda sem descrição.'}</p><p className="text-tinta2">{d.registro.executados.map((e) => `${d.escopos.find((y) => y.id === e.escopoId)?.codigo}: ${textoQuantidades(e) || 'sem documentos'}`).join('. ')}</p>{d.registro.avarias.map((a) => <p key={a.id}>{ROTULO_AVARIA[a.tipo]}: {a.descricao}</p>)}</div></details>
          <Marcar rotulo={<span className="text-pretty">{d.textoAceite.texto}</span>} valor={f.leu} aoMudar={(leu) => setF({ ...f, leu })} /></>}
        <Texto rotulo="Nome de quem assina" obrigatorio max={120} valor={f.nome} aoMudar={(nome) => setF({ ...f, nome })} />
        {papel === 'cliente' && <div className="grid grid-cols-2 gap-3"><Texto rotulo="Cargo" max={100} valor={f.cargo} aoMudar={(cargo) => setF({ ...f, cargo })} /><Texto rotulo="Documento (opcional)" max={30} valor={f.documento} aoMudar={(documento) => setF({ ...f, documento })} /></div>}
        {papel && <QuadroAssinatura key={papel} aoMudar={(png) => setF((v) => ({ ...v, png }))} />}
      </Dialogo>
      <Dialogo aberto={!!disp} titulo="Concluir sem assinatura do cliente" aoFechar={() => setDisp(null)} rodape={<><Botao onClick={() => setDisp(null)}>Voltar</Botao><Botao tom="principal" disabled={!disp?.tipo || disp.observacao.trim().length < 5} onClick={() => { void c.agir('dispensar', { tipo: disp!.tipo, observacao: disp!.observacao.trim() }); setDisp(null); }}>Registrar</Botao></>}>
        {disp && <><Selecao rotulo="Por quê?" valor={disp.tipo} opcoes={opcoes(ROTULO_DISPENSA_ASSINATURA)} aoMudar={(tipo) => setDisp({ ...disp, tipo })} /><Texto rotulo="Explique" linhas={3} max={500} valor={disp.observacao} aoMudar={(observacao) => setDisp({ ...disp, observacao })} ajuda="Sai impresso na OS, no lugar da assinatura." /></>}
      </Dialogo>
    </>
  );
}
