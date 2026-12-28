import { beforeEach, describe, expect, it, vi } from 'vitest';
import { escolherVelocidade, preferenciaDeVoz, vozesEmPortugues } from './falar';

beforeEach(() => {
  const memoria = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memoria.get(k) ?? null,
    setItem: (k: string, v: string) => void memoria.set(k, v),
  });
});

describe('voz do assistente', () => {
  it('lista só português, com o do Brasil primeiro', () => {
    const vozes = [{ name: 'A', lang: 'en-US' }, { name: 'B', lang: 'pt-PT' }, { name: 'C', lang: 'pt_BR' }] as any;
    expect(vozesEmPortugues(vozes).map((v) => v.name)).toEqual(['C', 'B']);
  });
  it('velocidade começa normal e guarda a escolhida', () => {
    expect(preferenciaDeVoz().velocidade).toBe(1);
    escolherVelocidade(1.2);
    expect(preferenciaDeVoz().velocidade).toBe(1.2);
  });
});
