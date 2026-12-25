/**
 * npm run importar -- --ano 2026 --pasta <pasta dos .xlsx> [--detalhes] [--confirmar --unificar todas|nenhuma]
 * Sem --confirmar, só simula. Unificar pela tela é melhor: ali dá para decidir grupo a grupo.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { type MapaImportacao, normalizarTexto } from '@rrvm/shared';
import { and, eq } from 'drizzle-orm';
import { abrirBanco } from '../db/cliente.ts';
import { MAPAS, usuarioPerfis, usuarios } from '../db/schema.ts';
import { semDados } from '../nucleo/comum.ts';
import { confirmar, linhas, obter, simular, unificar } from './index.ts';
import { LIMITES } from './xlsx.ts';

const sair = (m: string): never => { console.error(m); process.exit(1); };
const { values: o } = parseArgs({ options: { ano: { type: 'string' }, pasta: { type: 'string' }, confirmar: { type: 'boolean', default: false }, unificar: { type: 'string' }, detalhes: { type: 'boolean', default: false } } });
const ano = Number(o.ano);
if (!o.pasta || !Number.isInteger(ano) || ano < 2025 || ano > 2027) sair('Uso: npm run importar -- --ano 2026 --pasta <pasta dos .xlsx> [--detalhes] [--confirmar --unificar todas|nenhuma]');
if (o.unificar && !['todas', 'nenhuma'].includes(o.unificar)) sair('--unificar aceita "todas" ou "nenhuma".');
const arquivos = readdirSync(o.pasta!).filter((n) => /\.xlsx$/i.test(n) && !n.startsWith('~$')).flatMap((nome) => {
  const mapa = MAPAS.find((m) => normalizarTexto(nome).includes(m)) as MapaImportacao | undefined;
  if (!mapa) return [];
  const caminho = join(o.pasta!, nome);
  if (statSync(caminho).size > LIMITES.arquivoBytes) sair(`${nome}: arquivo grande demais.`);
  return [{ mapa, nome, conteudo: readFileSync(caminho) }];
});
if (!arquivos.length) sair('Nenhum .xlsx com "Comercial", "Planejamento", "Suporte" ou "Controladoria" no nome.');
if (new Set(arquivos.map((a) => a.mapa)).size !== arquivos.length) sair('Há mais de um arquivo para o mesmo mapa.');

const banco = await abrirBanco();
try {
  const [admin] = await banco.db.select({ id: usuarios.id }).from(usuarios).innerJoin(usuarioPerfis, eq(usuarioPerfis.usuarioId, usuarios.id)).where(and(eq(usuarioPerfis.perfil, 'admin'), eq(usuarios.ativo, true))).limit(1);
  if (!admin) throw new Error('Crie antes um administrador: npm run criar-admin -- email@empresa.com.br');
  const s = await simular(banco.db, { ano, arquivos, autorId: admin.id });
  await s.fim;
  const mostrar = async () => {
    const d = await obter(banco.db, s.importacao.id);
    if (d.estado === 'falhou') throw new Error(d.erro ?? 'Falhou');
    console.log(`\n${d.estado.toUpperCase()} · ${d.arquivos.map((a) => `${a.mapa}: ${a.linhas} linhas`).join(' · ')}`);
    console.log(`Escopos: ${d.resumo.criados} a criar/criados · ${d.resumo.atualizados} atualizados · ${d.resumo.ignorados} ignorados · ${d.resumo.revisar} para revisar · ${d.resumo.problemas} avisos`);
    return d;
  };
  const d = await mostrar();
  console.log(`Nomes parecidos: ${d.unificacoes.length} grupos`);
  if (o.detalhes) {
    for (const g of d.unificacoes) console.log(`  [${g.tipo}] ${g.nomeSugerido} ← ${g.grafias.join(' | ')}`);
    for (let pagina = 1; ; pagina++) {
      const l = await linhas(banco.db, d.id, { comProblema: true, pagina, porPagina: 100 });
      for (const x of l.itens) for (const p of x.problemas) console.log(`  ${x.mapa} linha ${x.linha} ${x.codigo ?? '(sem código)'} [${x.situacao}] ${p.mensagem}`);
      if (pagina * 100 >= l.total) break;
    }
  }
  if (!o.confirmar) console.log('Só simulação: nada foi gravado nos cadastros. Confirme pela tela Importação ou com --confirmar.');
  else {
    const abertos = d.unificacoes.filter((g) => g.aceito == null);
    if (abertos.length && !o.unificar) throw new Error('Há nomes parecidos sem decisão. Use a tela Importação ou informe --unificar todas|nenhuma.');
    if (abertos.length) await unificar(banco.db, d.id, abertos.map((g) => ({ id: g.id, aceito: o.unificar === 'todas', nome: g.nomeSugerido, destinoId: g.destino?.id ?? null, grafias: g.grafias })));
    await (await confirmar(banco.db, d.id, admin.id)).fim;
    await mostrar();
  }
} catch (e) { console.error(semDados(e).erro); process.exitCode = 1; } finally { await banco.fechar(); }
