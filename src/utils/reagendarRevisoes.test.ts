import { describe, it, expect } from 'vitest';
import { planejarConclusao, atrasadasPorItem } from './reagendarRevisoes';

const dia = (d: number) => new Date(2026, 11, d).toISOString();
const rev = (n: number, d: number, feita = false, id = `r${n}`) => ({
  id, review_level: n, nextReviewDate: dia(d), completedAt: feita ? dia(d) : null,
});
const cinco = () => [rev(1, 2), rev(2, 8), rev(3, 16), rev(4, 31), rev(5, 61)];

describe('planejarConclusao', () => {
  it('conta os próximos níveis a partir do dia da conclusão, sem criar cópias', () => {
    const p = planejarConclusao(cinco(), 'r1', new Date(2026, 11, 10));
    expect(p.criar).toBeNull();
    expect(p.reagendar[0]).toEqual({ id: 'r2', nextReviewDate: dia(16) });
    expect(p.proxima?.nivel).toBe(2);
  });

  it('em dia, não muda as datas', () => {
    const p = planejarConclusao(cinco(), 'r1', new Date(2026, 11, 2));
    expect(p.reagendar.map((r) => r.nextReviewDate)).toEqual([dia(8), dia(16), dia(31), dia(61)]);
  });

  it('cria o próximo nível quando ele não existe', () => {
    const p = planejarConclusao([rev(1, 2)], 'r1', new Date(2026, 11, 10));
    expect(p.criar).toEqual({ nivel: 2, nextReviewDate: dia(17) });
  });

  it('remove cópias repetidas e reconhece dominado', () => {
    const lista = [rev(1, 2, true), rev(2, 3, true), rev(3, 4, true), rev(4, 5, true), rev(5, 6), rev(2, 9, false, 'copia')];
    const p = planejarConclusao(lista, 'r5', new Date(2026, 11, 10));
    expect(p.remover).toEqual(['copia']);
    expect(p.dominado).toBe(true);
  });
});

describe('atrasadasPorItem', () => {
  it('mostra só o menor nível pendente de cada assunto', () => {
    const lista = atrasadasPorItem(cinco(), () => 't1', new Date(2026, 11, 20));
    expect(lista.map((r) => r.id)).toEqual(['r1']);
  });
});
