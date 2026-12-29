import { describe, expect, it } from 'vitest';
import { montarLotes } from '@/lib/caderno/caderno';
import { grifosComoNotas, lerCards } from './grifos';

const g = { id: '1', file_id: 'f', page_number: 3, text_snippet: 'Gengivite é reversível', color: 'red' };

describe('grifos', () => {
  it('leva a cor, o PDF e a página, e ignora apagados', () => {
    const notas = grifosComoNotas([g, { ...g, id: '2', isDeleted: true }], new Map([['f', 'Perio.pdf']]));
    expect(montarLotes(notas).lotes[0].map((p) => p.texto)).toEqual([
      '[CAI NA PROVA] Gengivite é reversível (fonte: Perio.pdf, p. 3)',
    ]);
  });
  it('lê os cards mesmo com texto em volta, e recusa resposta quebrada', () => {
    expect(lerCards('```json\n{"cards":[{"frente":"a","verso":"b"},{"frente":""}]}\n```')).toEqual([{ frente: 'a', verso: 'b' }]);
    expect(lerCards('não sei')).toEqual([]);
  });
});
