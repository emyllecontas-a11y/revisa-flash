import { sugestaoConceitos } from '@/services/ia/sugestao';
import { vi, describe, it, expect, beforeEach } from 'vitest';

describe('Sugestões IA Off/Resiliente', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('Clerk', { session: { getToken: vi.fn().mockResolvedValue('token') } });
  });

  it('deve retornar lista vazia em caso de erro na rede', async () => {
    (fetch as any).mockRejectedValue(new Error('fail'));
    const res = await sugestaoConceitos({ texto: 'teste' });
    expect(res).toEqual([]);
  });

  it('deve retornar lista vazia em caso de erro 500 do servidor', async () => {
    (fetch as any).mockResolvedValue({ ok: false, status: 500 });
    const res = await sugestaoConceitos({ texto: 'teste' });
    expect(res).toEqual([]);
  });
});
