import { beforeEach, describe, expect, it, vi } from 'vitest';

type Linha = Record<string, any>;
const tabelas: Record<string, Linha[]> = {};
const casa = (l: Linha, s: Linha) => Object.entries(s).every(([c, v]) => l[c] === v);
const doc = (l: Linha) => ({ toJSON: () => ({ ...l }), get: (c: string) => l[c], patch: async (d: Linha) => void Object.assign(l, d) });
const banco = new Proxy(
  {},
  {
    get: (_a, nome: string) => ({
      // Aceita findOne(id) e findOne({ selector }), como o RxDB
      findOne: (q: any) => ({
        exec: async () => {
          const selector = typeof q === 'string' ? { id: q } : q.selector;
          const l = (tabelas[nome] ?? []).find((x) => casa(x, selector));
          return l ? doc(l) : null;
        },
      }),
      insert: async (l: Linha) => void (tabelas[nome] ??= []).push({ ...l }),
    }),
  },
);
vi.mock('@/lib/db', () => ({ getDb: async () => banco }));
vi.mock('@/services/queueService', () => ({ enqueueOperation: async () => {} }));

import { aplicarEmpurrao, desfazerEmpurrao } from '@/services/empurrarDisciplinaService';
import { generateWeekSchedule } from './generateWeekSchedule';
import { acharDisciplina, planejarEmpurrao, pontosDeRetomada, type Empurrao } from './empurrarDisciplina';
import { interpretarComando, pedidoDeReorganizacao } from '@/lib/assistente/interpretarComando';

const hoje = new Date(2026, 11, 28, 10); // segunda-feira
const tarefa = (id: string, discipline: string) => ({ id, name: discipline, discipline, activity_type: 'study', theme_rule: 'period', color: '#000' });
const bloco = (id: string, task_id: string) => ({ id, task_id, weekday: 1, start_time: '19:00', end_time: '20:00', effective_from: '2026-11-30', effective_until: null, isDeleted: false });
const semana = (id: string, period_start: string, odonto: string) => ({
  id, user_id: 'u', period_type: 'week', period_start, themes: [odonto, 'Verbos'], topic_ids: [],
  entries: [{ discipline: odonto }, { discipline: 'Português', topic: 'Verbos' }],
});
const montar = () =>
  ({
    tasks: [tarefa('o', 'Odontologia'), tarefa('p', 'Português')],
    blocks: [bloco('bo', 'o'), bloco('bp', 'p')],
    extras: [], occurrences: [], pauses: [], topics: new Map(), lessons: [],
    timelines: [semana('s1', '2026-11-30', 'Periodontia'), semana('s2', '2026-12-07', 'Cirurgia')],
  }) as any;

const temas = (plano: any, inicio: string) =>
  generateWeekSchedule({ ...plano, weekStart: inicio }).days[0].evening.map((e) => `${e.taskName}=${e.theme}`).sort();

beforeEach(() => {
  for (const k of Object.keys(tabelas)) delete tabelas[k];
  const memoria = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => memoria.get(k) ?? null,
    setItem: (k: string, v: string) => void memoria.set(k, v),
    removeItem: (k: string) => void memoria.delete(k),
  });
});

describe('empurrar disciplina', () => {
  it('entende a frase dela', () => {
    const frase = 'Eu tô atrasada nos conteúdos de odontologia desde periodontia';
    expect(interpretarComando(frase)).toBe('reorganizar');
    expect(pedidoDeReorganizacao(frase)).toEqual({ disciplina: 'odontologia', desde: 'periodontia' });
    expect(interpretarComando('mostrar os conteúdos atrasados')).toBe('atrasados');
  });

  it('liga o tema à disciplina e lista onde retomar', () => {
    expect(acharDisciplina('periodontia', montar())).toBe('Odontologia');
    expect(pontosDeRetomada('Odontologia', montar(), hoje).map((c) => c.nome)).toEqual(['Periodontia', 'Cirurgia']);
  });

  it('move só a disciplina escolhida e tira as pendências antigas', () => {
    const plano = montar();
    const r = planejarEmpurrao('Odontologia', '2026-11-30', '2026-12-28', plano, hoje) as Empurrao;
    expect(r.semanas).toBe(4);
    expect(r.itens.map((i) => i.para)).toEqual(['2026-12-28', '2027-01-04']);
    expect(r.pendentes).toHaveLength(4);
    expect(r.pendentes.every((e) => e.taskId === 'o')).toBe(true);
  });

  it('grava, o calendário muda só em Odontologia, e desfazer volta tudo', async () => {
    const plano = montar();
    plano.lessons = [{ id: 'a1', user_id: 'u', date: '2026-11-30', discipline: 'Periodontia', topic: 'Gengivite', description: 'Aula 1' }];
    tabelas.study_daily_lessons = [{ ...plano.lessons[0] }];
    tabelas.study_theme_timelines = JSON.parse(JSON.stringify(plano.timelines));
    const r = planejarEmpurrao('Odontologia', '2026-11-30', '2026-12-28', plano, hoje) as Empurrao;
    await aplicarEmpurrao('u', r);
    const depois = () => ({
      ...plano,
      timelines: tabelas.study_theme_timelines.filter((t) => !t.isDeleted),
      occurrences: tabelas.study_occurrences ?? [],
      lessons: tabelas.study_daily_lessons,
    });
    expect(temas(depois(), '2026-12-28')).toEqual(['Odontologia=Gengivite — Aula 1', 'Português=']);
    expect(temas(depois(), '2026-11-30')).toEqual(['Português=Verbos']);

    expect(await desfazerEmpurrao('u')).toBe('ok');
    expect(temas(depois(), '2026-11-30')).toEqual(['Odontologia=Gengivite — Aula 1', 'Português=Verbos']);
    expect(temas(depois(), '2026-12-28')).toEqual(['Odontologia=', 'Português=']);
  });

  it('cronograma por mês é recusado', () => {
    const plano = montar();
    plano.timelines[0].period_type = 'month';
    expect(planejarEmpurrao('Odontologia', '2026-11-30', '2026-12-28', plano, hoje)).toHaveProperty('erro');
  });
});
