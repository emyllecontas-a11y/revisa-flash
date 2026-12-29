import { describe, expect, it } from 'vitest';
import { chaveCursor } from '@/services/notas/notasSync';
import { TABELAS_ZETTEL } from '@/services/notas/syncZettel';
import type { StudyNote } from '@/services/notas/tipos';
import { separarPorRefs } from './refs';
import { idRef, type RefSalva } from './tipos';

const nota = (id: string, extra: Partial<StudyNote> = {}) =>
  ({ id, user_id: 'u1', texto: id, is_deleted: false, conflito_de: null, erro_id: null, ...extra }) as unknown as StudyNote;
const ref = (notaId: string, estado: RefSalva['estado'], extra: Partial<RefSalva> = {}) =>
  ({
    id: `r-${notaId}`, user_id: 'u1', nota_id: notaId, ref_tipo: 'card', ref_id: 'c1',
    registro: 'decisao', estado, is_deleted: false, ...extra,
  }) as RefSalva;
const card = { tipo: 'card' as const, id: 'c1' };

describe('ligações com card, erro e questão', () => {
  it('aceita aparece como ligada e recusada não volta', () => {
    const notas = [nota('a'), nota('b'), nota('c')];
    const r = separarPorRefs('u1', card, notas, [ref('a', 'aceita'), ref('b', 'recusada')], notas);
    expect(r.ligadas.map((l) => l.nota.id)).toEqual(['a']);
    expect(r.sugestoes.map((n) => n.id)).toEqual(['c']);
  });

  it('ignora outra conta, outro card, desfeita e cópia de conflito', () => {
    const notas = [nota('a'), nota('b'), nota('c'), nota('d', { conflito_de: 'x' })];
    const refs = [
      ref('a', 'aceita', { user_id: 'u2' }),
      ref('b', 'aceita', { ref_id: 'c2' }),
      ref('c', 'aceita', { is_deleted: true }),
      ref('d', 'aceita'),
    ];
    expect(separarPorRefs('u1', card, [], refs, notas).ligadas).toEqual([]);
  });

  it('nota do Caderno de Erros já vem ligada e nada é alterado', () => {
    const notas = [nota('a', { erro_id: 'e1' })];
    const antes = structuredClone(notas);
    const r = separarPorRefs('u1', { tipo: 'erro', id: 'e1' }, notas, [], notas);
    expect(r.ligadas).toEqual([{ nota: notas[0], refId: null }]);
    expect(r.sugestoes).toEqual([]);
    expect(notas).toEqual(antes);
  });

  it('id é estável e cada tabela tem o próprio marcador', async () => {
    expect(await idRef('u1', 'a', card, 'decisao')).toBe(await idRef('u1', 'a', card, 'decisao'));
    expect(await idRef('u1', 'a', card, 'decisao')).toHaveLength(64);
    const chaves = ['study_notes', 'study_note_aliases', ...TABELAS_ZETTEL].map((t) => chaveCursor(t, 'u1'));
    expect(new Set(chaves).size).toBe(5);
  });
});
