// Garante as regras de juntar aparelho + Supabase para favoritas e tamanho da letra.
import { describe, it, expect } from 'vitest';
import { mesclarEscala, mesclarFavoritas, type QuestaoFavorita } from './mesclarQuestoes';

const ANTES = '2026-12-10T12:00:00.000Z';
const DEPOIS = '2026-12-15T12:00:00.000Z';
const AGORA = '2026-12-17T12:00:00.000Z';

const fav = (p: Partial<QuestaoFavorita> = {}): QuestaoFavorita => ({
  id: 'banco:1', resumo: 'texto', area: null, instituicao: null, ano: null,
  em: ANTES, atualizadoEm: ANTES, removida: false, ...p,
});

describe('mesclarFavoritas', () => {
  it('só no Supabase: vem para o aparelho', () => {
    const r = mesclarFavoritas([], [fav()]);
    expect(r.aplicarLocal.map((f) => f.id)).toEqual(['banco:1']);
    expect(r.enviar).toEqual([]);
  });

  it('só no aparelho: sobe para o Supabase (nada que só existe aqui se perde)', () => {
    const r = mesclarFavoritas([fav()], []);
    expect(r.enviar.map((f) => f.id)).toEqual(['banco:1']);
    expect(r.aplicarLocal).toEqual([]);
  });

  it('removida que nunca subiu não precisa subir', () => {
    const r = mesclarFavoritas([fav({ removida: true })], []);
    expect(r.enviar).toEqual([]);
    expect(r.final).toHaveLength(1);
  });

  it('aparelho mais recente vence (desfavoritou aqui -> sobe a remoção)', () => {
    const r = mesclarFavoritas([fav({ removida: true, atualizadoEm: DEPOIS })], [fav()]);
    expect(r.enviar).toHaveLength(1);
    expect(r.enviar[0].removida).toBe(true);
    expect(r.aplicarLocal).toEqual([]);
  });

  it('Supabase mais recente vence (desfavoritou em outro aparelho -> some aqui)', () => {
    const r = mesclarFavoritas([fav()], [fav({ removida: true, atualizadoEm: DEPOIS })]);
    expect(r.aplicarLocal).toHaveLength(1);
    expect(r.aplicarLocal[0].removida).toBe(true);
    expect(r.enviar).toEqual([]);
  });

  it('iguais: não faz nada', () => {
    const r = mesclarFavoritas([fav()], [fav()]);
    expect(r.aplicarLocal).toEqual([]);
    expect(r.enviar).toEqual([]);
  });

  it('empate de data com conteúdo diferente: Supabase vence', () => {
    const r = mesclarFavoritas([fav({ removida: true })], [fav()]);
    expect(r.aplicarLocal).toHaveLength(1);
    expect(r.aplicarLocal[0].removida).toBe(false);
    expect(r.enviar).toEqual([]);
  });

  it('vários itens misturados', () => {
    const r = mesclarFavoritas(
      [fav({ id: 'a' }), fav({ id: 'b', atualizadoEm: DEPOIS })],
      [fav({ id: 'b' }), fav({ id: 'c' })],
    );
    expect(r.enviar.map((f) => f.id).sort()).toEqual(['a', 'b']);
    expect(r.aplicarLocal.map((f) => f.id)).toEqual(['c']);
    expect(r.final).toHaveLength(3);
  });
});

describe('mesclarEscala', () => {
  it('sem Supabase e sem ter mexido: nada', () => {
    const r = mesclarEscala({ valor: 1, em: '' }, null, 1, AGORA);
    expect(r.acao).toBe('nada');
  });

  it('sem Supabase e já mexeu aqui: envia', () => {
    const r = mesclarEscala({ valor: 1.3, em: ANTES }, null, 1, AGORA);
    expect(r.acao).toBe('enviar');
    expect(r.escala.valor).toBe(1.3);
  });

  it('valor antigo sem data, fora do padrão: envia com a data de agora', () => {
    const r = mesclarEscala({ valor: 1.3, em: '' }, null, 1, AGORA);
    expect(r.acao).toBe('enviar');
    expect(r.escala.em).toBe(AGORA);
  });

  it('aparelho mais recente: envia', () => {
    const r = mesclarEscala({ valor: 1.4, em: DEPOIS }, { valor: 1.1, em: ANTES }, 1, AGORA);
    expect(r.acao).toBe('enviar');
    expect(r.escala.valor).toBe(1.4);
  });

  it('Supabase mais recente: aplica no aparelho', () => {
    const r = mesclarEscala({ valor: 1.1, em: ANTES }, { valor: 1.5, em: DEPOIS }, 1, AGORA);
    expect(r.acao).toBe('aplicar');
    expect(r.escala.valor).toBe(1.5);
  });

  it('dado antigo sem data perde para o Supabase', () => {
    const r = mesclarEscala({ valor: 1.3, em: '' }, { valor: 1, em: ANTES }, 1, AGORA);
    expect(r.acao).toBe('aplicar');
    expect(r.escala.valor).toBe(1);
  });

  it('iguais: nada', () => {
    const r = mesclarEscala({ valor: 1.2, em: ANTES }, { valor: 1.2, em: ANTES }, 1, AGORA);
    expect(r.acao).toBe('nada');
  });
});
