// Histórico de respostas: montagem da linha e sincronização com RxDB real.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRxDatabase } from 'rxdb';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';
import { flashcardReviewSchema, montarRevisao, formatarHistorico } from './flashcardReview';

const store: Record<string, string> = {};
globalThis.localStorage = {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => {
    store[k] = String(v);
  },
  removeItem: (k: string) => {
    delete store[k];
  },
  get length() {
    return Object.keys(store).length;
  },
  key: () => null,
} as unknown as Storage;

const hoisted = vi.hoisted(() => ({
  testDb: null as any,
  supabase: null as any,
  getDbMock: vi.fn(async () => hoisted.testDb),
  getSupabaseWithTokenMock: vi.fn(async () => hoisted.supabase),
}));

vi.mock('@/lib/db', () => ({
  getDb: hoisted.getDbMock,
}));
vi.mock('@/lib/supabaseClient', () => ({
  getSupabaseWithToken: hoisted.getSupabaseWithTokenMock,
}));

const FLASHCARD_SCHEMA = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 100 },
    deck_id: { type: 'string', maxLength: 100 },
    user_id: { type: 'string', maxLength: 100 },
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
    id: { type: 'string', maxLength: 100 },
    user_id: { type: 'string', maxLength: 100 },
    owner_id: { type: 'string', maxLength: 100 },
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
    id: { type: 'string', maxLength: 100 },
    user_id: { type: 'string', maxLength: 100 },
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
    name: 'revisaflash_sync_test_' + Math.random().toString(36).slice(2),
    storage: getRxStorageMemory(),
    ignoreDuplicate: true,
  });
  await db.addCollections({
    flashcards: { schema: FLASHCARD_SCHEMA },
    decks: { schema: DECK_SCHEMA },
    pending_operations: { schema: PENDING_OP_SCHEMA },
    flashcard_reviews: { schema: flashcardReviewSchema },
  });
  return db;
}

function fakeSupabase() {
  const rows: Record<string, any[]> = { flashcards: [], decks: [] };
  const upsertCalls: Array<{ table: string; rows: any[]; opts: any }> = [];
  const criarQuery = (_table: string) => {
  const query: any = {
    _table,
    select: () => query,
    or: () => query,
    eq: () => query,
    gte: () => query,
    order: () => query,
    range: async () => {
      // buscarTudo pede página por página; com < 1000 linhas uma chamada basta.
      let data = [...(rows[query._table] ?? [])];
      data.sort((a, b) => String(a.id).localeCompare(String(b.id)));
      return { data, error: null };
    },
    upsert: async (lote: any[], opts: any) => {
      upsertCalls.push({ table: query._table, rows: lote, opts });
      const t = rows[query._table] ?? [];
      for (const r of lote) {
        const idx = t.findIndex((x) => x.id === r.id);
        if (idx >= 0) t[idx] = { ...t[idx], ...r };
        else t.push(r);
      }
      rows[query._table] = t;
      return { error: null };
    },
  };
  return query;
  };
  const from = (table: string) => {
    if (!rows[table]) rows[table] = [];
    return criarQuery(table);
  };
  return { from, rows, upsertCalls };
}

const USER = 'user_sync_rx';


beforeEach(async () => {
  Object.keys(store).forEach((k) => delete store[k]);
  hoisted.testDb = await criarBancoDeTeste();
  hoisted.supabase = fakeSupabase();
  hoisted.getDbMock.mockReset();
  hoisted.getSupabaseWithTokenMock.mockReset();
  hoisted.getDbMock.mockResolvedValue(hoisted.testDb);
  hoisted.getSupabaseWithTokenMock.mockResolvedValue(hoisted.supabase);
});

afterEach(async () => {
  await hoisted.testDb?.destroy().catch(() => {});
  vi.restoreAllMocks();
  Object.keys(store).forEach((k) => delete store[k]);
});

const cartao = { id: 'c1', deck_id: 'd1', user_id: USER, state: 0, scheduled_days: 1, reps: 0 };
const novaResposta = () => montarRevisao(
  cartao, { state: 1, scheduled_days: 3, stability: 2, difficulty: 5 }, 'again',
  { sessionId: 's1', durationMs: 90_000 });

describe('histórico de respostas', () => {
  it('monta a linha com nota, limite de tempo e estado anterior', () => {
    const r = novaResposta();
    expect(r).toMatchObject({ rating: 1, lapse_counted: true, duration_ms: 60_000,
      elapsed_days: 0, state_before: 0, state_after: 1, retrievability: null });
    expect(r.card_before).toMatchObject({ reps: 0, scheduled_days: 1 });
  });

  it('resposta feita offline é enviada depois, sem duplicar', async () => {
    const { sincronizarFlashcardsDecks } = await import('./flashcardSync');
    await hoisted.testDb.flashcard_reviews.insert(novaResposta());
    const original = hoisted.supabase.from;
    hoisted.supabase.from = (t: string) => {
      const q = original(t);
      if (t === 'flashcard_reviews') q.upsert = async () => ({ error: new Error('offline') });
      return q;
    };
    expect((await sincronizarFlashcardsDecks(USER)).ok).toBe(false);
    hoisted.supabase.from = original;
    expect((await sincronizarFlashcardsDecks(USER)).ok).toBe(true);
    await sincronizarFlashcardsDecks(USER);
    expect(hoisted.supabase.rows.flashcard_reviews).toHaveLength(1);
  });

  it('outro aparelho recebe as respostas, em ordem', async () => {
    const { sincronizarFlashcardsDecks } = await import('./flashcardSync');
    const antiga = { ...novaResposta(), id: 'b', rating: 3, reviewed_at: '2027-01-01T10:00:00Z' };
    const nova = { ...novaResposta(), id: 'a', reviewed_at: '2027-01-02T10:00:00Z' };
    hoisted.supabase.rows.flashcard_reviews = [nova, antiga];
    expect((await sincronizarFlashcardsDecks(USER)).ok).toBe(true);
    const docs = await hoisted.testDb.flashcard_reviews.find().exec();
    expect(formatarHistorico(docs.map((d: any) => d.toJSON())).map((h) => h.rating))
      .toEqual(['Bom', 'Errei']);
  });
});
