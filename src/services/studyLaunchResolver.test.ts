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

import { resolverRotaAula, slugUrl, type AulaBasica } from './studyLaunchResolver';

const aulas: AulaBasica[] = [
  { id: 'a1', titulo: 'Tempos verbais', disciplina: 'Português', assunto: 'Verbos', subassunto: null, ordem: 1 },
  { id: 'a2', titulo: 'Desinências verbais', disciplina: 'Português', assunto: 'Verbos', subassunto: null, ordem: 2 },
  { id: 'a3', titulo: 'Crase – regras gerais', disciplina: 'Português', assunto: 'Crase', subassunto: 'Regras', ordem: 1 },
  { id: 'a4', titulo: 'Frações – aula 1', disciplina: 'Matemática', assunto: 'Frações', subassunto: null, ordem: 1 },
];

describe('slugUrl', () => {
  it('gera o mesmo formato das URLs de /aulas', () => {
    expect(slugUrl('Fonética e Fonologia')).toBe('fonetica-e-fonologia');
    expect(slugUrl('')).toBe('geral');
  });
});

describe('resolverRotaAula', () => {
  it('sem aulas cadastradas vai para /aulas', () => {
    expect(resolverRotaAula({ discipline: 'Português' }, [])).toEqual({ url: '/aulas', nivel: 'todas' });
  });
  it('disciplina desconhecida vai para /aulas', () => {
    expect(resolverRotaAula({ discipline: 'Física' }, aulas).nivel).toBe('todas');
  });
  it('só a disciplina conhecida vai para a lista da disciplina', () => {
    expect(resolverRotaAula({ discipline: 'portugues', topicName: 'Sintaxe' }, aulas)).toEqual({
      url: '/aulas/portugues',
      nivel: 'disciplina',
    });
  });
  it('tópico conhecido vai para a lista do tópico', () => {
    expect(resolverRotaAula({ discipline: 'Português', topicName: 'Verbos' }, aulas)).toEqual({
      url: '/aulas/portugues/topico/verbos',
      nivel: 'topico',
    });
  });
  it('nunca escolhe uma aula: mesmo com descrição parecida, para na lista do tópico', () => {
    const r = resolverRotaAula(
      { discipline: 'Português', lessonTopic: 'Verbos', lessonDescription: 'Tempos verbais + Desinências verbais' },
      aulas,
    );
    expect(r).toEqual({ url: '/aulas/portugues/topico/verbos', nivel: 'topico' });
  });
  it('tópico que na verdade é subtópico leva ao subtópico', () => {
    expect(resolverRotaAula({ discipline: 'Português', topicName: 'Regras' }, aulas)).toEqual({
      url: '/aulas/portugues/topico/crase/regras',
      nivel: 'subtopico',
    });
  });
  it('usa o nome da tarefa quando o evento não traz disciplina', () => {
    expect(resolverRotaAula({ taskName: 'Matemática', topicName: 'Frações' }, aulas).url).toBe(
      '/aulas/matematica/topico/fracoes',
    );
  });
});
