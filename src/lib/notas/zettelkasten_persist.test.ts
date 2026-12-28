import { vi, describe, it, expect } from 'vitest';
import { persistirLigacao, persistirAnalise } from './zettelkasten_persist';

// Mock DB
const mockDb = {
  study_note_links: { upsert: vi.fn() },
  study_note_analises: { upsert: vi.fn() }
};

describe('Zettelkasten persistência', () => {
  it('deve persistir uma ligação', async () => {
    const link = { id: '1', user_id: 'u1', nota_a: 'n1', tipo: 'teste', registro: 'decisao', estado: 'aceita' };
    await persistirLigacao(mockDb as any, link);
    expect(mockDb.study_note_links.upsert).toHaveBeenCalledWith(link);
  });

  it('deve persistir uma análise', async () => {
    const analise = { id: 'a1', user_id: 'u1', nota_id: 'n1', hash_texto: 'h1' };
    await persistirAnalise(mockDb as any, analise);
    expect(mockDb.study_note_analises.upsert).toHaveBeenCalledWith(analise);
  });
});
