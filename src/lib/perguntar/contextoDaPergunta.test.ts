import { describe, expect, it } from 'vitest';
import type { StudyNote } from '@/services/notas/tipos';
import { MAXIMO_DE_ANOTACOES, selecionarAnotacoes, separarResposta } from './contextoDaPergunta';

const nota = (id: string, extra: Partial<StudyNote> = {}) =>
  ({ id, dia: '2026-12-01', ordem: 1, texto: id, marcadores: [], duvida_resolvida_em: null, is_deleted: false, ...extra }) as StudyNote;

describe('selecionarAnotacoes', () => {
  it('põe importantes, erros e dúvidas abertas primeiro e ignora vazias', () => {
    const { escolhidas } = selecionarAnotacoes([
      nota('comum'),
      nota('duvida', { marcadores: ['duvida'] }),
      nota('erro', { marcadores: ['errei'] }),
      nota('importante', { marcadores: ['importante'] }),
      nota('vazia', { texto: '  ' }),
      nota('apagada', { is_deleted: true }),
    ]);
    expect(escolhidas.map((a) => a.id)).toEqual(['importante', 'erro', 'duvida', 'comum']);
    expect(escolhidas.map((a) => a.numero)).toEqual([1, 2, 3, 4]);
  });
  it('respeita o limite e conta o que ficou de fora', () => {
    const r = selecionarAnotacoes(Array.from({ length: MAXIMO_DE_ANOTACOES + 5 }, (_, i) => nota(`n${i}`)));
    expect(r.escolhidas).toHaveLength(MAXIMO_DE_ANOTACOES);
    expect(r.foraDoLimite).toBe(5);
  });
});

describe('separarResposta', () => {
  it('separa o conhecimento geral e lê as citações válidas', () => {
    const r = separarResposta('Verbo liga [2, 1] e [9].\n===GERAL===\nExtra [3].', 3);
    expect(r.texto).toBe('Verbo liga [2, 1] e [9].');
    expect(r.conhecimentoGeral).toBe('Extra [3].');
    expect(r.citados).toEqual([1, 2]);
  });
  it('sem a marca, tudo é resposta', () => {
    expect(separarResposta('Só isso.', 1)).toEqual({ texto: 'Só isso.', conhecimentoGeral: undefined, citados: [] });
  });
});
