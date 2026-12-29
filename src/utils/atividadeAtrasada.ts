// Atividades planejadas que ficaram para trás, e a marca das que foram passadas para outro dia.
import { generateWeekSchedule, type GenerateWeekScheduleInput } from '@/utils/generateWeekSchedule';
import { localDateStr } from '@/utils/date';
import { ehLembrete } from '@/utils/pausa';
import type { StudyPlanEvent } from '@/types/study-plan';

// A marca vai no campo "theme" da ocorrência, que o app não usa para exibir nada.
const MARCA = 'movida:';
export const marcarMovida = (dataOriginal: string) => `${MARCA}${dataOriginal}`;
export const dataOriginalDe = (theme?: string | null): string | null =>
  theme?.startsWith(MARCA) ? theme.slice(MARCA.length) : null;

/** Pendentes dos últimos `dias` dias (sem contar hoje), da mais recente para a mais antiga. */
export function listarAtrasadas(
  input: Omit<GenerateWeekScheduleInput, 'weekStart'>,
  inicioDoPlano: string | null,
  hoje: Date = new Date(),
  dias = 30,
): StudyPlanEvent[] {
  const diaRelativo = (n: number) => new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - n);
  const hojeStr = localDateStr(hoje);
  let limite = localDateStr(diaRelativo(dias));
  if (inicioDoPlano && inicioDoPlano > limite) limite = inicioDoPlano;

  const segunda = diaRelativo((hoje.getDay() + 6) % 7);
  const lista: StudyPlanEvent[] = [];
  for (let semana = 0; semana <= Math.ceil(dias / 7); semana++) {
    const inicio = new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() - 7 * semana);
    for (const d of generateWeekSchedule({ ...input, weekStart: localDateStr(inicio) }).days) {
      if (d.date < limite || d.date >= hojeStr) continue;
      lista.push(
        ...[...d.morning, ...d.afternoon, ...d.evening].filter(
          (e) => e.status === 'pending' && !ehLembrete(e.activityType, e.taskName),
        ),
      );
    }
  }
  return lista.sort((a, b) => b.date.localeCompare(a.date) || a.startTime.localeCompare(b.startTime));
}
