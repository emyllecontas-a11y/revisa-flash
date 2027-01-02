// Fila real em RxDB: atualização em lote (P2).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRxDatabase } from 'rxdb';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';

const h = vi.hoisted(() => ({ db: null as any }));
vi.mock('@/lib/db', () => ({ getDb: vi.fn(async () => h.db) }));
vi.mock('@/lib/supabaseClient', () => ({ getSupabaseWithToken: vi.fn() }));

const SCHEMA = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 100 },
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
  required: ['id'],
};

describe('enqueueUpdatesEmLote', () => {
  beforeEach(async () => {
    (globalThis as any).localStorage = { getItem: () => 'u1', setItem() {}, removeItem() {} };
    h.db = await createRxDatabase({
      name: 'fila_lote_' + Math.random().toString(36).slice(2),
      storage: getRxStorageMemory(),
      ignoreDuplicate: true,
    });
    await h.db.addCollections({ pending_operations: { schema: SCHEMA } });
  });
  afterEach(async () => { await h.db.destroy(); });

  it('mescla com o que já estava na fila e lê a fila uma vez só', async () => {
    const op = (id: string, op_type: string, data: any, failed = false) => ({
      id, user_id: 'u1', table_name: 'flashcards', op_type, data,
      timestamp: '2027-01-01T00:00:00Z', retries: failed ? 5 : 0, failed,
    });
    await h.db.pending_operations.bulkInsert([
      op('o1', 'create', { id: 'novo', front: 'a' }),
      op('o2', 'update', { id: 'editado', front: 'a', back: 'b' }, true),
      op('o3', 'delete', { id: 'apagado' }),
    ]);
    const find = vi.spyOn(h.db.pending_operations, 'find');
    const { enqueueUpdatesEmLote } = await import('./queueService');

    await enqueueUpdatesEmLote('flashcards', [
      { id: 'novo', front: 'z' },
      { id: 'editado', front: 'z' },
      { id: 'apagado', front: 'z' },
      { id: 'outro', front: 'z' },
    ]);

    expect(find).toHaveBeenCalledTimes(1);
    find.mockRestore();
    const todas = (await h.db.pending_operations.find().exec()).map((d: any) => d.toJSON());
    const por = Object.fromEntries(todas.map((o: any) => [o.data.id, o]));
    expect(todas).toHaveLength(4);
    expect(por.novo).toMatchObject({ op_type: 'create', data: { front: 'z' } });
    expect(por.editado).toMatchObject({ op_type: 'update', failed: false, retries: 0, data: { front: 'z', back: 'b' } });
    expect(por.apagado.data).toEqual({ id: 'apagado' });
    expect(por.outro.op_type).toBe('update');
  });
});
