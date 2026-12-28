// Dados fictícios e IA falsa: nenhuma chamada de rede.
import { describe, expect, it, vi } from 'vitest';
import type { StudyNote } from '@/services/notas/tipos';
import { buscarComplementos, escolherRelacionadas } from './complementos';

const nota = (id: string, mudancas: Partial<StudyNote> = {}) =>
  ({ id, user_id: 'u1', texto: `anotação fictícia número ${id}`, conflito_de: null, is_deleted: false, ...mudancas }) as StudyNote;

const ok = () => vi.fn(async () => ({ tipo: 'ok' as const, dados: ['Qual é o mecanismo?'] }));

describe('complementos', () => {
  it('escolhe no máximo 5, só fichas vivas da mesma usuária', () => {
    const notas = [
      ...['b', 'c', 'd', 'e', 'f', 'g'].map((id) => nota(id)),
      nota('x', { user_id: 'u2' }),
      nota('y', { is_deleted: true }),
    ];
    const ids = ['x', 'y', 'a', 'b', 'b', 'c', 'd', 'e', 'f', 'g'];
    expect(escolherRelacionadas(nota('a'), notas, ids).map((n) => n.id)).toEqual(['b', 'c', 'd', 'e', 'f']);
  });

  it('sem aceite: nada é enviado', async () => {
    const pedir = ok();
    await buscarComplementos(nota('a'), [], () => [], pedir);
    expect(pedir).not.toHaveBeenCalled();
  });

  it('corta em 600 caracteres e não altera a ficha', async () => {
    const pedir = ok();
    const longa = nota('a', { texto: 'palavra '.repeat(200) });
    const antes = JSON.stringify(longa);
    const r = await buscarComplementos(longa, [longa], () => ['cloudflare'], pedir);
    expect(r).toEqual({ tipo: 'ok', itens: ['Qual é o mecanismo?'] });
    expect(pedir).toHaveBeenCalledWith(longa.texto.slice(0, 600), [longa.texto.slice(0, 600)], ['cloudflare']);
    expect(JSON.stringify(longa)).toBe(antes);
  });
});
