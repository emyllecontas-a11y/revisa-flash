import { describe, expect, it } from 'vitest';
import { ligacoesVisiveis, NAO_REPETIDA, type LinkSalvo } from './analise';
import { juntarRepetidas, temDiferencaImportante } from './repetidas';

const link = (m: Partial<LinkSalvo>): LinkSalvo => ({
  id: '1', user_id: 'u1', nota_a: 'a', nota_b: 'b', conceito: '', tipo: 'possivel_duplicata', registro: 'sugestao',
  estado: 'sugerida', confianca: 0.9, hash_a: 'ha', hash_b: 'hb', created_at: '1', updated_at: '1',
  is_deleted: false, ...m,
});
const hashes = new Map([['a', 'ha'], ['b', 'hb']]);
const a = { id: 'a', texto: 'O néfron é a unidade funcional do rim' };
const b = { id: 'b', texto: 'A menor parte que faz o rim trabalhar se chama néfron' };
const naoRepetida = link({ id: '2', tipo: NAO_REPETIDA, registro: 'decisao', estado: 'recusada' });

describe('repetidas', () => {
  it('mostra a apontada pela IA', () => {
    expect(juntarRepetidas(a, [a, b], [link({})], hashes)).toMatchObject([{ outraId: 'b', origem: 'ia' }]);
  });

  it('"Não é repetida" some com ela e mantém as outras ligações do par', () => {
    const complementa = link({ id: '3', tipo: 'complementa', registro: 'decisao', estado: 'aceita' });
    expect(juntarRepetidas(a, [a, b], [link({}), naoRepetida], hashes)).toEqual([]);
    expect(ligacoesVisiveis('a', [complementa, naoRepetida], hashes)).toMatchObject([{ tipo: 'complementa' }]);
  });

  it('avisa quando muda negação ou número', () => {
    expect(temDiferencaImportante('aumenta a pressão', 'não aumenta a pressão')).toBe(true);
    expect(temDiferencaImportante('dose 10', 'dose 20')).toBe(true);
    expect(temDiferencaImportante('o rim filtra', 'o rim faz filtração')).toBe(false);
  });
});
