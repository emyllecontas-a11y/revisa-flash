import { describe, expect, it } from 'vitest';
import type { StudyNote } from '@/services/notas/tipos';
import { assinaturaDasNotas, juntarCadernos, montarLotes, numerosNaoAnotados } from './caderno';

const nota = (id: string, texto: string, extra: Partial<StudyNote> = {}) =>
  ({ id, texto, dia: '2026-01-01', ordem: 1, marcadores: [], duvida_resolvida_em: null, is_deleted: false, ...extra }) as StudyNote;

describe('caderno de revisão', () => {
  it('não corta anotação longa e não altera o original', () => {
    const texto = 'palavra '.repeat(600).trim();
    const n = nota('a', texto);
    const { lotes, fora } = montarLotes([n]);
    expect(lotes.flat().map((p) => p.texto).join(' ')).toBe(texto);
    expect(fora).toBe(0);
    expect(n.texto).toBe(texto);
  });

  it('divide em vários envios e avisa o que ficou de fora', () => {
    const notas = Array.from({ length: 200 }, (_, i) => nota(String(i).padStart(3, '0'), 'oi'));
    const { lotes, fora } = montarLotes(notas);
    expect(lotes).toHaveLength(5);
    expect(fora).toBe(50);
  });

  it('marca erro e percebe quando as anotações mudam', () => {
    const n = nota('a', 'x', { marcadores: ['errei'] });
    expect(montarLotes([n]).lotes[0][0].texto).toBe('[ERREI] x');
    expect(assinaturaDasNotas([n])).not.toBe(assinaturaDasNotas([nota('a', 'x')]));
  });

  it('junta blocos repetidos e deixa dúvidas no fim', () => {
    const r = juntarCadernos(['## Dúvidas para resolver\n- d\n## Tema\n- um', '## Tema\n- dois']);
    expect(r).toBe('## Tema\n\n- um\n- dois\n\n## Dúvidas para resolver\n\n- d');
  });

  it('aponta número que não foi anotado, ignorando a numeração dos títulos', () => {
    expect(numerosNaoAnotados('## 1. Tema\n- lei 8080 e 8142', [nota('a', 'lei 8080')])).toEqual(['8142']);
  });
});
