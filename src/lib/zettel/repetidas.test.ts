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

describe('repetidas sem IA', () => {
  const comparar = (x: string, y: string) =>
    juntarRepetidas({ id: 'a', texto: x }, [{ id: 'a', texto: x }, { id: 'b', texto: y }], [], new Map());

  it('idêntica ignora acento, caixa e pontuação, mesmo em texto curto', () => {
    expect(comparar('Néfron: unidade do rim.', 'nefron unidade do rim')).toMatchObject([
      { origem: 'identica', haDiferenca: false },
    ]);
  });

  it('letra grega e seta não viram texto idêntico', () => {
    expect(comparar('receptor α', 'receptor β')).toEqual([]);
    expect(comparar('renina ↑', 'renina ↓')).toEqual([]);
  });

  it('com menos de 6 palavras, só a idêntica', () => {
    expect(comparar('o rim filtra o sangue', 'o rim filtra o sangue bem')).toEqual([]);
  });

  it('marca como parecida a partir de 0,8 de trincas', () => {
    const frase = 'o néfron é a unidade funcional do rim';
    expect(comparar(frase, `${frase} humano`)).toMatchObject([{ origem: 'parecida' }]);
  });

  it('não marca quando só as palavras coincidem', () => {
    expect(comparar('o rim filtra o sangue e produz urina', 'o rim produz urina e filtra o sangue')).toEqual([]);
  });

  it('não trata negação como idêntica e avisa a diferença', () => {
    expect(comparar('aumenta a pressão', 'não aumenta a pressão')).toEqual([]);
    const inicio = 'quando a pressão cai o rim libera renina que converte o angiotensinogênio em '
      + 'angiotensina um e depois a enzima conversora forma angiotensina dois que contrai os vasos e';
    expect(comparar(`${inicio} aumenta a resistência`, `${inicio} não aumenta a resistência`)).toMatchObject([
      { origem: 'parecida', haDiferenca: true },
    ]);
  });
});
