// src/services/aulaEstadoService.test.ts
// Garante a lógica que guarda "Estudei", favoritas e progresso do vídeo no Supabase:
//  - juntar navegador + Supabase (vale o mais recente; nada que só existe no navegador se perde);
//  - baixar todas as páginas do Supabase;
//  - enviar em lotes com upsert por (user_id, aula_id);
//  - datas das alterações e fila de envio guardadas no navegador.

import { describe, it, expect, vi, beforeEach } from 'vitest';

type Linha = Record<string, any>;
let linhasRemotas: Linha[] = [];
const upsert = vi.fn(async (_lote: Linha[], _opcoes: Linha) => ({ error: null as any }));
let erroNaBusca: any = null;
const intervalos: Array<[number, number]> = [];

vi.mock('@/lib/supabaseClient', () => ({
  getSupabaseWithToken: async () => ({
    from: (_tabela: string) => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            range: async (de: number, ate: number) => {
              intervalos.push([de, ate]);
              if (erroNaBusca) return { data: null, error: erroNaBusca };
              return { data: linhasRemotas.slice(de, ate + 1), error: null };
            },
          }),
        }),
      }),
      upsert,
    }),
  }),
}));

import {
  mesclarEstados, montarEstadosLocais, temConteudo,
  buscarEstadosRemotos, enviarEstados,
  lerMeta, gravarMeta, lerSujos, gravarSujos,
  type EstadoAula,
} from './aulaEstadoService';

const AGORA = '2026-12-16T12:00:00.000Z';
const ANTES = '2026-12-10T12:00:00.000Z';
const DEPOIS = '2026-12-15T12:00:00.000Z';

const est = (p: Partial<EstadoAula> = {}): EstadoAula => ({
  concluida: false, favorita: false, atual: 0, total: 0, updated_at: ANTES, ...p,
});

beforeEach(() => {
  linhasRemotas = []; erroNaBusca = null; intervalos.length = 0; upsert.mockClear();
  const memoria: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => (k in memoria ? memoria[k] : null),
    setItem: (k: string, v: string) => { memoria[k] = v; },
    removeItem: (k: string) => { delete memoria[k]; },
  };
});

describe('mesclarEstados', () => {
  it('só no Supabase: vem para o navegador (caso "limpei o navegador")', () => {
    const r = mesclarEstados({}, { a1: est({ concluida: true }) }, AGORA);
    expect(r.aplicarLocal).toEqual(['a1']);
    expect(r.enviar).toEqual([]);
    expect(r.estados.a1.concluida).toBe(true);
  });

  it('só no navegador: sobe para o Supabase (quem já marcou aulas não perde nada)', () => {
    const r = mesclarEstados({ a1: est({ concluida: true, updated_at: '' }) }, {}, AGORA);
    expect(r.enviar).toEqual(['a1']);
    expect(r.aplicarLocal).toEqual([]);
    expect(r.estados.a1.updated_at).toBe(AGORA); // dado antigo sem data recebe a data de agora
  });

  it('só no navegador e sem nada marcado: não cria linha inútil', () => {
    const r = mesclarEstados({ a1: est() }, {}, AGORA);
    expect(r.enviar).toEqual([]);
    expect(Object.keys(r.estados)).toEqual([]);
  });

  it('nos dois: o navegador mais novo vence e sobe', () => {
    const r = mesclarEstados({ a1: est({ concluida: false, updated_at: DEPOIS }) }, { a1: est({ concluida: true, updated_at: ANTES }) }, AGORA);
    expect(r.enviar).toEqual(['a1']);
    expect(r.estados.a1.concluida).toBe(false); // desmarcou depois → vale o desmarcado
  });

  it('nos dois: o Supabase mais novo vence e desce', () => {
    const r = mesclarEstados({ a1: est({ concluida: false, updated_at: ANTES }) }, { a1: est({ concluida: true, updated_at: DEPOIS }) }, AGORA);
    expect(r.aplicarLocal).toEqual(['a1']);
    expect(r.estados.a1.concluida).toBe(true);
  });

  it('dado antigo do navegador (sem data) perde para o Supabase', () => {
    const r = mesclarEstados({ a1: est({ concluida: false, updated_at: '' }) }, { a1: est({ concluida: true, updated_at: ANTES }) }, AGORA);
    expect(r.estados.a1.concluida).toBe(true);
    expect(r.aplicarLocal).toEqual(['a1']);
  });

  it('iguais: não envia nem aplica nada', () => {
    const r = mesclarEstados({ a1: est({ concluida: true }) }, { a1: est({ concluida: true }) }, AGORA);
    expect(r.enviar).toEqual([]);
    expect(r.aplicarLocal).toEqual([]);
  });

  it('cada aula é decidida sozinha', () => {
    const r = mesclarEstados(
      { a1: est({ concluida: true, updated_at: DEPOIS }), a2: est({ favorita: true, updated_at: ANTES }) },
      { a1: est({ concluida: false, updated_at: ANTES }), a2: est({ favorita: false, updated_at: DEPOIS }), a3: est({ concluida: true }) },
      AGORA,
    );
    expect(r.enviar).toEqual(['a1']);
    expect(r.aplicarLocal.sort()).toEqual(['a2', 'a3']);
  });
});

describe('montarEstadosLocais / temConteudo', () => {
  it('junta as 3 listas antigas e as datas', () => {
    const r = montarEstadosLocais(
      { a1: true }, { a2: true }, { a3: { current: 30, total: 600 } }, { a1: DEPOIS },
    );
    expect(r.a1).toEqual({ concluida: true, favorita: false, atual: 0, total: 0, updated_at: DEPOIS });
    expect(r.a2.favorita).toBe(true);
    expect(r.a2.updated_at).toBe('');
    expect(r.a3).toMatchObject({ atual: 30, total: 600 });
  });
  it('temConteudo', () => {
    expect(temConteudo(est())).toBe(false);
    expect(temConteudo(est({ concluida: true }))).toBe(true);
    expect(temConteudo(est({ total: 10 }))).toBe(true);
  });
});

describe('buscarEstadosRemotos', () => {
  it('baixa todas as páginas (mais de 1000 aulas)', async () => {
    linhasRemotas = Array.from({ length: 2500 }, (_, i) => ({
      aula_id: `id-${i}`, concluida: i % 2 === 0, favorita: false, tempo_atual: 5, tempo_total: 10, updated_at: ANTES,
    }));
    const r = await buscarEstadosRemotos('user_x');
    expect(Object.keys(r)).toHaveLength(2500);
    expect(intervalos).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    expect(r['id-0']).toEqual({ concluida: true, favorita: false, atual: 5, total: 10, updated_at: ANTES });
  });

  it('erro do Supabase vira exceção (o app trata e tenta depois)', async () => {
    erroNaBusca = { message: 'sem tabela' };
    await expect(buscarEstadosRemotos('user_x')).rejects.toBeTruthy();
  });
});

describe('enviarEstados', () => {
  it('envia com upsert por (user_id, aula_id) e converte os nomes das colunas', async () => {
    await enviarEstados('user_x', [{ id: 'a1', estado: est({ concluida: true, atual: 12, total: 100, updated_at: DEPOIS }) }]);
    expect(upsert).toHaveBeenCalledTimes(1);
    const [lote, opcoes] = upsert.mock.calls[0];
    expect(opcoes).toEqual({ onConflict: 'user_id,aula_id' });
    expect(lote[0]).toEqual({
      user_id: 'user_x', aula_id: 'a1', concluida: true, favorita: false,
      tempo_atual: 12, tempo_total: 100, updated_at: DEPOIS,
    });
  });

  it('divide em lotes de 200', async () => {
    const itens = Array.from({ length: 450 }, (_, i) => ({ id: `a${i}`, estado: est({ concluida: true }) }));
    await enviarEstados('user_x', itens);
    expect(upsert.mock.calls.map((c) => c[0].length)).toEqual([200, 200, 50]);
  });

  it('não chama o Supabase se não há nada para enviar', async () => {
    await enviarEstados('user_x', []);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('erro do Supabase vira exceção', async () => {
    upsert.mockResolvedValueOnce({ error: { message: 'negado' } });
    await expect(enviarEstados('user_x', [{ id: 'a1', estado: est() }])).rejects.toBeTruthy();
  });
});

describe('datas e fila de envio no navegador', () => {
  it('guarda e lê as datas por usuário', () => {
    gravarMeta('u1', { a1: DEPOIS });
    expect(lerMeta('u1')).toEqual({ a1: DEPOIS });
    expect(lerMeta('u2')).toEqual({});
  });
  it('fila sem repetidos e tolera lixo guardado', () => {
    gravarSujos('u1', ['a1', 'a1', 'a2']);
    expect(lerSujos('u1')).toEqual(['a1', 'a2']);
    localStorage.setItem('unavox_aulas_estado_sujos_u3', '{lixo');
    expect(lerSujos('u3')).toEqual([]);
    localStorage.setItem('unavox_aulas_estado_meta_u3', '[1,2]');
    expect(lerMeta('u3')).toEqual({});
  });
});
