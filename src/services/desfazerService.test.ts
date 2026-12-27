import { describe, it, expect, vi, beforeEach } from 'vitest';
import { comDesfazer, desfazer, type Alvo } from './desfazerService';
import { getDb } from '@/lib/db';

vi.mock('@/lib/db', () => ({ getDb: vi.fn() }));
vi.mock('./revisaoService', () => ({ enviar: vi.fn() }));

const linhas = new Map<string, any>();
const doc = (id: string) => ({
  toJSON: () => ({ ...linhas.get(id) }),
  patch: async (m: any) => { linhas.set(id, { ...linhas.get(id), ...m }); },
  remove: async () => { linhas.delete(id); },
});
const revisoes = {
  find: ({ selector }: any) => ({
    exec: async () => [...linhas.values()].filter((l) => Object.entries(selector).every(([k, v]) => l[k] === v)).map((l) => doc(l.id)),
  }),
  upsert: async (l: any) => { linhas.set(l.id, l); },
};
const alvos: Alvo[] = [{ tabela: 'revisoes', selector: { topico_id: 't' } }];
const concluir = () => comDesfazer('rev:a', 'A', alvos, async () => {
  linhas.set('a', { ...linhas.get('a'), completedAt: 'agora' });
  linhas.set('b', { id: 'b', topico_id: 't', completedAt: null });
});

beforeEach(() => {
  const guardado = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => guardado.set(k, v),
  });
  vi.mocked(getDb).mockResolvedValue({ revisoes } as never);
  linhas.clear();
  linhas.set('a', { id: 'a', topico_id: 't', completedAt: null });
});

describe('desfazer', () => {
  it('reabre a revisão e marca como excluída a que foi criada', async () => {
    await concluir();
    expect(await desfazer('rev:a')).toBe('ok');
    expect(linhas.get('b').isDeleted).toBe(true);
    expect(linhas.get('a').completedAt).toBeNull();
  });
  it('não mexe em nada se houve mudança depois', async () => {
    await concluir();
    linhas.set('b', { ...linhas.get('b'), completedAt: 'depois' });
    expect(await desfazer('rev:a')).toBe('mudou');
    expect(linhas.get('a').completedAt).toBe('agora');
  });
});
