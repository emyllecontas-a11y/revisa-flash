import { describe, expect, it } from 'vitest';
import { ehMotivoDeErro, notasParecidas } from './intencoesV3';

const notas = [
  { id: 'a', texto: 'Hipertensão\nanotação fictícia', conflito_de: null },
  { id: 'b', texto: 'Aula de hoje\nfalamos de hipertensao no fim', conflito_de: null },
  { id: 'c', texto: 'Fluorose\noutro assunto', conflito_de: null },
  { id: 'd', texto: 'Hipertensão\ncópia', conflito_de: 'a' },
];

describe('V3 do assistente', () => {
  it('só trata como motivo do erro quando "errei" abre a frase', () => {
    expect(ehMotivoDeErro('Errei porque confundi os conceitos')).toBe(true);
    expect(ehMotivoDeErro('errei')).toBe(false);
    expect(ehMotivoDeErro('anote que errei a questão')).toBe(false);
    expect(ehMotivoDeErro('dúvida sobre fluorose')).toBe(false);
  });

  it('acha notas do mesmo assunto, sem cópia de conflito', () => {
    expect(notasParecidas('hipertensao', notas).map((n) => [n.id, n.status])).toEqual([
      ['a', 'identica'],
      ['b', 'parecida'],
    ]);
  });

  it('não inventa parecida', () => {
    expect(notasParecidas('periodontite', notas)).toEqual([]);
    expect(notasParecidas('', notas)).toEqual([]);
  });

  it('não altera as notas', () => {
    const antes = JSON.stringify(notas);
    notasParecidas('hipertensão', notas);
    expect(JSON.stringify(notas)).toBe(antes);
  });
});
