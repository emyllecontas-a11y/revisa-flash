import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FSRSScheduler } from './scheduler';
import { paraCardState, preverIntervalos, textoData, textoDias } from './preview';
import type { Rating } from './types';

const base = { id: 'c1', deck_id: 'd1', front: 'f', back: 'b', createdAt: '2026-12-01T12:00:00Z' };
const cartoes = {
  novo: { ...base, stability: 0, difficulty: 0, state: 0, reps: 0, lapses: 0, dueDate: null, lastReview: null },
  maduro: { ...base, stability: 20, difficulty: 4, state: 3, reps: 8, lapses: 1, dueDate: '2027-01-02T03:00:00.000Z', lastReview: '2026-12-13T12:00:00Z' },
  fraco: { ...base, stability: 0.3, difficulty: 7, state: 1, reps: 2, lapses: 2, dueDate: '2027-01-02T03:00:00.000Z', lastReview: '2027-01-01T12:00:00Z' },
};

describe('preverIntervalos', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-02T15:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); });
  const scheduler = new FSRSScheduler();

  for (const [nome, doc] of Object.entries(cartoes)) {
    it(`cartão ${nome}: a prévia é igual ao que a resposta grava`, () => {
      const antes = JSON.stringify(doc);
      const previsto = preverIntervalos(doc, scheduler);
      for (const rating of ['again', 'hard', 'good', 'easy'] as Rating[]) {
        const { card } = scheduler.review(paraCardState(doc), rating);
        expect(previsto[rating]).toEqual({ dias: card.scheduled_days, data: card.due });
      }
      expect(JSON.stringify(doc)).toBe(antes);
    });
  }

  it('formata os textos', () => {
    expect(textoDias(1)).toBe('1 dia');
    expect(textoDias(12)).toBe('12 dias');
    expect(textoData(new Date(2027, 0, 5).toISOString())).toBe('05/01');
  });
});
