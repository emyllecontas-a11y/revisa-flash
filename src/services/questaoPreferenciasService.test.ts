// Garante a sincronização com o Supabase (simulado): baixa, junta, aplica no aparelho e envia o que falta.
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Linha = Record<string, any>;
let favoritasRemotas: Linha[] = [];
let preferenciaRemota: Linha | null = null;
const upserts: Array<{ tabela: string; dados: any; opcoes: any }> = [];
let mem: Record<string, string> = {};

vi.mock('@/lib/supabaseClient', () => ({
  getSupabaseWithToken: async () => ({
    from: (tabela: string) => ({
      select: () => ({
        eq: () => ({
          order: () => ({ range: async (de: number, ate: number) => ({ data: favoritasRemotas.slice(de, ate + 1), error: null }) }),
          maybeSingle: async () => ({ data: preferenciaRemota, error: null }),
        }),
      }),
      upsert: async (dados: any, opcoes: any) => { upserts.push({ tabela, dados, opcoes }); return { error: null }; },
    }),
  }),
}));

async function preparar() {
  vi.resetModules();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => (k in mem ? mem[k] : null),
      setItem: (k: string, v: string) => { mem[k] = String(v); },
      removeItem: (k: string) => { delete mem[k]; },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  });
  const store = await import('@/lib/preferenciasQuestao');
  const servico = await import('./questaoPreferenciasService');
  store.definirUsuarioQuestoes('u1');
  return { store, servico };
}

beforeEach(() => { favoritasRemotas = []; preferenciaRemota = null; upserts.length = 0; mem = {}; });

describe('sincronizarQuestoes', () => {
  it('traz do Supabase o que não existe no aparelho (favorita e letra)', async () => {
    favoritasRemotas = [{ item_id: 'banco:9', resumo: 'remota', area: 'Penal', instituicao: 'FGV', ano: '2023', removida: false, created_at: '2026-12-10T00:00:00.000Z', updated_at: '2026-12-10T00:00:00.000Z' }];
    preferenciaRemota = { escala_fonte: 1.4, updated_at: '2026-12-10T00:00:00.000Z' };
    const { store, servico } = await preparar();
    await servico.sincronizarQuestoes('u1');
    expect(store.lerFavoritas().map((f) => f.id)).toEqual(['banco:9']);
    expect(store.lerFavoritas()[0].instituicao).toBe('FGV');
    expect(store.lerEscalaFonte()).toBe(1.4);
    expect(upserts).toHaveLength(0);
  });

  it('envia ao Supabase o que só existe no aparelho (upsert por user_id,item_id)', async () => {
    const { store, servico } = await preparar();
    store.alternarFavorita({ id: 'lista:5', resumo: 'local', area: null, instituicao: null, ano: 2024 });
    store.aumentarFonte();
    await servico.sincronizarQuestoes('u1');
    const fav = upserts.find((u) => u.tabela === 'questao_favorita')!;
    expect(fav.opcoes).toEqual({ onConflict: 'user_id,item_id' });
    expect(fav.dados[0]).toMatchObject({ user_id: 'u1', item_id: 'lista:5', removida: false, ano: '2024' });
    const pref = upserts.find((u) => u.tabela === 'questao_preferencia')!;
    expect(pref.opcoes).toEqual({ onConflict: 'user_id' });
    expect(pref.dados).toMatchObject({ user_id: 'u1', escala_fonte: 1.1 });
  });

  it('desfavoritar no aparelho sobe como removida = true', async () => {
    favoritasRemotas = [{ item_id: 'banco:1', resumo: 'x', area: null, instituicao: null, ano: null, removida: false, created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z' }];
    const { store, servico } = await preparar();
    await servico.sincronizarQuestoes('u1');
    expect(store.ehFavorita('banco:1')).toBe(true);
    store.removerFavorita('banco:1');
    upserts.length = 0;
    await servico.sincronizarQuestoes('u1');
    expect(upserts[0].dados[0]).toMatchObject({ item_id: 'banco:1', removida: true });
  });

  it('remoção feita em outro aparelho faz a favorita sumir aqui', async () => {
    const { store, servico } = await preparar();
    store.alternarFavorita({ id: 'banco:2', resumo: 'x', area: null, instituicao: null, ano: null });
    await servico.sincronizarQuestoes('u1');
    favoritasRemotas = [{ item_id: 'banco:2', resumo: 'x', area: null, instituicao: null, ano: null, removida: true, created_at: '2026-12-01T00:00:00.000Z', updated_at: '2099-01-01T00:00:00.000Z' }];
    await servico.sincronizarQuestoes('u1');
    expect(store.ehFavorita('banco:2')).toBe(false);
  });

  it('segunda rodada sem mudanças não reenvia nada', async () => {
    const { store, servico } = await preparar();
    store.alternarFavorita({ id: 'banco:3', resumo: 'x', area: null, instituicao: null, ano: null });
    await servico.sincronizarQuestoes('u1');
    // simula o Supabase já tendo o que foi enviado
    const enviado = upserts.find((u) => u.tabela === 'questao_favorita')!.dados[0];
    favoritasRemotas = [{ item_id: enviado.item_id, resumo: enviado.resumo, area: enviado.area, instituicao: enviado.instituicao, ano: enviado.ano, removida: enviado.removida, created_at: enviado.created_at, updated_at: enviado.updated_at }];
    upserts.length = 0;
    await servico.sincronizarQuestoes('u1');
    expect(upserts.filter((u) => u.tabela === 'questao_favorita')).toHaveLength(0);
  });

  it('não mistura contas: se o usuário trocar durante a busca, descarta', async () => {
    favoritasRemotas = [{ item_id: 'banco:9', resumo: 'da conta 1', area: null, instituicao: null, ano: null, removida: false, created_at: '2026-12-10T00:00:00.000Z', updated_at: '2026-12-10T00:00:00.000Z' }];
    const { store, servico } = await preparar();
    const p = servico.sincronizarQuestoes('u1');
    store.definirUsuarioQuestoes('u2');
    await p;
    expect(store.lerFavoritas()).toHaveLength(0);
  });
});
