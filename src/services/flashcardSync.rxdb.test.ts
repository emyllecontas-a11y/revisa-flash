// src/services/flashcardSync.rxdb.test.ts
// Testes de sincronização com RxDB REAL (storage-memory) + Supabase falso.
// Não imita findOne, find nem insert do banco de dados.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRxDatabase } from 'rxdb';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';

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

function contarUpserts(table: string) {
  return hoisted.supabase.upsertCalls.filter((c: any) => c.table === table);
}

describe('flashcardSync — RxDB real', () => {
  it('segunda sincronização sem mudanças envia 0 cartões', async () => {
    const { sincronizarFlashcardsDecks, marcarReenvioFeito, salvarPushCursor } =
      await import('./flashcardSync');

    // Um cartão local com edição recente.
    await hoisted.testDb.flashcards.insert({
      id: 'c1',
      deck_id: 'd1',
      user_id: USER,
      front: 'Q',
      back: 'A',
      updated_at: '2027-01-02T10:00:00Z',
      createdAt: '2027-01-02T10:00:00Z',
    });

    // Pula o reenvio completo (já feito neste aparelho/conta).
    marcarReenvioFeito(USER);
    // push_cursor antigo: o cartão deve ser enviado na primeira sincronização.
    salvarPushCursor('flashcards', USER, '2026-01-01T00:00:00Z');

    const r1 = await sincronizarFlashcardsDecks(USER);
    expect(r1.ok).toBe(true);
    const upsertsPrimeira = contarUpserts('flashcards');
    expect(upsertsPrimeira.length).toBeGreaterThan(0);
    const enviado = upsertsPrimeira.flatMap((c: any) => c.rows);
    expect(encontrado(enviado, 'c1')).toBe(true);

    // Avança o push cursor para o maior updated_at enviado (como o sync faz).
    salvarPushCursor('flashcards', USER, '2027-01-02T10:00:00Z');

    // Segunda sincronização: sem mudanças desde o cursor, não deve upsertar nada.
    hoisted.supabase.upsertCalls.length = 0;
    const r2 = await sincronizarFlashcardsDecks(USER);
    expect(r2.ok).toBe(true);
    expect(contarUpserts('flashcards')).toHaveLength(0);
  });

  it('aparelho novo recebe cartões do servidor (pull)', async () => {
    const { sincronizarFlashcardsDecks, marcarReenvioFeito, salvarPushCursor } =
      await import('./flashcardSync');

    // Banco local vazio (aparelho novo).
    // Cartões remotos no Supabase falso.
    hoisted.supabase.rows.flashcards.push({
      id: 'c-remoto',
      deck_id: 'd-remoto',
      user_id: USER,
      front: 'Pergunta remota',
      back: 'Resposta remota',
      updated_at: '2027-01-02T09:00:00Z',
      server_updated_at: '2027-01-02T09:00:00Z',
      createdAt: '2027-01-02T09:00:00Z',
    });

    marcarReenvioFeito(USER);
    // Nada para empurrar (banco vazio): push_cursor antigo não encontra docs locais.
    salvarPushCursor('flashcards', USER, '2026-01-01T00:00:00Z');
    salvarPushCursor('decks', USER, '2026-01-01T00:00:00Z');

    const r = await sincronizarFlashcardsDecks(USER);
    expect(r.ok).toBe(true);

    // O cartão remoto deve ter sido baixado e aplicado localmente.
    const local = await hoisted.testDb.flashcards
      .findOne({ selector: { id: 'c-remoto' } })
      .exec();
    expect(local).not.toBeNull();
    expect(local!.toJSON().front).toBe('Pergunta remota');
  });

  it('aparelho novo recebe 3 cartões do servidor com os ids corretos', async () => {
    const { sincronizarFlashcardsDecks, marcarReenvioFeito, salvarPushCursor } =
      await import('./flashcardSync');

    const ids = ['c-remoto-1', 'c-remoto-2', 'c-remoto-3'];
    for (const id of ids) {
      hoisted.supabase.rows.flashcards.push({
        id,
        deck_id: 'd-remoto',
        user_id: USER,
        front: `Pergunta ${id}`,
        back: 'Resposta remota',
        updated_at: '2027-01-02T09:00:00Z',
        server_updated_at: '2027-01-02T09:00:00Z',
        createdAt: '2027-01-02T09:00:00Z',
      });
    }

    marcarReenvioFeito(USER);
    salvarPushCursor('flashcards', USER, '2026-01-01T00:00:00Z');
    salvarPushCursor('decks', USER, '2026-01-01T00:00:00Z');

    const r = await sincronizarFlashcardsDecks(USER);
    expect(r.ok).toBe(true);

    for (const id of ids) {
      const local = await hoisted.testDb.flashcards
        .findOne({ selector: { id } })
        .exec();
      expect(local).not.toBeNull();
      expect(local!.toJSON().id).toBe(id);
    }
  });

  it('três sincronizações seguidas retornam ok true', async () => {
    const { sincronizarFlashcardsDecks, marcarReenvioFeito, salvarPushCursor } =
      await import('./flashcardSync');

    marcarReenvioFeito(USER);
    salvarPushCursor('flashcards', USER, '2026-01-01T00:00:00Z');
    salvarPushCursor('decks', USER, '2026-01-01T00:00:00Z');

    const r1 = await sincronizarFlashcardsDecks(USER);
    expect(r1.ok).toBe(true);
    const r2 = await sincronizarFlashcardsDecks(USER);
    expect(r2.ok).toBe(true);
    const r3 = await sincronizarFlashcardsDecks(USER);
    expect(r3.ok).toBe(true);
  });
});

function encontrado(rows: any[], id: string): boolean {
  return rows.some((r) => r.id === id);
}

describe('flashcardSync — banco local vazio com cursor antigo', () => {
  it('baixa do zero, sem filtrar por data', async () => {
    const { sincronizarFlashcardsDecks, marcarReenvioFeito, salvarCursor } =
      await import('./flashcardSync');
    marcarReenvioFeito(USER);
    salvarCursor('flashcards', USER, '2027-01-01T00:00:00Z');

    const original = hoisted.supabase.from;
    let filtros = 0;
    hoisted.supabase.from = (tabela: string) => {
      const q = original(tabela);
      if (tabela === 'flashcards') q.gte = () => { filtros++; return q; };
      return q;
    };

    const r = await sincronizarFlashcardsDecks(USER);
    expect(r.ok).toBe(true);
    expect(filtros).toBe(0);
  });
});
