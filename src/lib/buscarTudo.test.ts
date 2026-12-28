import { describe, expect, it } from 'vitest';
import { buscarTudo } from './buscarTudo';

const consulta = (total: number, falhaEm = -1) => () => ({
  order() {
    return this;
  },
  range(de: number, ate: number) {
    if (de === falhaEm) return Promise.resolve({ data: null, error: { message: 'x' } });
    const data = Array.from({ length: total }, (_, i) => ({ id: i })).slice(de, ate + 1);
    return Promise.resolve({ data, error: null });
  },
});

describe('buscarTudo', () => {
  it.each([0, 999, 1000, 2103])('traz as %i linhas', async (total) => {
    const { data } = await buscarTudo(consulta(total));
    expect(data).toHaveLength(total);
    expect(new Set(data!.map((l) => l.id)).size).toBe(total);
  });
  it('erro numa página não devolve lista pela metade', async () => {
    expect((await buscarTudo(consulta(2103, 1000))).data).toBeNull();
  });
});
