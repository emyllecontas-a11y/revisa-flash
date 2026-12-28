import { describe, expect, it } from 'vitest';
import type { StudyNote } from '@/services/notas/tipos';
import type { LinkSalvo } from './analise';
import { MAX_LINHAS, MAX_NOS, SEM_FILTROS, montarMapa, posicionar, type DadosDoMapa } from './mapa';

const ficha = (id: string, texto: string, extra: Partial<StudyNote> = {}): StudyNote => ({
  id, user_id: 'u1', texto, dia: '2026-01-01', ordem: 0, vinculos: [], vinculos_rejeitados: [], conflito_de: null,
  created_at: '2026-01-01', updated_at: '2026-01-01', server_updated_at: null, is_deleted: false,
  pendente: true, rev_local: 3, texto_ditado: null, origem: 'digitado', marcadores: [],
  duvida_resolvida_em: null, tarefa_prazo: null, tarefa_feita_em: null, erro_id: null, ...extra,
});

const link = (a: string, b: string, extra: Partial<LinkSalvo> = {}): LinkSalvo => ({
  id: `${a}-${b}-${extra.registro ?? 'sugestao'}`, user_id: 'u1', nota_a: a, nota_b: b, conceito: '',
  tipo: 'complementa', registro: 'sugestao', estado: 'sugerida', confianca: 0.9, hash_a: a, hash_b: b,
  created_at: '2026-01-01', updated_at: '2026-01-01', is_deleted: false, ...extra,
});

const dados = (notas: StudyNote[], links: LinkSalvo[] = []): DadosDoMapa => ({
  notas, links, analises: [], dicionario: [], hashes: new Map(notas.map((n) => [n.id, n.id])),
});

const par = [ficha('a', 'Alfa\ntexto um'), ficha('b', 'Beta\ntexto dois')];

describe('mapa', () => {
  it('corta em 60 nós e avisa', () => {
    const notas = Array.from({ length: 80 }, (_, i) => ficha(`n${i}`, `Ficha numero ${i}x`));
    const links = notas.slice(1).map((n) => link('n0', n.id));
    const mapa = montarMapa(dados(notas, links), 'u1', 'f:n0');
    expect(mapa.nos).toHaveLength(MAX_NOS);
    expect(mapa.cortou).toBe(true);
  });

  it('corta em 150 linhas e avisa', () => {
    const notas = Array.from({ length: 30 }, (_, i) => ficha(`n${i}`, `Ficha numero ${i}x`));
    const links = notas.flatMap((a, i) => notas.slice(i + 1).map((b) => link(a.id, b.id)));
    const mapa = montarMapa(dados(notas, links), 'u1', 'f:n0');
    expect(mapa.linhas).toHaveLength(MAX_LINHAS);
    expect(mapa.cortou).toBe(true);
  });

  it('gera as mesmas posições para a mesma entrada', () => {
    const ids = Array.from({ length: 45 }, (_, i) => `n${i}`);
    expect([...posicionar(ids)]).toEqual([...posicionar(ids)]);
  });

  it('filtra sugestões e tipo', () => {
    const d = dados(par, [link('a', 'b')]);
    expect(montarMapa(d, 'u1', 'f:a').linhas[0]?.sugestao).toBe(true);
    expect(montarMapa(d, 'u1', 'f:a', { ...SEM_FILTROS, sugestoes: false }).linhas).toHaveLength(0);
    expect(montarMapa(d, 'u1', 'f:a', { ...SEM_FILTROS, tipo: 'causa_de' }).linhas).toHaveLength(0);
  });

  it('não mostra ligação recusada, texto mudado nem cópia de conflito', () => {
    const recusada = link('a', 'b', { registro: 'decisao', estado: 'recusada' });
    expect(montarMapa(dados(par, [link('a', 'b'), recusada]), 'u1', 'f:a').linhas).toHaveLength(0);
    expect(montarMapa(dados(par, [link('a', 'b', { hash_b: 'antigo' })]), 'u1', 'f:a').linhas).toHaveLength(0);
    const conflito = [par[0]!, ficha('b', 'Beta', { conflito_de: 'a' })];
    expect(montarMapa(dados(conflito, [link('a', 'b')]), 'u1', 'f:a').nos).toHaveLength(1);
  });

  it('não mostra nada de outra conta', () => {
    expect(montarMapa(dados(par), 'u2', 'f:a').encontrado).toBe(false);
  });

  it('não altera nenhuma ficha', () => {
    const notas = par.map((n) => ({ ...n }));
    const antes = JSON.stringify(notas);
    notas.forEach((n) => Object.freeze(n));
    montarMapa(dados(notas, [link('a', 'b')]), 'u1', 'f:a');
    expect(JSON.stringify(notas)).toBe(antes);
  });
});
