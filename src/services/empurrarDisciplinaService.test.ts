import { afterEach, describe, expect, it, vi } from 'vitest';
import { aplicarEmpurrao, ultimoEmpurrao } from './empurrarDisciplinaService';

const aula = { id: 'l1', date: '2026-12-08' };
const doc = { toJSON: () => ({ ...aula }), patch: async (c: object) => void Object.assign(aula, c) };
vi.mock('@/lib/db', () => ({
  getDb: async () => ({
    study_daily_lessons: { findOne: ({ selector }: any) => ({ exec: async () => (selector.id === 'l1' ? doc : null) }) },
  }),
}));
vi.mock('@/services/queueService', () => ({ enqueueOperation: async () => {} }));
vi.mock('@/services/studyPlanService', () => ({ upsertOccurrenceOverride: async () => ({ id: 'o' }) }));

const plano = (id: string) => ({
  disciplina: 'Odontologia', semanas: 1, itens: [], pendentes: [], periodos: [], aviso: null,
  aulas: [{ id, date: '2026-12-29' }],
});

describe('empurrar disciplina', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reorganiza mesmo com o armazenamento do navegador cheio, e permite desfazer', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    });
    await aplicarEmpurrao('u1', plano('l1'));
    expect(aula.date).toBe('2026-12-29');
    expect(ultimoEmpurrao('u1')?.mudancas).toHaveLength(1);
  });

  it('avisa quando não há nada para mudar, em vez de dizer que deu certo', async () => {
    await expect(aplicarEmpurrao('u2', plano('sumiu'))).rejects.toThrow('Nenhum item');
  });
});
