// Dias mais tranquilos para reagendar uma atividade atrasada. Só calcula: não grava nada.
import { generateWeekSchedule, type GenerateWeekScheduleInput } from '@/utils/generateWeekSchedule';
import { localDateStr } from '@/utils/date';
import type { StudyPlanEvent } from '@/types/study-plan';

export interface DataTranquila {
  data: string;
  horario: string;
  /** Fim no novo horário (mesma duração da atividade). */
  fim: string;
  atividadesNoDia: number;
}

// Nada é sugerido fora desta faixa (sem madrugada)
const ABRE = 7 * 60;
const FECHA = 23 * 60;
const PASSO = 30;

const minutos = (hora: string) => {
  const [h, m] = hora.split(':').map(Number);
  return h * 60 + m;
};
const hora = (total: number) =>
  `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
/** Início e fim em minutos; quem passa da meia-noite termina depois de 24h. */
const intervalo = (e: StudyPlanEvent) => {
  const inicio = minutos(e.startTime);
  const fim = minutos(e.endTime);
  return [inicio, fim > inicio ? fim : fim + 24 * 60];
};

/** O horário livre mais perto do original, ou null se não couber no dia. */
function horarioLivre(ocupados: number[][], original: number, duracao: number): number | null {
  const inicios = [original];
  for (let t = ABRE; t <= FECHA; t += PASSO) inicios.push(t);
  const livres = inicios.filter(
    (t) => t >= ABRE && t + duracao <= FECHA && !ocupados.some(([a, b]) => a < t + duracao && t < b),
  );
  return livres.sort((a, b) => Math.abs(a - original) - Math.abs(b - original))[0] ?? null;
}

/**
 * Entre amanhã e os próximos `dias` dias (sábado e domingo inclusive), escolhe até `quantas`
 * datas com menos atividades e um horário livre entre 07:00 e 23:00 (o mesmo, se der; senão o
 * mais próximo). Dias de pausa ficam de fora.
 */
export function sugerirDatas(
  input: Omit<GenerateWeekScheduleInput, 'weekStart'>,
  atividade: StudyPlanEvent,
  hoje: Date = new Date(),
  dias = 14,
  quantas = 3,
): DataTranquila[] {
  const diaRelativo = (n: number) => new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + n);
  const primeiro = localDateStr(diaRelativo(1));
  const ultimo = localDateStr(diaRelativo(dias));
  const segunda = diaRelativo(-((hoje.getDay() + 6) % 7));
  const candidatas: DataTranquila[] = [];
  const [original, fimOriginal] = intervalo(atividade);
  const duracao = fimOriginal - original;

  for (let semana = 0; semana <= Math.ceil(dias / 7); semana++) {
    const inicio = new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() + 7 * semana);
    for (const d of generateWeekSchedule({ ...input, weekStart: localDateStr(inicio) }).days) {
      if (d.date < primeiro || d.date > ultimo) continue;
      if (input.pauses?.some((p) => d.date >= p.start_date && d.date <= p.end_date)) continue;
      const todos = [...d.morning, ...d.afternoon, ...d.evening];
      // Intervalos não contam como atividade, mas o horário deles continua ocupado
      const inicioLivre = horarioLivre(todos.map(intervalo), original, duracao);
      if (inicioLivre === null) continue;
      candidatas.push({
        data: d.date,
        horario: hora(inicioLivre),
        fim: hora(inicioLivre + duracao),
        atividadesNoDia: todos.filter((e) => e.activityType !== 'break').length,
      });
    }
  }

  return candidatas
    .sort((a, b) => a.atividadesNoDia - b.atividadesNoDia || a.data.localeCompare(b.data))
    .slice(0, quantas)
    .sort((a, b) => a.data.localeCompare(b.data));
}
