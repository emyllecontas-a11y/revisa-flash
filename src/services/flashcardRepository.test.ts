// src/services/flashcardRepository.test.ts
// Teste do caminho único de gravação (P2). Banco e Supabase são simulados (mocks).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// vi.hoisted garante que os mocks existam no escopo da fábrica de vi.mock,
// evitando "Cannot access 'enqueueOperation' before initialization".
const hoisted = vi.hoisted(() => ({
  findOne: vi.fn(),
  bulkInsert: vi.fn(),
  insert: vi.fn(),
  enqueueOperation: vi.fn(),
  enqueueCreatesEmLote: vi.fn(),
  enqueueUpdatesEmLote: vi.fn(),
  processPendingOperations: vi.fn(),
  consultaCopias: vi.fn(),
}));

vi.mock('@/lib/supabaseClient', () => ({
  getSupabaseWithToken: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ eq: hoisted.consultaCopias }) }) }),
  }),
}));

vi.mock('@/lib/db', () => ({
  getDb: vi.fn(() => {
    const findOneComExec = (selector: any) => ({
      exec: async () => hoisted.findOne(selector),
    });
    return {
      flashcards: {
        findOne: findOneComExec,
        bulkInsert: hoisted.bulkInsert,
        insert: hoisted.insert,
      },
      decks: { findOne: findOneComExec, insert: hoisted.insert },
    };
  }),
}));

vi.mock('@/services/queueService', () => ({
  enqueueOperation: hoisted.enqueueOperation,
  enqueueCreatesEmLote: hoisted.enqueueCreatesEmLote,
  enqueueUpdatesEmLote: hoisted.enqueueUpdatesEmLote,
  processPendingOperations: hoisted.processPendingOperations,
}));

import {
  inserirCartoes,
  atualizarCartoes,
  excluirCartoes,
  inserirBaralho,
  atualizarBaralho,
  listarCopiasCompartilhadas,
} from './flashcardRepository';

const docFlashcard = (overrides = {}) => ({
  toJSON: () => ({
    id: 'card-1',
    deck_id: 'deck-1',
    user_id: 'user-1',
    front: 'Pergunta',
    back: 'Resposta',
    ...overrides,
  }),
  incrementalPatch: vi.fn(async () => {}),
  patch: vi.fn(async () => {}),
});

const docDeck = (overrides = {}) => ({
  toJSON: () => ({ id: 'deck-1', user_id: 'user-1', ...overrides }),
  patch: vi.fn(async () => {}),
});

beforeEach(() => {
  vi.clearAllMocks();
  hoisted.findOne.mockReset();
  hoisted.bulkInsert.mockReset();
  hoisted.insert.mockReset();
  hoisted.enqueueOperation.mockReset();
  hoisted.enqueueCreatesEmLote.mockReset();
  hoisted.enqueueUpdatesEmLote.mockReset();
  hoisted.processPendingOperations.mockReset();
  // bulkInsert do RxDB real retorna { error: [] } quando grava com sucesso.
  hoisted.bulkInsert.mockResolvedValue({ error: [] });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('flashcardRepository', () => {
  it('inserirCartoes carimba updated_at, grava localmente, enfileira criações em lote e dispara a fila', async () => {
    const cartoes = [
      {
        id: 'card-1',
        deck_id: 'deck-1',
        user_id: 'user-1',
        front: 'P',
        back: 'R',
        difficulty: 3,
        stability: 1,
        dueDate: '2026-01-01T00:00:00.000Z',
        reps: 0,
        lapses: 0,
        lastReview: null,
        state: 0,
        elapsed_days: 0,
        scheduled_days: 0,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const resultado = await inserirCartoes(cartoes);

    expect(resultado).toEqual({ local: true });
    expect(hoisted.bulkInsert).toHaveBeenCalledTimes(1);
    const gravados = hoisted.bulkInsert.mock.calls[0][0];
    expect(gravados[0].updated_at).toBeDefined();
    expect(gravados[0].updatedAt).toBeUndefined();
    expect(hoisted.enqueueCreatesEmLote).toHaveBeenCalledWith('flashcards', gravados);
    expect(hoisted.processPendingOperations).toHaveBeenCalledTimes(1);
  });

  it('inserirCartoes com lista vazia não grava nem enfileira', async () => {
    const resultado = await inserirCartoes([]);
    expect(resultado).toEqual({ local: true });
    expect(hoisted.bulkInsert).not.toHaveBeenCalled();
    expect(hoisted.enqueueCreatesEmLote).not.toHaveBeenCalled();
    expect(hoisted.processPendingOperations).not.toHaveBeenCalled();
  });

  it('atualizarCartoes carimba updated_at, grava com incrementalPatch e enfileira updates', async () => {
    const d = docFlashcard();
    hoisted.findOne.mockResolvedValue(d);

    await atualizarCartoes([
      { id: 'card-1', front: 'Nova pergunta', topico: 'Anatomia' },
    ]);

    expect(d.incrementalPatch).toHaveBeenCalledWith(
      expect.objectContaining({ front: 'Nova pergunta', topico: 'Anatomia', updated_at: expect.any(String) }),
    );
    expect(hoisted.enqueueUpdatesEmLote).toHaveBeenCalledWith('flashcards', [
      expect.objectContaining({ id: 'card-1', front: 'Nova pergunta', topico: 'Anatomia', updated_at: expect.any(String) }),
    ]);
    expect(hoisted.processPendingOperations).toHaveBeenCalledTimes(1);
  });

  it('excluirCartoes faz soft delete com updated_at e enfileira', async () => {
    const d = docFlashcard();
    hoisted.findOne.mockResolvedValue(d);

    await excluirCartoes(['card-1']);

    expect(d.incrementalPatch).toHaveBeenCalledWith(
      expect.objectContaining({ isDeleted: true, updated_at: expect.any(String) }),
    );
    expect(hoisted.enqueueUpdatesEmLote).toHaveBeenCalledWith('flashcards', [
      expect.objectContaining({ id: 'card-1', isDeleted: true, updated_at: expect.any(String) }),
    ]);
  });

  it('inserirBaralho grava localmente e enfileira create', async () => {
    const baralho = {
      id: 'deck-1',
      user_id: 'user-1',
      owner_id: 'user-1',
      name: 'Baralho',
      description: 'Desc',
      createdAt: '2026-01-01T00:00:00.000Z',
      is_shared: false,
      shared_with: [],
    };

    await inserirBaralho(baralho);

    expect(hoisted.insert).toHaveBeenCalledWith(
      expect.objectContaining({ ...baralho, updated_at: expect.any(String), isDeleted: false }),
    );
    expect(hoisted.enqueueOperation).toHaveBeenCalledWith(
      'create',
      'decks',
      expect.objectContaining({ id: 'deck-1', updated_at: expect.any(String) }),
    );
  });

  it('atualizarBaralho grava com patch e enfileira update', async () => {
    const d = docDeck();
    hoisted.findOne.mockResolvedValue(d);

    await atualizarBaralho({ id: 'deck-1', name: 'Novo nome' });

    expect(d.patch).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Novo nome', updated_at: expect.any(String) }),
    );
    expect(hoisted.enqueueOperation).toHaveBeenCalledWith(
      'update',
      'decks',
      expect.objectContaining({ id: 'deck-1', name: 'Novo nome', updated_at: expect.any(String) }),
    );
  });

  it('falha local lança erro', async () => {
    const { getDb } = await import('@/lib/db');
    vi.mocked(getDb).mockRejectedValue(new Error('Banco indisponível'));

    await expect(
      inserirCartoes([
        {
          id: 'c',
          deck_id: 'd',
          user_id: 'u',
          front: 'P',
          back: 'R',
          difficulty: 1,
          stability: 1,
          dueDate: 'x',
          reps: 0,
          lapses: 0,
          lastReview: null,
          state: 0,
          elapsed_days: 0,
          scheduled_days: 0,
          createdAt: 'x',
        },
      ])
    ).rejects.toThrow('Banco indisponível');
  });

  it('atualizarBaralho lança erro se o baralho não existir', async () => {
    hoisted.findOne.mockResolvedValue(null);
    await expect(atualizarBaralho({ id: 'inexistente', name: 'X' })).rejects.toThrow(
      'Baralho não encontrado',
    );
  });
});

describe('cartão compartilhado', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lista as cópias que estão no servidor', async () => {
    hoisted.consultaCopias.mockResolvedValue({ data: [{ id: 'a' }, { id: 'b' }], error: null });
    await expect(listarCopiasCompartilhadas('deck-1', 's1')).resolves.toEqual(['a', 'b']);
  });

  it('falha com aviso quando a consulta não responde', async () => {
    hoisted.consultaCopias.mockResolvedValue({ data: null, error: new Error('offline') });
    await expect(listarCopiasCompartilhadas('deck-1', 's1')).rejects.toThrow('Nada foi alterado');
  });

  it('edita e exclui cópia que não existe no aparelho', async () => {
    hoisted.findOne.mockResolvedValue(null);
    await atualizarCartoes([{ id: 'remota', front: 'Novo' }], { incluirRemotos: true });
    await excluirCartoes(['remota'], { incluirRemotos: true });
    expect(hoisted.enqueueUpdatesEmLote).toHaveBeenNthCalledWith(1, 'flashcards', [
      expect.objectContaining({ id: 'remota', front: 'Novo' }),
    ]);
    expect(hoisted.enqueueUpdatesEmLote).toHaveBeenNthCalledWith(2, 'flashcards', [
      expect.objectContaining({ id: 'remota', isDeleted: true }),
    ]);
  });
});
