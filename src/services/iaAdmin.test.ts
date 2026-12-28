import { describe, it, expect, vi } from 'vitest';
import { chamarAdmin } from './iaAdmin';

describe('iaAdmin service', () => {
  it('deve chamar a API com o token', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true })
    });
    global.fetch = mockFetch;

    const mockGetToken = vi.fn().mockResolvedValue('token-teste');
    
    const result = await chamarAdmin('estado', {}, mockGetToken);
    
    expect(result.success).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith('/api/ia-admin', expect.objectContaining({
      headers: expect.objectContaining({ 'Authorization': 'Bearer token-teste' })
    }));
  });

  it('deve lançar erro em 403', async () => {
    global.fetch = vi.fn().mockResolvedValue({ status: 403 });
    const mockGetToken = vi.fn().mockResolvedValue('token');
    
    await expect(chamarAdmin('estado', {}, mockGetToken)).rejects.toThrow('Acesso negado');
  });
});
