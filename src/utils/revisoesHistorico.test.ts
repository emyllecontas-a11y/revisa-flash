import { describe, it, expect } from 'vitest';
import { gerenciarRevisao } from './helpers';
import { cotaAtrasadas } from './limiteRevisoes';

const salva = (n: number, feita = false) => ({
  id: `r${n}`, review_level: n, nextReviewDate: '2026-12-01T03:00:00.000Z', completedAt: feita ? '2026-12-01T12:00:00.000Z' : null,
});

describe('gerenciarRevisao com linhas do banco (review_level)', () => {
  it('não duplica a D1 nem muda o nível', () => {
    const r = gerenciarRevisao('t', 'T', 'D', 'estudando', [salva(1)]);
    expect(r.map((x) => [x.id, x.reviewLevel])).toEqual([['r1', 1]]);
  });
  it('mantém o histórico concluído ao virar "revisado"', () => {
    const r = gerenciarRevisao('t', 'T', 'D', 'revisado', [salva(1, true)]);
    expect(r.map((x) => x.reviewLevel)).toEqual([1, 2, 3, 4, 5]);
    expect(r[0].id).toBe('r1');
  });
});

describe('cotaAtrasadas', () => {
  it('desconta as de hoje e as já feitas', () => {
    expect(cotaAtrasadas(5, 1, 2, 10)).toBe(2);
    expect(cotaAtrasadas(0, 1, 2, 10)).toBe(10);
  });
});
