// Resumo do dia: as mesmas regras das telas, para os números nunca divergirem.
import { atrasadasPorItem, semRepetidas, type RevisaoBase } from '@/utils/reagendarRevisoes';
import { generateWeekSchedule, type GenerateWeekScheduleInput, type WeekSchedule } from '@/utils/generateWeekSchedule';
import { listarAtrasadas } from '@/utils/atividadeAtrasada';
import { ehLembrete } from '@/utils/pausa';
import { cotaAtrasadas, lerLimite } from '@/utils/limiteRevisoes';
import { localDateStr } from '@/utils/date';
import { tarefasDoDia } from '@/lib/notas/marcadores';
import type { StudyNote } from '@/services/notas/tipos';

export function separarRevisoes<T extends RevisaoBase>(lista: T[], chave: (r: T) => string, agora = new Date()) {
  const hoje = localDateStr(agora);
  return {
    atrasadas: atrasadasPorItem(lista, chave, agora),
    deHoje: semRepetidas(lista, chave).filter((r) => localDateStr(new Date(r.nextReviewDate!)) === hoje),
  };
}

export function aulasDoDia(semana: WeekSchedule | null, dia: string) {
  const d = semana?.days.find((x) => x.date === dia);
  return d ? [...d.morning, ...d.afternoon, ...d.evening].filter((e) => !ehLembrete(e.activityType, e.taskName)) : [];
}

export function revisoesConcluidasNoDia<T extends { chave: string; quando: string }>(registros: T[], dia: string): T[] {
  return registros.filter((r) => r.chave.startsWith('rev:') && localDateStr(new Date(r.quando)) === dia);
}

export interface DadosResumo {
  revisoes: (RevisaoBase & { topico_id?: string })[];
  revisoesSub: (RevisaoBase & { subtopico_id?: string })[];
  plano: Omit<GenerateWeekScheduleInput, 'weekStart'>;
  limite: number;
  concluidasHoje: number;
  notas?: StudyNote[];
}

export interface ResumoDoDia {
  revisoesAtrasadas: number;
  revisoesHoje: number;
  cota: number;
  aulasHoje: number;
  conteudosAtrasados: number;
  tarefas: number;
  proximas: { horario: string; nome: string }[];
}

export function montarResumoDoDia(dados: DadosResumo, agora = new Date()): ResumoDoDia {
  const todas = [
    ...dados.revisoes.map((r) => ({ ...r, itemId: `t:${r.topico_id}` })),
    ...dados.revisoesSub.map((r) => ({ ...r, itemId: `s:${r.subtopico_id}` })),
  ];
  const { atrasadas, deHoje } = separarRevisoes(todas, (r) => r.itemId, agora);
  const segunda = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - ((agora.getDay() + 6) % 7));
  const semana = generateWeekSchedule({ ...dados.plano, weekStart: localDateStr(segunda) });
  const aulas = aulasDoDia(semana, localDateStr(agora));
  const inicios = dados.plano.timelines.map((t) => t.period_start).filter(Boolean).sort();
  return {
    revisoesAtrasadas: atrasadas.length,
    revisoesHoje: deHoje.length,
    cota: cotaAtrasadas(dados.limite, deHoje.length, dados.concluidasHoje, atrasadas.length),
    aulasHoje: aulas.length,
    conteudosAtrasados: listarAtrasadas(dados.plano, inicios[0] ?? null, agora).length,
    tarefas: tarefasDoDia(dados.notas ?? [], localDateStr(agora)).length,
    proximas: aulas
      .filter((e) => e.status === 'pending')
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
      .slice(0, 3)
      .map((e) => ({ horario: e.startTime, nome: e.taskName })),
  };
}

export async function carregarResumoDoDia(userId: string, agora = new Date()): Promise<ResumoDoDia> {
  return montarResumoDoDia(await carregarDadosResumo(userId, agora), agora);
}

export async function carregarDadosResumo(userId: string, agora = new Date()): Promise<DadosResumo> {
  const [{ getDb }, { listarRegistros }] = await Promise.all([import('@/lib/db'), import('@/services/desfazerService')]);
  const db: any = await getDb();
  const ler = async (colecao: string, comExcluidas = false): Promise<any[]> => {
    if (!db.collections?.[colecao]) return [];
    const selector: any = { user_id: userId };
    if (!comExcluidas) selector.isDeleted = { $ne: true };
    return (await db[colecao].find({ selector }).exec()).map((d: any) => d.toJSON());
  };
  const [revisoes, revisoesSub, blocks, extras, timelines, tasks, occurrences, pauses, topics, lessons] =
    await Promise.all([
      ler('revisoes'),
      ler('revisoes_subtopico'),
      ler('study_weekly_blocks'),
      ler('study_extra_events'),
      ler('study_theme_timelines'),
      ler('study_tasks'),
      // inclui as excluídas, como em useWeekSchedule
      ler('study_occurrences', true),
      ler('study_plan_pauses'),
      ler('topics'),
      ler('study_daily_lessons'),
    ]);
  // As anotações usam is_deleted (e não isDeleted); tarefasDoDia descarta as excluídas
  const notas = await ler('study_notes', true);
  return {
      notas,
      revisoes,
      revisoesSub,
      plano: {
        blocks, extras, timelines, tasks, occurrences, pauses, lessons,
        topics: new Map<string, string>(topics.map((t) => [t.id, t.name])),
      },
      limite: lerLimite(),
      concluidasHoje: revisoesConcluidasNoDia(listarRegistros(), localDateStr(agora)).length,
  };
}
