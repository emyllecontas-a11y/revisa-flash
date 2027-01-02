// src/services/flashcardRepository.rxdb.test.ts
// Testes do caminho único de gravação com RxDB REAL (storage-memory).
// Não imita findOne, find nem insert do banco de dados.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRxDatabase } from 'rxdb';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';

const hoisted = vi.hoisted(() => ({
  testDb: null as any,
  enqueueOperation: vi.fn(),
  enqueueCreatesEmLote: vi.fn(),
  processPendingOperations: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  getDb: vi.fn(async () => hoisted.testDb),
}));

vi.mock('@/services/queueService', () => ({
  enqueueOperation: hoisted.enqueueOperation,
  enqueueCreatesEmLote: hoisted.enqueueCreatesEmLote,
  processPendingOperations: hoisted.processPendingOperations,
}));

// Evita que o sonner tente renderizar um toast real em ambiente de teste (node).
vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

const FLASHCARD_SCHEMA = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    deck_id: { type: 'string' },
    user_id: { type: 'string' },
    front: { type: 'string' },
    back: { type: 'string' },
    topico: { type: 'string' },
    difficulty: { type: 'number' },
    stability: { type: 'number' },
    retrievability: { type: 'number' },
    dueDate: { type: 'string' },
    reps: { type: 'number' },
    lapses: { type: 'number' },
    lastReview: { type: 'string' },
    state: { type: 'number' },
    elapsed_days: { type: 'number' },
    scheduled_days: { type: 'number' },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    shared_card_id: { type: ['string', 'null'] },
    isDeleted: { type: 'boolean', default: false },
    front_image_url: { type: ['string', 'null'] },
    back_image_url: { type: ['string', 'null'] },
  },
  required: ['id', 'deck_id', 'user_id', 'front', 'back'],
};

const DECK_SCHEMA = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    owner_id: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string' },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    color: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
    is_shared: { type: 'boolean' },
    shared_with: { type: 'array', items: { type: 'string' } },
  },
  required: ['id', 'user_id', 'owner_id', 'name', 'createdAt'],
};

const PENDING_OP_SCHEMA = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    op_type: { type: 'string' },
    table_name: { type: 'string' },
    data: { type: 'object', additionalProperties: true },
    timestamp: { type: 'string' },
    retries: { type: 'number' },
    updated_at: { type: 'string' },
    failed: { type: 'boolean' },
    failed_at: { type: ['string', 'null'] },
  },
  required: ['id', 'op_type', 'table_name', 'data', 'timestamp'],
};

async function criarBancoDeTeste() {
  const db = await createRxDatabase({
    name: 'revisaflash_test_' + Math.random().toString(36).slice(2),
    storage: getRxStorageMemory(),
    ignoreDuplicate: true,
  });
  await db.addCollections({
    flashcards: { schema: FLASHCARD_SCHEMA },
    decks: { schema: DECK_SCHEMA },
    pending_operations: { schema: PENDING_OP_SCHEMA },
  });
  return db;
}

const NOVO_CARTAO = {
  id: 'card-rx-1',
  deck_id: 'deck-rx-1',
  user_id: 'user-rx',
  front: 'Pergunta RX',
  back: 'Resposta RX',
  difficulty: 3,
  stability: 1,
  dueDate: '2027-01-02T00:00:00.000Z',
  reps: 0,
  lapses: 0,
  lastReview: null,
  state: 0,
  elapsed_days: 0,
  scheduled_days: 0,
  createdAt: '2027-01-02T00:00:00.000Z',
};

beforeEach(async () => {
  hoisted.testDb = await criarBancoDeTeste();
  hoisted.enqueueOperation.mockReset();
  hoisted.enqueueCreatesEmLote.mockReset();
  hoisted.processPendingOperations.mockReset();
});

afterEach(async () => {
  await hoisted.testDb?.destroy().catch(() => {});
  vi.restoreAllMocks();
});

describe('flashcardRepository — RxDB real', () => {
  it('inserirCartoes carimba updated_at e grava no banco real', async () => {
    const { inserirCartoes } = await import('./flashcardRepository');

    const resultado = await inserirCartoes([NOVO_CARTAO]);

    expect(resultado).toEqual({ local: true });

    // O documento gravado no RxDB real tem updated_at carimbado.
    const doc = await hoisted.testDb.flashcards
      .findOne({ selector: { id: 'card-rx-1' } })
      .exec();
    expect(doc).not.toBeNull();
    const gravado = doc!.toJSON();
    expect(gravado.updated_at).toBeDefined();
    expect(typeof gravado.updated_at).toBe('string');
    expect(Date.parse(gravado.updated_at)).toBeGreaterThan(Date.parse('2027-01-02T00:00:00.000Z'));
    expect(gravado.updatedAt).toBeUndefined();

    // Enfileira criações em lote e dispara a fila.
    expect(hoisted.enqueueCreatesEmLote).toHaveBeenCalledWith(
      'flashcards',
      expect.arrayContaining([expect.objectContaining({ id: 'card-rx-1' })]),
    );
    expect(hoisted.processPendingOperations).toHaveBeenCalledTimes(1);
  });

  it('inserirCartoes não grava updatedAt (apenas updated_at)', async () => {
    const { inserirCartoes } = await import('./flashcardRepository');

    await inserirCartoes([{ ...NOVO_CARTAO, updatedAt: '2026-01-01T00:00:00.000Z' }]);

    const doc = await hoisted.testDb.flashcards
      .findOne({ selector: { id: 'card-rx-1' } })
      .exec();
    const gravado = doc!.toJSON();
    expect(gravado.updated_at).toBeDefined();
    expect(gravado.updatedAt).toBeUndefined();
  });

  it('criar baralho deixa 1 operação na fila', async () => {
    const { inserirBaralho } = await import('./flashcardRepository');

    const baralho = {
      id: 'deck-rx-1',
      user_id: 'user-rx',
      owner_id: 'user-rx',
      name: 'Baralho RX',
      description: 'Desc RX',
      createdAt: '2027-01-02T00:00:00.000Z',
      is_shared: false,
      shared_with: [],
    };

    await inserirBaralho(baralho);

    const doc = await hoisted.testDb.decks
      .findOne({ selector: { id: 'deck-rx-1' } })
      .exec();
    expect(doc).not.toBeNull();
    expect(doc!.toJSON().updated_at).toBeDefined();

    expect(hoisted.enqueueOperation).toHaveBeenCalledWith(
      'create',
      'decks',
      expect.objectContaining({ id: 'deck-rx-1' }),
    );
    expect(hoisted.enqueueOperation).toHaveBeenCalledTimes(1);
  });

  it('bulkInsert repetido (mesmo id) gera erro e não enfileira o que não foi gravado', async () => {
    const { inserirCartoes } = await import('./flashcardRepository');

    // Primeira inserção: sucesso.
    await expect(inserirCartoes([NOVO_CARTAO])).resolves.toEqual({ local: true });

    // Segunda inserção com o mesmo id: bulkInsert do RxDB reporta erro no resultado.error.
    await expect(inserirCartoes([NOVO_CARTAO])).rejects.toThrow();

    // Não enfileira novamente o que não foi gravado.
    expect(hoisted.enqueueCreatesEmLote).toHaveBeenCalledTimes(1);
  });
});
