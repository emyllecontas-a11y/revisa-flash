import { describe, it, expect } from 'vitest';
import { normalizarTitulo, extrairTituloNota, derivarConexoes, detectarDuplicatas } from './zettelkasten';

describe('zettelkasten utils', () => {
  it('normaliza títulos removendo acentos, pontuação e caixa', () => {
    expect(normalizarTitulo('Fisiologia Renal & Diurese!')).toBe('fisiologia renal diurese');
  });

  it('extrai título da primeira linha', () => {
    expect(extrairTituloNota('# Insuficiência Renal\nConteúdo aqui', '123')).toBe('Insuficiência Renal');
    expect(extrairTituloNota('   ', '12345678')).toBe('Nota 123456');
  });

  it('deriva wikilinks e menções corretamente', () => {
    const notas = [
      { id: '1', texto: '# Nota A\nFalando sobre [[Nota B]] e também sobre Insuficiência Cardíaca.' },
      { id: '2', texto: '# Nota B\nConteúdo da nota B.' },
      { id: '3', texto: '# Insuficiência Cardíaca\nDoença grave.' },
    ];

    const vizA = derivarConexoes(notas[0], notas);
    expect(vizA.saida).toHaveLength(2);
    expect(vizA.saida.map((s) => s.titulo)).toContain('Nota B');
    expect(vizA.saida.map((s) => s.titulo)).toContain('Insuficiência Cardíaca');

    const vizB = derivarConexoes(notas[1], notas);
    expect(vizB.entrada).toHaveLength(1);
    expect(vizB.entrada[0].titulo).toBe('Nota A');
  });

  it('identifica ligação quebrada visualmente sem erro', () => {
    const notas = [
      { id: '1', texto: 'Texto com [[Nota Inexistente]]' },
    ];
    const viz = derivarConexoes(notas[0], notas);
    expect(viz.saida).toHaveLength(0);
    expect(viz.quebradas).toContain('Nota Inexistente');
  });

  it('detecta duplicatas por normalização e similaridade', () => {
    const notas = [
      { id: '1', texto: 'Farmacologia básica dos betabloqueadores e suas indicações clínicas na hipertensão arterial.' },
      { id: '2', texto: 'Farmacologia basica dos betabloqueadores e suas indicacoes clinicas na hipertensao arterial.' },
      { id: '3', texto: 'Farmacologia dos betabloqueadores e tratamento da hipertensão arterial sistêmica.' },
      { id: '4', texto: 'Assunto totalmente diferente sobre anatomia do coração.' },
    ];

    const dups1 = detectarDuplicatas(notas[0], notas);
    expect(dups1.length).toBeGreaterThanOrEqual(1);
    expect(dups1[0].status).toBe('identica');
    expect(dups1[0].notaId).toBe('2');
  });
});
