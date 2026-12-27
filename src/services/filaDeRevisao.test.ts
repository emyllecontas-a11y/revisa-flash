import { describe, expect, it } from 'vitest';
import { aindaVence, montarFila, type RevisaoGravada } from './filaDeRevisao';

const agora = new Date(2026, 11, 27, 12);
const rev = (id: string, assuntoId: string, dia: number, nivel = 1): RevisaoGravada => ({
  id, assuntoId, kind: 'topico', topicName: assuntoId, review_level: nivel,
  nextReviewDate: new Date(2026, 11, dia, 12).toISOString(), completedAt: null,
});
const lista = [rev('a1', 'a', 20), rev('a2', 'a', 22, 2), rev('b', 'b', 21), rev('c', 'c', 27), rev('f', 'f', 30)];

describe('fila de revisão', () => {
  it('atrasadas (menor nível) até a cota e depois as de hoje', () => {
    const fila = montarFila(lista, { incluirTodas: false, limite: 2, concluidasHoje: 0 }, agora);
    expect(fila.map((i) => i.id)).toEqual(['a1', 'c']);
  });
  it('incluir todas ignora a cota', () => {
    const fila = montarFila(lista, { incluirTodas: true, limite: 2, concluidasHoje: 0 }, agora);
    expect(fila.map((i) => i.id)).toEqual(['a1', 'b', 'c']);
  });
  it('sai da fila o que foi empurrado para o futuro ou concluído', () => {
    const item = montarFila(lista, { incluirTodas: true, limite: 0, concluidasHoje: 0 }, agora)[0]!;
    expect(aindaVence(item, lista, agora)).toBe(true);
    expect(aindaVence(item, [rev('a1', 'a', 30)], agora)).toBe(false);
    expect(aindaVence(item, [{ ...lista[0]!, completedAt: agora.toISOString() }], agora)).toBe(false);
  });
});
