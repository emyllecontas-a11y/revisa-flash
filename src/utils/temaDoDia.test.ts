import { describe, it, expect } from 'vitest';
import { resolverTemaDoDia, disciplinaDaTarefa } from './temaDoDia';
import type { StudyThemeTimeline, StudyDailyLesson } from '@/types/study-plan';

const T = (name: string, rule: 'period' | 'all' | 'none' = 'period', discipline?: string) => ({
  name,
  discipline: discipline ?? null,
  theme_rule: rule,
});

function semana(entries: StudyThemeTimeline['entries']): StudyThemeTimeline {
  return {
    id: 't1',
    user_id: 'u',
    period_type: 'week',
    period_start: '2026-12-14',
    themes: ['Verbos', 'Frações', 'Periodontia', 'História do SUS'],
    topic_ids: ['id-verbos', 'id-fracoes'],
    entries,
    created_at: '',
    updated_at: '',
  };
}

const ENTRIES = [
  { discipline: 'Português', topic: 'Verbos', topic_id: 'id-verbos' },
  { discipline: 'Matemática', topic: 'Frações', topic_id: 'id-fracoes' },
  { discipline: 'Periodontia', topic: null, topic_id: null },
  { discipline: 'SUS', topic: 'História do SUS', topic_id: null },
  { discipline: 'Legislação da EBSERH', topic: 'Constituição Federal de 1988', topic_id: null },
];

const aula = (over: Partial<StudyDailyLesson>): StudyDailyLesson => ({
  id: 'l1',
  user_id: 'u',
  date: '2026-12-16',
  discipline: 'Português',
  topic: 'Verbos',
  description: 'Tempos verbais',
  topic_id: 'id-verbos',
  created_at: '',
  updated_at: '',
  ...over,
});

describe('disciplinaDaTarefa', () => {
  it('usa o campo discipline quando existe', () => {
    expect(disciplinaDaTarefa({ name: 'Qualquer', discipline: 'Português' })).toBe('Português');
  });
  it('tira do nome nas tarefas antigas', () => {
    expect(disciplinaDaTarefa({ name: 'Português - Teoria', discipline: null })).toBe('Português');
    expect(disciplinaDaTarefa({ name: 'Teoria - Anatomia', discipline: null })).toBe('Anatomia');
    expect(disciplinaDaTarefa({ name: 'Revisão', discipline: null })).toBe('Revisão');
  });
});

describe('resolverTemaDoDia — tema por disciplina', () => {
  const tl = [semana(ENTRIES)];

  it('Português mostra só o tema de Português (e o tópico dele)', () => {
    const r = resolverTemaDoDia(T('Português - Teoria'), '2026-12-14', tl);
    expect(r.theme).toBe('Verbos');
    expect(r.topicId).toBe('id-verbos');
  });

  it('Matemática NÃO herda o tópico de Português', () => {
    const r = resolverTemaDoDia(T('Matemática - Teoria'), '2026-12-14', tl);
    expect(r.theme).toBe('Frações');
    expect(r.topicId).toBe('id-fracoes');
  });

  it('Odontologia cobre as disciplinas odontológicas (Periodontia)', () => {
    const r = resolverTemaDoDia(T('Odontologia - Teoria'), '2026-12-14', tl);
    expect(r.theme).toBe('Periodontia');
  });

  it('SUS cobre SUS e Legislação da EBSERH', () => {
    const r = resolverTemaDoDia(T('SUS - Teoria'), '2026-12-14', tl);
    expect(r.theme).toBe('História do SUS, Constituição Federal de 1988');
  });

  it('tarefa sem entries correspondentes (Fechamento) fica sem tema', () => {
    const r = resolverTemaDoDia(T('Fechamento da manhã - Questões'), '2026-12-14', tl);
    expect(r.theme).toBe('');
    expect(r.topicId).toBeNull();
  });

  it('tarefa "nenhum" (Pausa) não tem tema nem tópico', () => {
    const r = resolverTemaDoDia(T('Pausa', 'none'), '2026-12-14', tl);
    expect(r.theme).toBe('');
    expect(r.topicId).toBeNull();
  });

  it('usa o campo discipline da tarefa antes do nome', () => {
    const r = resolverTemaDoDia(T('Bloco da manhã', 'period', 'Matemática'), '2026-12-14', tl);
    expect(r.theme).toBe('Frações');
  });

  it('fora do período não há tema', () => {
    expect(resolverTemaDoDia(T('Português - Teoria'), '2026-12-28', tl).theme).toBe('');
  });
});

describe('resolverTemaDoDia — aulas do dia', () => {
  const tl = [semana(ENTRIES)];

  it('mostra o conteúdo do dia e o tópico da aula', () => {
    const r = resolverTemaDoDia(T('Português - Teoria'), '2026-12-16', tl, [aula({})]);
    expect(r.theme).toBe('Verbos — Tempos verbais');
    expect(r.lessonDescription).toBe('Tempos verbais');
    expect(r.lessonTopic).toBe('Verbos');
    expect(r.topicId).toBe('id-verbos');
  });

  it('aula de outra disciplina ou de outro dia não aparece', () => {
    const lessons = [aula({ discipline: 'Matemática', topic: 'Frações', description: 'Aula 1-6', topic_id: 'id-fracoes' })];
    const r = resolverTemaDoDia(T('Português - Teoria'), '2026-12-16', tl, lessons);
    expect(r.theme).toBe('Verbos');
    expect(r.lessonDescription).toBeNull();

    const r2 = resolverTemaDoDia(T('Português - Teoria'), '2026-12-17', tl, [aula({})]);
    expect(r2.lessonDescription).toBeNull();
  });

  it('dois tópicos no mesmo dia aparecem juntos', () => {
    const lessons = [
      aula({ id: 'a', topic: 'Formação de palavras', description: 'Aulas 13-14', topic_id: null }),
      aula({ id: 'b', topic: 'Análise sintática', description: 'Conceitos iniciais', topic_id: null }),
    ];
    const r = resolverTemaDoDia(T('Português - Teoria'), '2026-12-16', tl, lessons);
    expect(r.theme).toBe('Formação de palavras — Aulas 13-14; Análise sintática — Conceitos iniciais');
  });

  it('aula apagada é ignorada', () => {
    const r = resolverTemaDoDia(T('Português - Teoria'), '2026-12-16', tl, [aula({ isDeleted: true })]);
    expect(r.lessonDescription).toBeNull();
  });
});

describe('resolverTemaDoDia — dados antigos (sem entries)', () => {
  it('mantém o comportamento antigo: todos os temas e o primeiro tópico', () => {
    const r = resolverTemaDoDia(T('Português - Teoria'), '2026-12-14', [semana(undefined)]);
    expect(r.theme).toBe('Verbos, Frações, Periodontia, História do SUS');
    expect(r.topicId).toBe('id-verbos');
  });
});
