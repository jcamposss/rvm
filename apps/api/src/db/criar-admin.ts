/**
 * Cria ou recupera um administrador.
 * Uso: npm run criar-admin -- pessoa@empresa.com.br "Nome"
 * A senha vem de ADMIN_SENHA_INICIAL ou da entrada (nunca por argumento, que fica no histórico). Troca obrigatória no primeiro acesso.
 */
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { zEmail, zSenha } from '@rrvm/shared';
import { abrirBanco } from './cliente.ts';
import { criarAdmin } from './iniciais.ts';

const sair = (m: string): never => { console.error(m); process.exit(1); };
const [email, nome] = process.argv.slice(2);
if (!zEmail.safeParse(email).success) sair('Uso: npm run criar-admin -- email@empresa.com.br "Nome"');

async function lerSenha(): Promise<string> {
  if (process.env.ADMIN_SENHA_INICIAL) return process.env.ADMIN_SENHA_INICIAL;
  const interativo = process.stdin.isTTY;
  if (interativo) process.stdout.write('Senha inicial (10 caracteres ou mais, não aparece na tela): ');
  const rl = createInterface({ input: process.stdin, terminal: interativo, output: new Writable({ write: (_c, _e, ok) => ok() }) });
  for await (const linha of rl) { rl.close(); if (interativo) console.log(); return linha; }
  return '';
}
const senha = await lerSenha();
const v = zSenha.safeParse(senha);
if (!v.success) sair(v.error.issues[0]!.message);
const banco = await abrirBanco();
try {
  console.log(`Administrador ${await criarAdmin(banco.db, { email: email!, senha, nome })}. A senha terá de ser trocada no primeiro acesso.`);
} finally { await banco.fechar(); }
