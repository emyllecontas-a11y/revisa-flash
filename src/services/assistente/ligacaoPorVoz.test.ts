// Dados fictícios. Só funções puras.
import { describe, expect, it } from 'vitest';
import type { StudyNote } from '@/services/notas/tipos';
import { candidatasParaLigar, montarLigacao } from './ligacaoPorVoz';

const nota = (id: string, texto: string): StudyNote => ({
  id, user_id: 'u', dia: '2026-12-28', ordem: 1, texto, texto_ditado: null, origem: 'digitado', marcadores: [],
  duvida_resolvida_em: null, tarefa_prazo: null, tarefa_feita_em: null, erro_id: null, vinculos: [],
  vinculos_rejeitados: [], conflito_de: null, created_at: 'c', updated_at: 'u', server_updated_at: null,
  is_deleted: false, pendente: true, rev_local: 1,
});

const fichas = [nota('a', 'Aula de hoje'), nota('b', 'Fluorose\ntexto'), nota('c', 'Outro assunto')];
const hashes = new Map([['a', 'ha'], ['b', 'hb'], ['c', 'hc']]);
const base = { origemId: 'a', termo: 'fluorose', fichas, analises: [], links: [], hashes };
const link = (registro: 'sugestao' | 'decisao') => ({
  id: 'l', user_id: 'u', nota_a: 'b', nota_b: 'a', conceito: '', tipo: 'complementa', registro,
  estado: registro === 'decisao' ? ('aceita' as const) : ('sugerida' as const), confianca: 0.9,
  hash_a: 'hb', hash_b: 'ha', created_at: 'c', updated_at: 'u', is_deleted: false,
});

describe('ligar notas por voz', () => {
  it('acha a nota citada e nunca a própria', () => {
    expect(candidatasParaLigar(base).map((c) => c.id)).toEqual(['b']);
  });

  it('não oferece o que já está ligado', () => {
    expect(candidatasParaLigar({ ...base, links: [link('decisao')] })).toEqual([]);
  });

  it('mantém o sentido da sugestão só quando o tipo é mantido', () => {
    const [c] = candidatasParaLigar({ ...base, links: [link('sugestao')] });
    expect(montarLigacao('u', 'a', c!, 'complementa').nota_a).toBe('b');
    expect(montarLigacao('u', 'a', c!, 'causa_de').nota_a).toBe('a');
  });

  it('sem nota atual não sugere nada', () => {
    expect(candidatasParaLigar({ ...base, origemId: '' })).toEqual([]);
  });
});
