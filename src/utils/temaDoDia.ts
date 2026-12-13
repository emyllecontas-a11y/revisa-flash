// src/utils/temaDoDia.ts
// Decide, para UMA tarefa em UMA data, qual é o tema, o tópico e o que fazer no dia.
// FUNÇÃO PURA (sem banco): usada pelo motor da semana (generateWeekSchedule) e pelo serviço.
//
// Regras (tarefa com regra de tema "do período"):
//  1. Acha a linha do tempo da data (semana tem prioridade sobre mês).
//  2. Se a linha do tempo tem `entries` (tema por disciplina): só valem as entries da DISCIPLINA da tarefa.
//     - "Odontologia" cobre Periodontia, Cirurgia...; "SUS" cobre SUS e Legislação da EBSERH.
//     - Tarefas sem entries correspondentes (Pausa, Almoço, Fechamento...) ficam sem tema.
//  3. Se existem aulas do dia (aba "Aulas") para a disciplina, o tema passa a ser o conteúdo do dia.
//  4. Sem `entries` (dados antigos): comportamento antigo (todos os temas da semana juntos).

import type {
  StudyTask,
  StudyThemeTimeline,
  StudyThemeEntry,
  StudyDailyLesson,
} from '@/types/study-plan';
import { ACTIVITY_TYPE_LABELS } from '@/types/study-plan';
import { disciplinaDaTarefaCasaComTema, normalizarChave } from '@/lib/cronogramaApelidos';

export interface TemaDoDia {
  /** Texto do tema para o cartão. */
  theme: string;
  /** Tópico principal (para o vínculo com a aba Conteúdos). */
  topicId: string | null;
  /** Todos os tópicos candidatos do período para essa disciplina. */
  topicIds: string[];
  /** Disciplina da tarefa (ex.: "Português"). */
  discipline: string | null;
  /** O que fazer hoje (aba "Aulas"). Vazio quando não há aula marcada para o dia. */
  lessonDescription: string | null;
  /** Tópico(s) do dia vindos da aba "Aulas". */
  lessonTopic: string | null;
}

const ROTULOS_ATIVIDADE = new Set(Object.values(ACTIVITY_TYPE_LABELS).map(normalizarChave));

/**
 * Disciplina da tarefa. Usa o campo `discipline`; se não existir (tarefa antiga), tira do nome:
 * "Português - Teoria" → "Português"; "Teoria - Anatomia" → "Anatomia"; "Revisão" → "Revisão".
 */
export function disciplinaDaTarefa(task: Pick<StudyTask, 'name' | 'discipline'>): string {
  const explicita = String(task.discipline ?? '').trim();
  if (explicita) return explicita;

  const nome = String(task.name ?? '').trim();
  const partes = nome.split(' - ').map((p) => p.trim()).filter(Boolean);
  if (partes.length >= 2) {
    // Formato antigo: atividade antes ("Teoria - Anatomia")
    if (ROTULOS_ATIVIDADE.has(normalizarChave(partes[0]))) return partes.slice(1).join(' - ');
    return partes[0];
  }
  return nome;
}

/** Linha do tempo da data: semana tem prioridade sobre mês. */
export function acharTimelineDaData(
  data: string,
  timelines: readonly StudyThemeTimeline[],
): StudyThemeTimeline | null {
  const dia = new Date(data + 'T12:00:00');

  for (const t of timelines) {
    if (t.period_type !== 'week') continue;
    const ini = new Date(t.period_start + 'T12:00:00');
    const fim = new Date(ini);
    fim.setDate(fim.getDate() + 6);
    if (dia >= ini && dia <= fim) return t;
  }
  for (const t of timelines) {
    if (t.period_type !== 'month') continue;
    const ini = new Date(t.period_start + 'T12:00:00');
    const fim = new Date(ini);
    fim.setMonth(fim.getMonth() + 1);
    fim.setDate(fim.getDate() - 1);
    if (dia >= ini && dia <= fim) return t;
  }
  return null;
}

function unicos(textos: string[]): string[] {
  const vistos = new Set<string>();
  const saida: string[] = [];
  for (const t of textos) {
    const limpo = t.trim();
    if (!limpo) continue;
    const chave = normalizarChave(limpo);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(limpo);
  }
  return saida;
}

function textoDaEntry(e: StudyThemeEntry): string {
  return (e.topic && e.topic.trim()) || e.discipline;
}

/** Texto de uma aula para o cartão: "Verbos — Tempos verbais". */
export function textoDaAula(aula: Pick<StudyDailyLesson, 'topic' | 'description'>): string {
  const topico = String(aula.topic ?? '').trim();
  const descricao = String(aula.description ?? '').trim();
  if (topico && descricao) return `${topico} — ${descricao}`;
  return descricao || topico;
}

const VAZIO: Omit<TemaDoDia, 'theme'> = {
  topicId: null,
  topicIds: [],
  discipline: null,
  lessonDescription: null,
  lessonTopic: null,
};

export function resolverTemaDoDia(
  task: Pick<StudyTask, 'name' | 'discipline' | 'theme_rule'>,
  data: string,
  timelines: readonly StudyThemeTimeline[],
  lessons: readonly StudyDailyLesson[] = [],
): TemaDoDia {
  const { theme_rule } = task;

  if (theme_rule === 'none') return { theme: '', ...VAZIO };

  if (theme_rule === 'all') {
    const todos = timelines.flatMap((t) => t.themes);
    return { theme: [...new Set(todos)].join(', '), ...VAZIO };
  }

  // theme_rule === 'period'
  const timeline = acharTimelineDaData(data, timelines);
  const entries = timeline?.entries ?? [];

  // Dados antigos (sem tema por disciplina): comportamento anterior.
  if (!timeline || entries.length === 0) {
    const ids = timeline?.topic_ids ?? [];
    return {
      theme: timeline ? timeline.themes.join(', ') : '',
      topicId: ids.length > 0 ? ids[0] : null,
      topicIds: [...ids],
      discipline: null,
      lessonDescription: null,
      lessonTopic: null,
    };
  }

  const disciplina = disciplinaDaTarefa(task);
  const doPeriodo = entries.filter((e) => disciplinaDaTarefaCasaComTema(disciplina, e.discipline));
  const topicIds = unicos(doPeriodo.map((e) => e.topic_id ?? ''));

  // Aulas marcadas para este dia nesta disciplina
  const doDia = lessons.filter(
    (l) => !l.isDeleted && l.date === data && disciplinaDaTarefaCasaComTema(disciplina, l.discipline),
  );

  if (doDia.length > 0) {
    const topicosDoDia = unicos(doDia.map((l) => l.topic));
    const descricoes = unicos(doDia.map((l) => textoDaAula(l)));

    // Tópico principal: o da primeira aula; senão o da entry com o mesmo nome de tópico.
    let topicId: string | null = doDia.find((l) => l.topic_id)?.topic_id ?? null;
    if (!topicId) {
      const nomePrimeiro = normalizarChave(doDia[0].topic);
      topicId =
        doPeriodo.find((e) => e.topic_id && normalizarChave(e.topic ?? '') === nomePrimeiro)?.topic_id ??
        (topicIds[0] ?? null);
    }

    return {
      theme: descricoes.join('; '),
      topicId,
      topicIds,
      discipline: disciplina,
      lessonDescription: unicos(doDia.map((l) => l.description)).join('; ') || null,
      lessonTopic: topicosDoDia.join(', ') || null,
    };
  }

  // Sem aula marcada: tema semanal DA DISCIPLINA
  return {
    theme: unicos(doPeriodo.map(textoDaEntry)).join(', '),
    topicId: topicIds[0] ?? null,
    topicIds,
    discipline: disciplina,
    lessonDescription: null,
    lessonTopic: null,
  };
}
