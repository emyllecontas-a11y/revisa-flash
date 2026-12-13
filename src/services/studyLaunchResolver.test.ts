import { describe, it, expect } from 'vitest';
import { normalizar, acharDisciplina, acharTopico } from './studyLaunchResolver';

const disciplinas = [
  { id: '1', name: 'Português' },
  { id: '2', name: 'Matemática' },
  { id: '3', name: 'SUS - Teoria' },
];

describe('normalizar', () => {
  it('remove acento, caixa e espaços extras', () => {
    expect(normalizar('  PortuGUÊS  ')).toBe('portugues');
    expect(normalizar('SUS — Teoria')).toBe('sus teoria');
  });
  it('aceita vazio/nulo', () => {
    expect(normalizar(null)).toBe('');
    expect(normalizar(undefined)).toBe('');
  });
});

describe('acharDisciplina', () => {
  it('casa ignorando acento e caixa', () => {
    expect(acharDisciplina('portugues', disciplinas)?.id).toBe('1');
    expect(acharDisciplina('MATEMATICA', disciplinas)?.id).toBe('2');
  });
  it('casa por "contém" quando só há uma candidata', () => {
    expect(acharDisciplina('SUS', disciplinas)?.id).toBe('3');
  });
  it('não chuta quando há mais de uma candidata', () => {
    const lista = [{ name: 'Direito Civil' }, { name: 'Direito Penal' }];
    expect(acharDisciplina('Direito', lista)).toBeNull();
  });
  it('devolve null quando não acha ou o nome é vazio', () => {
    expect(acharDisciplina('Física', disciplinas)).toBeNull();
    expect(acharDisciplina('', disciplinas)).toBeNull();
    expect(acharDisciplina(null, disciplinas)).toBeNull();
  });
});

describe('acharTopico', () => {
  const topicos = [{ name: 'Verbos' }, { name: 'Frações' }];
  it('casa por igualdade normalizada', () => {
    expect(acharTopico('fracoes', topicos)?.name).toBe('Frações');
  });
  it('devolve null quando não acha', () => {
    expect(acharTopico('Crase', topicos)).toBeNull();
  });
});
