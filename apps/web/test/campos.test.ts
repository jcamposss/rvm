import { describe, expect, test } from 'vitest';
import { erroAoSair } from '../src/ui/campos.tsx';

describe('conferência ao sair do campo', () => {
  test('vazio não acusa erro: obrigatório só é cobrado ao salvar', () => { expect(erroAoSair('', 'email')).toBeNull(); expect(erroAoSair('  ', 'text', 'cnpj')).toBeNull(); });
  test.each([['maria', true], ['maria@empresa', true], ['maria @empresa.com', true], ['maria@empresa.com.br', false], [' maria@empresa.com.br ', false]])('e-mail %s', (v, erro) => expect(!!erroAoSair(v, 'email')).toBe(erro));
  test.each([['11.222.333/0001-81', false], [' 11222333000181 ', false], ['11222333000180', true], ['529.982.247-25', false], ['529.982.247-26', true], ['123', true]])('CPF ou CNPJ %s', (v, erro) => expect(!!erroAoSair(v, 'text', 'cpfCnpj')).toBe(erro));
  test('CPF não serve onde só cabe CNPJ', () => expect(erroAoSair('529.982.247-25', 'text', 'cnpj')).toMatch(/CNPJ/));
  test('campo comum nunca é conferido', () => expect(erroAoSair('qualquer coisa')).toBeNull());
});
