import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { supabase } from './supabaseClient';

const chamadas: Headers[] = [];

beforeEach(() => {
  chamadas.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (_url: unknown, init?: RequestInit) => {
    chamadas.push(new Headers(init?.headers));
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('cliente base do Supabase', () => {
  it('com sessão, envia o token do login', async () => {
    vi.stubGlobal('window', { Clerk: { session: { getToken: async () => 'token-do-login' } } });
    await supabase.from('profiles').select('id');
    expect(chamadas[0].get('Authorization')).toBe('Bearer token-do-login');
  });

  it('sem sessão, segue como visitante', async () => {
    vi.stubGlobal('window', {});
    await supabase.from('profiles').select('id');
    expect(chamadas[0].get('Authorization')).not.toContain('token-do-login');
    expect(chamadas[0].get('apikey')).toBeTruthy();
  });
});
