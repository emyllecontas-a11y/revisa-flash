import { describe, expect, it } from 'vitest';
import { trechoNovo } from './trechoNovo';

describe('trechoNovo', () => {
  it('devolve só o que foi falado depois do último salvamento', () => {
    expect(trechoNovo('primeira frase', '')).toBe('primeira frase');
    expect(trechoNovo('primeira frase segunda', 'primeira frase')).toBe('segunda');
    expect(trechoNovo('primeira frase', 'primeira frase')).toBe('');
  });
});
