import { expect, it, vi } from 'vitest';
import { guardarNaCaixa, lerCaixa, textoDoErro } from './caixaDeCards';

it('guarda sem repetir e monta o texto do erro sem HTML', () => {
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v) });
  vi.stubGlobal('window', { dispatchEvent: () => true });
  guardarNaCaixa('u', [{ frente: 'a', verso: 'b' }], 'Perio', 'PDF');
  guardarNaCaixa('u', [{ frente: 'a', verso: 'b' }], 'Perio', 'PDF');
  expect(lerCaixa('u')).toHaveLength(1);
  expect(textoDoErro({ question: '<p>Qual?</p>', correctAnswer: 'C' })).toBe('[ERREI] Questão: Qual?\nResposta certa: C');
  vi.unstubAllGlobals();
});
