// src/services/flashcardSync.test.ts
// Testes do cliente de sincronização de flashcards e decks (etapa C / P3).
// Supabase e localStorage simulados; pglite não está instalado, então os testes
// SQL do gatilho não são executados aqui (ver nota no relatório da etapa).

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const store: Record<string, string> = {};
const originalLocalStorage = globalThis.localStorage;

// localStorage falso (vitest não o fornece por padrão sem --localstorage-file)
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

const mocked = vi.hoisted(() => ({
  getDbMock: vi.fn(async () => ({ collections: {} })),
  getSupabaseWithTokenMock: vi.fn(async () => ({})),
}));

vi.mock('@/lib/db', () => ({
  getDb: mocked.getDbMock,
}));
vi.mock('@/lib/supabaseClient', () => ({
  getSupabaseWithToken: mocked.getSupabaseWithTokenMock,
}));

beforeEach(() => {
  Object.keys(store).forEach((k) => delete store[k]);
  // Reinstala o localStorage falso (pode ter sido limpo por testes anteriores)
  Object.assign(globalThis.localStorage, {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  });
  mocked.getDbMock.mockReset();
  mocked.getSupabaseWithTokenMock.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  Object.keys(store).forEach((k) => delete store[k]);
});

function lerLocal(key: string): string | null {
  return store[key] ?? null;
}

function doc(json: any) {
  return {
    toJSON: () => ({ ...json }),
    get: (k: string) => json[k],
    incrementalPatch: vi.fn(async (patches: any) => {
      Object.assign(json, patches);
    }),
    patch: vi.fn(async (patches: any) => {
      Object.assign(json, patches);
    }),
  };
}

// ---------- mock de @/lib/db ----------
let dbCollections: Record<string, any> = {};

function setupDb(cartoes: any[] = [], decks: any[] = [], ops: any[] = []) {
  dbCollections = {
    flashcards: {
      find: ({ selector }: any) => {
        let r = cartoes.filter((c) => c.user_id === selector.user_id);
        if (selector.updated_at && selector.updated_at.$gt) {
          const desde = Date.parse(selector.updated_at.$gt);
          r = r.filter((c) => Date.parse(c.updated_at || '') > desde);
        }
        return { exec: async () => r.map(doc) };
      },
      findOne: ({ selector }: any) => {
        const c = cartoes.find((x) => x.id === selector.id);
        return { exec: async () => (c ? doc(c) : null) };
      },
    },
    decks: {
      find: ({ selector }: any) => {
        let r = decks.filter((d) => d.user_id === selector.user_id);
        if (selector.updated_at && selector.updated_at.$gt) {
          const desde = Date.parse(selector.updated_at.$gt);
          r = r.filter((d) => Date.parse(d.updated_at || '') > desde);
        }
        return { exec: async () => r.map(doc) };
      },
      findOne: ({ selector }: any) => {
        const d = decks.find((x) => x.id === selector.id);
        return { exec: async () => (d ? doc(d) : null) };
      },
    },
    pending_operations: {
      find: ({ selector }: any) => {
        let r = ops.filter((o) => o.user_id === selector.user_id);
        if (selector.table_name) {
          r = r.filter((o) => Array.isArray(selector.table_name.$in)
            ? selector.table_name.$in.includes(o.table_name)
            : selector.table_name === o.table_name);
        }
        if (selector.failed !== undefined) {
          r = r.filter((o) => o.failed === selector.failed);
        }
        return { exec: async () => r.map(doc) };
      },
    },
  };
  mocked.getDbMock.mockResolvedValue({ collections: dbCollections });
  return { cartoes, decks };
}

// ---------- mock de @/lib/supabaseClient ----------
type SupaTable = { rows: any[]; error: any | null };
const supaTables: Record<string, SupaTable> = {};
let upsertCalls: Array<{ table: string; rows: any[]; opts: any }> = [];

function mockSupabase() {
  mocked.getSupabaseWithTokenMock.mockResolvedValue({
    from: (table: string) => {
      if (!supaTables[table]) supaTables[table] = { rows: [], error: null };
      const t = supaTables[table];
      const base = {
        gte: () => queryObj,
        order: () => queryObj,
        range: async () => {
          const args = Array.from(arguments);
          const [de, ate] = args;
          const desde = t.rows
            .filter((r) => {
              const su = r.server_updated_at || r.updated_at || '';
              const ms = Date.parse(de);
              return Number.isNaN(ms) || Date.parse(su) >= ms;
            })
            .sort((a, b) => Date.parse(b.id) - Date.parse(a.id));
          return { data: [...desde], error: t.error };
        },
      };
      const queryObj = {
        ...base,
        upsert: async (rows: any[], opts: any) => {
          upsertCalls.push({ table, rows, opts });
          if (t.error) return { error: t.error };
          for (const r of rows) {
            const idx = t.rows.findIndex((x) => x.id === r.id);
            if (idx >= 0) t.rows[idx] = { ...t.rows[idx], ...r };
            else t.rows.push(r);
          }
          return { error: null };
        },
      };
      return {
        select: () => ({
          or: () => queryObj,
          eq: () => queryObj,
        }),
        upsert: queryObj.upsert,
        rpc: async () => ({ data: [], error: null }),
      };
    },
  });
}

import { sincronizarFlashcardsDecks } from './flashcardSync';
import {
  lerCursor,
  salvarCursor,
  salvarPushCursor,
  reenvioFeito,
  marcarReenvioFeito,
  limparCursoresDaConta,
} from './flashcardSync';

const USER = 'user_test';

describe('flashcardSync — cursores e flags de reenvio', () => {
  it('salva e lê cursor por tabela/usuário', () => {
    salvarCursor('flashcards', USER, '2027-01-01T00:00:00Z');
    expect(lerCursor('flashcards', USER)).toBe('2027-01-01T00:00:00Z');
    expect(lerCursor('decks', USER)).toBeNull();
  });

  it('reenvio roda uma vez por aparelho e conta; limpar remove a flag', async () => {
    expect(reenvioFeito(USER)).toBe(false);
    marcarReenvioFeito(USER);
    expect(reenvioFeito(USER)).toBe(true);
    limparCursoresDaConta(USER);
    expect(reenvioFeito(USER)).toBe(false);
  });
});

describe('flashcardSync — PUSH sem comparação no cliente', () => {
  beforeEach(() => {
    mockSupabase();
    // Pula o reenvio completo para isolar o pushTabela nestes testes.
    marcarReenvioFeito(USER);
    upsertCalls = [];
  });

  it('envia edição offline com updated_at recente (envio atrasado)', async () => {
    await setupDb([
      {
        id: 'c1',
        user_id: USER,
        front: 'Q',
        back: 'A',
        updated_at: '2027-01-02T10:00:00Z', // edição offline recente, enviada com atraso
        updatedAt: '2027-01-02T10:00:00Z',
      },
    ]);

    // push_cursor é anterior à edição: o doc deve ser enviado.
    salvarPushCursor('flashcards', USER, '2026-01-01T00:00:00Z');

    const { ok, erro } = await sincronizarFlashcardsDecks(USER);
    expect(ok).toBe(true);

    const pushFlash = upsertCalls.filter((c) => c.table === 'flashcards');
    expect(pushFlash.length).toBeGreaterThan(0);
    const enviado = pushFlash.flatMap((c) => c.rows);
    expect(encontrado(enviado, 'c1')).toBe(true);
    for (const r of enviado) {
      expect(r.updatedAt).toBeUndefined();
      expect(r.server_updated_at).toBeUndefined();
    }
  });

  it('usa defaultToNull:false, onConflict id e lotes de 200', async () => {
    const cartoes: any[] = [];
    for (let i = 0; i < 250; i++) {
      cartoes.push({
        id: `c${i}`,
        user_id: USER,
        front: `Q${i}`,
        back: `A${i}`,
        updated_at: '2027-01-02T00:00:00Z',
      });
    }
    await setupDb(cartoes);

    const { ok } = await sincronizarFlashcardsDecks(USER);
    expect(ok).toBe(true);

    const pushFlash = upsertCalls.filter((c) => c.table === 'flashcards');
    console.log('DEBUG upserts:', JSON.stringify(upsertCalls.map(c => ({ table: c.table, n: c.rows.length }))));
    expect(pushFlash.length).toBe(2);
    for (const c of pushFlash) {
      expect(c.opts.onConflict).toBe('id');
      expect(c.opts.defaultToNull).toBe(false);
      for (const r of c.rows) {
        expect(r.updatedAt).toBeUndefined();
        expect(r.server_updated_at).toBeUndefined();
        expect(Object.keys(r).sort()).toEqual(Object.keys(c.rows[0]).sort());
      }
    }
  });
});

describe('flashcardSync — formatos de data', () => {
  it('suporta formatos +00:00 e Z em Date.parse', () => {
    expect(Date.parse('2027-01-02T10:00:00+00:00')).toBe(
      Date.parse('2027-01-02T10:00:00Z')
    );
  });
});

function encontrado(rows: any[], id: string): boolean {
  return rows.some((r) => r.id === id);
}
