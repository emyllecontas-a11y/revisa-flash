import { describe, expect, it } from 'vitest';
import type { StudyNote } from '@/services/notas/tipos';
import { MAXIMO_DA_PERGUNTA } from './contextoDaPergunta';
import { anotacoesParaResumo, PEDIDO_DE_RESUMO } from './resumoDeRevisao';

const nota = (m: Partial<StudyNote>) =>
  ({ id: '1', dia: '2026-01-01', ordem: 0, texto: 'néfron', marcadores: [], is_deleted: false, ...m }) as unknown as StudyNote;

describe('resumo para revisão', () => {
  it('marca dúvida aberta e erro sem alterar a anotação', () => {
    const original = nota({ marcadores: ['duvida', 'errei'] });
    expect(anotacoesParaResumo([original]).escolhidas[0].texto).toBe('[ERREI] [DÚVIDA] néfron');
    expect(original.texto).toBe('néfron');
  });

  it('o pedido cabe no limite e dúvida resolvida não é marcada', () => {
    expect(PEDIDO_DE_RESUMO.length).toBeLessThanOrEqual(MAXIMO_DA_PERGUNTA);
    const resolvida = nota({ marcadores: ['duvida'], duvida_resolvida_em: '2026-01-02' });
    expect(anotacoesParaResumo([resolvida]).escolhidas[0].texto).toBe('néfron');
  });
});
