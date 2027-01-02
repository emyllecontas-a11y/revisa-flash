// src/lib/arquivosSync.test.ts
// RxDB real em memória; Supabase falso.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createRxDatabase } from 'rxdb';
import { getRxStorageMemory } from 'rxdb/plugins/storage-memory';
import { aplicarArquivos } from './arquivosSync';

const h = vi.hoisted(() => ({ db: null as any, linhas: [] as any[] }));

vi.mock('./db', () => ({ getDb: async () => h.db }));
vi.mock('./supabaseClient', () => ({
  getSupabaseWithToken: async () => ({
    rpc: async () => ({ data: 'eu', error: null }),
    from: () => {
      const q: any = {
        select: () => q,
        neq: () => q,
        order: () => q,
        range: async () => ({ data: h.linhas, error: null }),
      };
      return q;
    },
  }),
}));

const texto = { type: 'string' };
const schema = {
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string', maxLength: 100 },
    user_id: texto,
    nome: texto,
    url: texto,
    created_at: texto,
    updated_at: texto,
  },
  required: ['id'],
} as const;

const arquivo = (id: string, url: string, user_id = 'eu') => ({
  id,
  user_id,
  nome: `${id}.pdf`,
  url,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
});

let colecao: any;
let banco: any;

beforeEach(async () => {
  banco = await createRxDatabase({
    name: `arquivos${Math.random().toString(36).slice(2)}`,
    storage: getRxStorageMemory(),
  });
  await banco.addCollections({ files: { schema } });
  colecao = banco.collections.files;
  h.db = banco;
});

afterEach(async () => {
  await banco.destroy();
});

const ler = async (id: string) => (await colecao.findOne(id).exec())?.toJSON();

describe('endereço dos arquivos', () => {
  it('atualiza o endereço antigo guardado no aparelho e não duplica', async () => {
    await colecao.insert(arquivo('a', 'https://antigo/a.pdf'));
    const r = await aplicarArquivos(colecao, [arquivo('a', 'https://novo/a.pdf'), arquivo('b', 'https://novo/b.pdf')]);

    expect(r).toEqual({ novos: 1, atualizados: 1 });
    expect((await ler('a')).url).toBe('https://novo/a.pdf');
    expect((await ler('a')).nome).toBe('a.pdf');
    expect(await colecao.count().exec()).toBe(2);
  });

  it('não muda nada quando o endereço é igual ou vem vazio, e não apaga', async () => {
    await colecao.insert(arquivo('a', 'https://novo/a.pdf'));
    await colecao.insert(arquivo('so-local', 'https://novo/c.pdf'));
    const r = await aplicarArquivos(colecao, [arquivo('a', '')]);

    expect(r).toEqual({ novos: 0, atualizados: 0 });
    expect((await ler('a')).url).toBe('https://novo/a.pdf');
    expect(await colecao.count().exec()).toBe(2);
  });

  it('arquivo compartilhado recebe o endereço novo mesmo sem mudar a data', async () => {
    const { syncSharedContent } = await import('./sharedSync');
    await colecao.insert(arquivo('s', 'https://antigo/s.pdf', 'amiga'));
    h.linhas = [arquivo('s', 'https://novo/s.pdf', 'amiga')];

    await syncSharedContent('eu', true);

    expect((await ler('s')).url).toBe('https://novo/s.pdf');
  });
});
