import { type GrupoServico, type Natureza, ROTULO_GRUPO_SERVICO, ROTULO_NATUREZA, type Servico, somaDocumentos } from '@rrvm/shared';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useAcao, useApi } from '../nucleo/consulta.ts';
import { useFiltros } from '../nucleo/filtros.ts';
import { usePode } from '../nucleo/sessao.tsx';
import { opcoes, plural } from '../nucleo/util.ts';
import { BotaoLink, Cabecalho, Consulta, Pagina, Recado, Secao, Selo, Vazio, Botao } from '../ui/basicos.tsx';
import { BarraSalvar, Dinheiro, Formulario, Marcar, Reais, Selecao, Texto } from '../ui/campos.tsx';
import { textoQuantidades } from '../ui/dominio.tsx';
import { Filtros, Lista } from '../ui/lista.tsx';
import { abrirModelo, EditorModelo, fecharModelo } from '../ui/modelo.tsx';

export function Servicos() {
  const pode = usePode();
  const { f, muda, limpar, ativos } = useFiltros({ q: '', grupo: '', ativo: 'true' });
  const q = useApi('servicos.listar', { query: { q: f.q || undefined, grupo: (f.grupo || undefined) as GrupoServico | undefined, ativo: f.ativo === 'todos' ? undefined : f.ativo } }, { manter: true });
  const novo = pode('catalogo:alterar') && <BotaoLink para="/servicos/novo" tom="principal" icone="mais">Novo serviço</BotaoLink>;
  return (
    <Pagina>
      <Cabecalho titulo="Serviços" sub="Cada serviço traz o seu escopo. Ao cotar, ele já vem pronto para o Planejamento e o técnico." acoes={novo} />
      <Filtros q={f.q} aoBuscar={(x) => muda({ q: x })} exemplo="Nome do serviço" ativos={ativos} limpar={limpar} total={q.data?.length} nomes={['serviço', 'serviços']}>
        <Selecao rotulo="Grupo" vazio="Todos" valor={f.grupo} opcoes={opcoes(ROTULO_GRUPO_SERVICO)} aoMudar={(grupo) => muda({ grupo })} /><Selecao rotulo="Situação" valor={f.ativo} opcoes={[['true', 'Ativos'], ['false', 'Inativos'], ['todos', 'Todos']]} aoMudar={(ativo) => muda({ ativo })} />
      </Filtros>
      <Consulta q={q}>{(l) => l.length === 0 ? (f.q || ativos ? <Vazio titulo="Nada com estes filtros" acao={<Botao onClick={limpar}>Limpar filtros</Botao>} /> : <Vazio titulo="Nenhum serviço no catálogo" acao={novo}>Cadastre o primeiro serviço para montar propostas.</Vazio>) : (
        <Lista rotulo="Serviços" itens={l} chave={(s) => s.id} para={(s) => `/servicos/${s.id}`} colunas={[
          { titulo: 'Serviço', cartao: 'titulo', ver: (s) => s.nome }, { titulo: 'Grupo', ver: (s) => ROTULO_GRUPO_SERVICO[s.grupo] },
          { titulo: 'Escopo', ver: (s) => [s.modelo.atividades.length && plural(s.modelo.atividades.length, 'atividade', 'atividades'), s.modelo.diasPlanejados != null && plural(s.modelo.diasPlanejados, 'dia', 'dias')].filter(Boolean).join(', ') || <span className="text-tinta2">Vazio</span> },
          { titulo: 'Documentos previstos', larga: true, ver: (s) => (somaDocumentos(s.modelo.previsto) == null ? <span className="text-tinta2">Não informado</span> : textoQuantidades(s.modelo.previsto)) },
          ...(pode('precos:ler') ? [{ titulo: 'Preço padrão', direita: true, ver: (s: Servico) => <Reais c={s.precoPadraoCentavos} /> }] : []),
          { titulo: 'Execução', cartao: 'canto' as const, ver: (s) => (!s.ativo ? <Selo>Inativo</Selo> : s.exigeCampo ? <Selo tom="azul">Em campo</Selo> : <Selo>Sem visita</Selo>) },
        ]} />)}</Consulta>
    </Pagina>
  );
}
/** base: serviço copiado para um novo. */
function FormularioServico({ inicial: s, base, aoDescartar }: { inicial?: Servico; base?: Servico; aoDescartar?: () => void }) {
  const pode = usePode();
  const altera = pode('catalogo:alterar');
  const o = s ?? base;
  const ir = useNavigate();
  const [f, setF] = useState({ nome: s?.nome ?? '', grupo: (o?.grupo ?? '') as GrupoServico | '', natureza: (o?.natureza ?? 'servico') as Natureza, exigeCampo: o?.exigeCampo ?? true, exigeArt: o?.exigeArt ?? false, preco: o?.precoPadraoCentavos ?? null, ativo: s?.ativo ?? true });
  const [m, setM] = useState(() => abrirModelo(o?.modelo));
  const criar = useAcao('servicos.criar', { sucesso: 'Serviço cadastrado' });
  const salvar = useAcao('servicos.atualizar', { sucesso: 'Serviço salvo', aoDescartar });
  const enviar = async () => {
    const { preco, ativo, grupo, ...r } = f;
    const corpo = { ...r, grupo: grupo as GrupoServico, modelo: fecharModelo(m), ...(pode('precos:alterar') ? { precoPadraoCentavos: preco } : {}) };
    const x = s ? await salvar.enviar({ params: { id: s.id }, corpo: { ...corpo, ativo, versao: s.versao } }) : await criar.enviar({ corpo });
    if (x) void ir('/servicos');
  };
  return (
    <Formulario erros={s ? salvar.erros : criar.erros} aoEnviar={() => void enviar()}>
      <fieldset disabled={!altera} className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <Secao titulo="Serviço"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Texto className="sm:col-span-2" rotulo="Nome" obrigatorio nome="nome" max={120} valor={f.nome} aoMudar={(nome) => setF({ ...f, nome })} />
          <Selecao rotulo="Grupo" obrigatorio nome="grupo" ajuda="Define em qual indicador de prazo ele entra." valor={f.grupo} opcoes={opcoes(ROTULO_GRUPO_SERVICO)} aoMudar={(grupo) => setF({ ...f, grupo })} />
          <Selecao rotulo="Natureza" nome="natureza" valor={f.natureza} opcoes={opcoes(ROTULO_NATUREZA)} aoMudar={(natureza) => setF({ ...f, natureza })} />
          {pode('precos:ler') && <Dinheiro rotulo="Preço padrão" nome="precoPadraoCentavos" desligado={!pode('precos:alterar')} valor={f.preco} aoMudar={(preco) => setF({ ...f, preco })} />}
          <Marcar rotulo="Exige visita em campo" valor={f.exigeCampo} aoMudar={(exigeCampo) => setF({ ...f, exigeCampo })} /><Marcar rotulo="Exige ART" valor={f.exigeArt} aoMudar={(exigeArt) => setF({ ...f, exigeArt })} />
          {s && <Marcar rotulo="Serviço ativo" valor={f.ativo} aoMudar={(ativo) => setF({ ...f, ativo })} />}
        </div></Secao>
        <Secao titulo="Escopo deste serviço" sub="Já vem pronto em cada proposta com este serviço. Escopos já criados não mudam."><EditorModelo porUnidade f={m} muda={(p) => setM((x) => ({ ...x, ...p }))} prefixo="modelo." /></Secao>
      </fieldset>
      {altera && <BarraSalvar enviando={criar.enviando || salvar.enviando} texto={s ? 'Salvar serviço' : 'Cadastrar serviço'} aoVoltar={() => void ir('/servicos')} />}
    </Formulario>
  );
}
const voltar = { para: '/servicos', texto: 'Serviços' };
export function NovoServico() {
  const [b] = useSearchParams();
  const id = b.get('de');
  const q = useApi('servicos.obter', { params: { id: id ?? '' } }, { ativo: !!id });
  if (!id) return <Pagina><Cabecalho titulo="Novo serviço" voltar={voltar} /><FormularioServico /></Pagina>;
  return <Consulta q={q}>{(s) => <Pagina><Cabecalho titulo="Novo serviço" voltar={voltar} /><Recado>Escopo copiado de {s.nome}. Dê um nome e ajuste o que for diferente.</Recado><FormularioServico base={s} /></Pagina>}</Consulta>;
}
export function EditarServico() {
  const { id = '' } = useParams();
  const pode = usePode();
  const q = useApi('servicos.obter', { params: { id } });
  const [vez, setVez] = useState(0);
  return <Consulta q={q}>{(s) => <Pagina><Cabecalho titulo={s.nome} voltar={voltar} acoes={pode('catalogo:alterar') && <BotaoLink para={`/servicos/novo?de=${s.id}`} icone="mais">Duplicar</BotaoLink>} />{!pode('catalogo:alterar') && <Recado>Seu perfil pode consultar o catálogo, mas não alterar.</Recado>}<FormularioServico key={vez} inicial={s} aoDescartar={() => setVez(vez + 1)} /></Pagina>}</Consulta>;
}
