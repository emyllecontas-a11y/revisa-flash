import { beforeEach, describe, expect, it, vi } from 'vitest';

let nota = { texto: '', marcadores: [] as string[], duvida_resolvida_em: null };
vi.mock('@/services/notas/notasRepositorio', () => ({
  lerNota: async () => ({ ...nota }),
  alterarNota: async (_u: string, _i: string, m: (n: typeof nota) => Partial<typeof nota>) => {
    nota = { ...nota, ...m(nota) };
  },
}));

import { anexarTexto, marcarDuvida } from './acoesRicas';

describe('ações do assistente estendido', () => {
  beforeEach(() => {
    nota = { texto: 'Texto original.  ', marcadores: [], duvida_resolvida_em: null };
  });

  it('anexa sem mexer no texto anterior e permite desfazer', async () => {
    const desfazer = await anexarTexto('u', 'n', 'Novo trecho');
    expect(nota.texto).toBe('Texto original.  \nNovo trecho');
    await desfazer();
    expect(nota.texto).toBe('Texto original.  ');
  });

  it('marca dúvida uma vez só', async () => {
    await marcarDuvida('u', 'n');
    await marcarDuvida('u', 'n');
    expect(nota.marcadores).toEqual(['duvida']);
    expect(nota.texto).toBe('Texto original.  ');
  });
});
