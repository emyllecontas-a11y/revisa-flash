import { describe, it, expect } from 'vitest';
import { montarArvoreFiltro } from './montarArvoreFiltro';
import { getTaxonomia } from '@/services/taxonomiaService';

const l = (disciplina: string, materia = 'Geral', assunto = 'Geral', qtd = 1) => ({
  disciplina,
  materia,
  assunto,
  qtd,
});

describe('montarArvoreFiltro', () => {
  const tax = getTaxonomia();

  it('mostra só o que está no banco, com as quantidades somadas', () => {
    const a = montarArvoreFiltro(
      [l('SUS', 'A', 'x', 2), l('SUS', 'A', 'y', 3), l('Odontologia', 'B', 'z', 0)],
      tax
    );
    expect(a.map((d) => d.nome)).toEqual(['SUS']);
    expect(a[0].qtd).toBe(5);
    expect(a[0].filhos[0].filhos.map((s) => s.qtd)).toEqual([2, 3]);
  });

  it('disciplina nova aparece sozinha, mesmo fora da lista padrão', () => {
    const a = montarArvoreFiltro([l('Zoologia Nova'), l('SUS'), l('Matemática')], tax);
    expect(a.map((d) => d.nome)).toContain('Matemática');
    expect(a.at(-1)?.nome).toBe('Zoologia Nova');
  });

  it('ordena pela lista padrão ignorando acentos, maiúsculas e espaços', () => {
    const a = montarArvoreFiltro(
      [
        l('SUS', 'Assunto fora da lista'),
        l('SUS', 'LEI Nº 8.142/1990 '),
        l('SUS', 'Decreto nº 7.508/2011'),
      ],
      tax
    );
    expect(a[0].filhos.map((m) => m.nome)).toEqual([
      'Decreto nº 7.508/2011',
      'LEI Nº 8.142/1990 ', // nome do banco preservado para o filtro funcionar
      'Assunto fora da lista',
    ]);
  });

  it('sem questões, devolve árvore vazia', () => {
    expect(montarArvoreFiltro([], tax)).toEqual([]);
  });
});
