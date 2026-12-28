// Empurra o cronograma de UMA disciplina em semanas inteiras. Só calcula: não grava nada.
import { generateWeekSchedule, type GenerateWeekScheduleInput } from '@/utils/generateWeekSchedule';
import { acharTimelineDaData, disciplinaDaTarefa } from '@/utils/temaDoDia';
import { chaveDisciplina, disciplinaDaTarefaCasaComTema, normalizarChave } from '@/lib/cronogramaApelidos';
import { localDateStr, parseLocalDate } from '@/utils/date';
import type { StudyPlanEvent, StudyThemeEntry, StudyThemeTimeline } from '@/types/study-plan';

export type Plano = Omit<GenerateWeekScheduleInput, 'weekStart'>;

export interface Conteudo {
  nome: string;
  /** Segunda-feira da semana em que o conteúdo está. */
  semana: string;
}
export interface TimelineNova {
  /** null: período que ainda não existe. */
  id: string | null;
  period_start: string;
  entries: StudyThemeEntry[];
  themes: string[];
  topic_ids: string[];
}
export interface Empurrao {
  disciplina: string;
  semanas: number;
  itens: { nome: string; de: string; para: string }[];
  aulas: { id: string; date: string }[];
  periodos: TimelineNova[];
  /** Atividades antigas pendentes que saem da lista de atrasados. */
  pendentes: StudyPlanEvent[];
  aviso: string | null;
}

export const somarDias = (data: string, dias: number) => {
  const d = parseLocalDate(data);
  return localDateStr(new Date(d.getFullYear(), d.getMonth(), d.getDate() + dias));
};
export const segundaDaData = (data: string) => somarDias(data, -((parseLocalDate(data).getDay() + 6) % 7));
const diasEntre = (a: string, b: string) => Math.round((parseLocalDate(b).getTime() - parseLocalDate(a).getTime()) / 86400000);
const nomeDaEntrada = (e: StudyThemeEntry) => (e.topic ? `${e.discipline}: ${e.topic}` : e.discipline);

/** Disciplinas que têm tarefas no plano. */
export function disciplinasDoPlano({ tasks }: Plano): string[] {
  const vistas = new Map<string, string>();
  for (const t of tasks) {
    if (t.activity_type === 'break') continue;
    const nome = disciplinaDaTarefa(t);
    if (nome && !vistas.has(chaveDisciplina(nome))) vistas.set(chaveDisciplina(nome), nome);
  }
  return [...vistas.values()].sort((a, b) => a.localeCompare(b));
}

/** Aceita o nome da disciplina ou de um tema dela ("periodontia" → "Odontologia"). */
export function acharDisciplina(dito: string, plano: Plano): string | null {
  const lista = disciplinasDoPlano(plano);
  const exata = lista.find((d) => chaveDisciplina(d) === chaveDisciplina(dito));
  if (exata) return exata;
  const donas = lista.filter((d) => disciplinaDaTarefaCasaComTema(d, dito));
  return donas.length === 1 ? donas[0] : null;
}

/** Tudo o que a disciplina tem no cronograma, semana a semana. */
export function conteudosDaDisciplina(disciplina: string, plano: Plano): Conteudo[] {
  const dela = (d: string) => disciplinaDaTarefaCasaComTema(disciplina, d);
  const vistos = new Map<string, Conteudo>();
  const juntar = (nome: string, data: string) => {
    const semana = segundaDaData(data);
    vistos.set(`${semana}|${normalizarChave(nome)}`, { nome, semana });
  };
  for (const t of plano.timelines) {
    if (t.period_type === 'week') for (const e of t.entries ?? []) if (dela(e.discipline)) juntar(nomeDaEntrada(e), t.period_start);
  }
  for (const l of plano.lessons ?? []) {
    if (!l.isDeleted && dela(l.discipline)) juntar(l.topic ? `${l.discipline}: ${l.topic}` : l.discipline, l.date);
  }
  return [...vistos.values()].sort((a, b) => a.semana.localeCompare(b.semana) || a.nome.localeCompare(b.nome));
}

/** Onde retomar: cada conteúdo de semanas passadas, na primeira vez em que aparece. */
export function pontosDeRetomada(disciplina: string, plano: Plano, hoje = new Date()): Conteudo[] {
  const atual = segundaDaData(localDateStr(hoje));
  const vistos = new Set<string>();
  return conteudosDaDisciplina(disciplina, plano).filter((c) => {
    const chave = normalizarChave(c.nome);
    if (c.semana >= atual || vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
}

export function planejarEmpurrao(
  disciplina: string,
  desde: string,
  novaSemana: string,
  plano: Plano,
  hoje = new Date(),
): Empurrao | { erro: string } {
  const semanas = Math.round(diasEntre(desde, novaSemana) / 7);
  if (semanas <= 0) return { erro: 'Esse conteúdo não está atrasado.' };
  const dias = semanas * 7;
  const dela = (d: string) => disciplinaDaTarefaCasaComTema(disciplina, d);
  const porMes = { erro: 'Parte do seu cronograma está organizada por mês, e ainda não sei empurrar esse formato sem mexer nas outras disciplinas.' };

  if (plano.timelines.some((t) => t.period_type === 'month' && somarDias(t.period_start, 31) > desde && t.entries?.some((e) => dela(e.discipline)))) {
    return porMes;
  }

  // 1. Tira os temas da disciplina das semanas antigas e põe nas novas
  const copias = new Map<string, TimelineNova>();
  const copiar = (t: StudyThemeTimeline) => {
    let c = copias.get(t.id);
    if (!c) {
      c = { id: t.id, period_start: t.period_start, entries: [...(t.entries ?? [])], themes: [...t.themes], topic_ids: [...(t.topic_ids ?? [])] };
      copias.set(t.id, c);
    }
    return c;
  };
  const origem = plano.timelines
    .filter((t) => t.period_type === 'week' && somarDias(t.period_start, 6) >= desde && t.entries?.some((e) => dela(e.discipline)))
    .sort((a, b) => a.period_start.localeCompare(b.period_start))
    .map((t) => ({ inicio: t.period_start, saem: t.entries!.filter((e) => dela(e.discipline)), alvo: copiar(t) }));

  for (const { saem, alvo } of origem) {
    alvo.entries = alvo.entries.filter((e) => !dela(e.discipline));
    for (const e of saem) {
      const nome = e.topic || e.discipline;
      if (!alvo.entries.some((o) => (o.topic || o.discipline) === nome)) alvo.themes = alvo.themes.filter((t) => t !== nome);
      if (e.topic_id && !alvo.entries.some((o) => o.topic_id === e.topic_id)) alvo.topic_ids = alvo.topic_ids.filter((i) => i !== e.topic_id);
    }
  }

  for (const { inicio, saem } of origem) {
    const novoInicio = somarDias(inicio, dias);
    const existente = acharTimelineDaData(novoInicio, plano.timelines.filter((t) => t.period_type === 'week'));
    let destino: TimelineNova;
    if (existente) destino = copiar(existente);
    else {
      // Semana nova: as outras disciplinas continuam vendo o que já viam (período do mês, se houver)
      const mes = acharTimelineDaData(novoInicio, plano.timelines);
      if (mes && !mes.entries?.length) return porMes;
      const outras = (mes?.entries ?? []).filter((e) => !dela(e.discipline));
      destino = copias.get(novoInicio) ?? {
        id: null,
        period_start: novoInicio,
        entries: [...outras],
        themes: outras.map((e) => e.topic || e.discipline),
        topic_ids: outras.flatMap((e) => (e.topic_id ? [e.topic_id] : [])),
      };
      copias.set(novoInicio, destino);
    }
    for (const e of saem) {
      const nome = e.topic || e.discipline;
      if (!destino.entries.some((o) => o.discipline === e.discipline && (o.topic ?? '') === (e.topic ?? ''))) destino.entries.push(e);
      if (!destino.themes.includes(nome)) destino.themes.push(nome);
      if (e.topic_id && !destino.topic_ids.includes(e.topic_id)) destino.topic_ids.push(e.topic_id);
    }
  }

  // 2. Aulas com dia marcado
  const aulas = (plano.lessons ?? [])
    .filter((l) => !l.isDeleted && l.date >= desde && dela(l.discipline))
    .map((l) => ({ id: l.id, date: somarDias(l.date, dias) }));

  const itens = conteudosDaDisciplina(disciplina, plano)
    .filter((c) => c.semana >= desde)
    .map((c) => ({ nome: c.nome, de: c.semana, para: somarDias(c.semana, dias) }));
  if (!itens.length) return { erro: 'Não encontrei conteúdos dessa disciplina a partir desse ponto.' };

  // 3. Pendências antigas: o conteúdo delas foi para a frente
  const hojeStr = localDateStr(hoje);
  const corte = novaSemana < hojeStr ? novaSemana : hojeStr;
  const tarefas = new Set(
    plano.tasks.filter((t) => t.activity_type !== 'break' && chaveDisciplina(disciplinaDaTarefa(t)) === chaveDisciplina(disciplina)).map((t) => t.id),
  );
  const pendentes: StudyPlanEvent[] = [];
  // Vai além de hoje para achar também as reagendadas para frente
  for (let s = segundaDaData(desde); s <= somarDias(hojeStr, 28); s = somarDias(s, 7)) {
    for (const d of generateWeekSchedule({ ...plano, weekStart: s }).days) {
      for (const e of [...d.morning, ...d.afternoon, ...d.evening]) {
        if (e.status !== 'pending' || !tarefas.has(e.taskId)) continue;
        const antiga = e.date >= desde && e.date < corte;
        const reagendada = !!e.originalDate && e.originalDate >= desde;
        if (antiga || reagendada) pendentes.push(e);
      }
    }
  }

  const ultimo = somarDias(itens[itens.length - 1].para, 6);
  const acaba = plano.blocks.some((b) => tarefas.has(b.task_id) && !b.isDeleted && b.effective_until && b.effective_until >= desde && b.effective_until < ultimo);
  return {
    disciplina,
    semanas,
    itens,
    aulas,
    periodos: [...copias.values()],
    pendentes,
    aviso: acaba ? 'Alguns horários desta disciplina têm data para acabar. Os últimos conteúdos podem ficar sem horário no calendário.' : null,
  };
}
