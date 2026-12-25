/** npm run db:seed [-- --recriar]. Dados fictícios de demonstração; recusa rodar em produção ou em banco com clientes. */
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { eq, sql } from 'drizzle-orm';
import { config } from '../config.ts';
import { abrirBanco } from './cliente.ts';
import { clientes, usuarios } from './schema.ts';
import { emailDemonstracao, semear, SENHA_DEMONSTRACAO } from './demonstracao/semear.ts';

if (config.producao) { console.error('O seed de demonstração não roda com NODE_ENV=production.'); process.exit(1); }
const pastaAnexos = join(config.pastaDados, 'anexos');
let banco = await abrirBanco();
if (process.argv.includes('--recriar')) {
  // Só apaga banco que este seed criou.
  const demo = await banco.db.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.email, emailDemonstracao('admin')));
  const comDados = await banco.db.select({ id: clientes.id }).from(clientes).limit(1);
  if (comDados.length && !demo.length) { console.error('Este banco tem clientes e não é de demonstração. Nada foi apagado.'); await banco.fechar(); process.exit(1); }
  await banco.db.execute(sql`drop schema if exists drizzle cascade`);
  await banco.db.execute(sql`drop schema public cascade`);
  await banco.db.execute(sql`create schema public`);
  await banco.fechar();
  await rm(pastaAnexos, { recursive: true, force: true });
  banco = await abrirBanco();
}
try {
  const n = await semear(banco.db, { pastaAnexos });
  console.log(`Seed pronto: ${n.propostas} propostas, ${n.escopos} escopos, ${n.atendimentos} atendimentos, ${n.documentos} documentos, ${n.notas} notas.`);
  console.log(`Entre com ${emailDemonstracao('admin')} (ou comercial, planejamento, tecnico, suporte, controladoria, qualidade, diretoria). Senha: ${SENHA_DEMONSTRACAO}`);
} catch (e) {
  console.error(e instanceof Error ? e.message : e, '\nPara apagar tudo e recomeçar: npm run db:seed -- --recriar');
  process.exitCode = 1;
} finally { await banco.fechar(); }
