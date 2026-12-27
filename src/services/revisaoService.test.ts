import { describe, it, expect, vi } from 'vitest';
import { concluirRevisaoTopico } from './revisaoService';
import { getDb } from '@/lib/db';
import { enqueueOperation } from '@/services/queueService';

vi.mock('@/lib/db', () => ({ getDb: vi.fn() }));
vi.mock('@/services/queueService', () => ({ enqueueOperation: vi.fn() }));
// Sem conexão: tudo o que seria enviado vai para a fila, e o teste consegue conferir.
vi.mock('@/lib/supabaseClient', () => ({
  getSupabaseWithToken: vi.fn().mockRejectedValue(new Error('sem rede')),
}));

const linhas = new Map<string, any>();
const doc = (id: string) => {
  const patch = async (m: any) => { linhas.set(id, { ...linhas.get(id), ...m }); };
  return { id, toJSON: () => ({ ...linhas.get(id) }), patch, incrementalPatch: patch };
};
const casa = (l: any, selector: any) =>
  Object.entries(selector).every(([k, v]: [string, any]) =>
    v && typeof v === 'object' ? l[k] !== v.$ne : l[k] === v);
const revisoes = {
  findOne: ({ selector }: any) => ({ exec: async () => (linhas.has(selector.id) ? doc(selector.id) : null) }),
  find: ({ selector }: any) => ({
    exec: async () => [...linhas.values()].filter((l) => casa(l, selector)).map((l) => doc(l.id)),
  }),
  insert: async (l: any) => { linhas.set(l.id, l); },
};

describe('concluirRevisaoTopico', () => {
  it('marca a revisão repetida como excluída em vez de apagar', async () => {
    const base = { user_id: 'u', topico_id: 't', review_level: 1, completedAt: null };
    linhas.set('a', { ...base, id: 'a' });
    linhas.set('b', { ...base, id: 'b' });
    vi.mocked(getDb).mockResolvedValue({ revisoes, topics: { findOne: () => ({ exec: async () => null }) } } as never);

    await concluirRevisaoTopico('a', 'u');

    expect(linhas.get('b').isDeleted).toBe(true);
    expect(enqueueOperation).toHaveBeenCalledWith('update', 'revisoes', expect.objectContaining({ id: 'b', isDeleted: true }));
    expect(vi.mocked(enqueueOperation).mock.calls.some(([tipo]) => tipo === 'delete')).toBe(false);
    // Uma revisão excluída não pode ser concluída de novo.
    expect(await concluirRevisaoTopico('b', 'u')).toBeNull();
  });
});
