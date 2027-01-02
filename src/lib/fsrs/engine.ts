// Adaptador do ts-fsrs (FSRS-6). AINDA NÃO LIGADO À TELA.
// Estados: 0 novo, 1 aprendendo, 2 revisão, 3 reaprendendo. Notas: 1 a 4.
import { createEmptyCard, fsrs, generatorParameters } from 'ts-fsrs';
import { dueAtStudyDay, lerData, studyDay, studyDayDiff } from '@/lib/studyDay';
import type { FsrsSettings } from './params';

export type Nota = 1 | 2 | 3 | 4;

export type CartaoFsrs = {
  state?: number;
  stability?: number;
  difficulty?: number;
  reps?: number;
  lapses?: number;
  scheduled_days?: number;
  dueDate?: string | null;
  lastReview?: string | null;
};

export type Resultado = {
  stability: number;
  difficulty: number;
  retrievability: number | null; // antes da resposta; null se novo
  elapsed_days: number;
  scheduledDays: number;
  dueDate: string;
  state: number;
};

const motor = (s: FsrsSettings) =>
  fsrs(
    generatorParameters({
      w: s.fsrs_params.w,
      request_retention: s.retention,
      maximum_interval: s.maximum_interval,
      enable_fuzz: false,
      enable_short_term: true,
      learning_steps: [],
      relearning_steps: [],
    }),
  );

/** O ts-fsrs conta dias em UTC: ele só recebe o meio-dia UTC do dia de estudo. */
function syn(data: Date | string, dayStart: number): Date {
  const [a, m, d] = studyDay(data, dayStart).split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d, 12));
}

const ehNovo = (c: CartaoFsrs) => !c.state || !((c.stability ?? 0) > 0);

const limitar = (dias: number, max: number) => Math.min(max, Math.max(1, Math.round(dias)));

function entrada(c: CartaoFsrs, now: Date, s: FsrsSettings): any {
  const agora = syn(now, s.day_start);
  if (ehNovo(c)) return createEmptyCard(agora);
  const ultima = c.lastReview ? syn(c.lastReview, s.day_start) : agora;
  return {
    due: agora,
    stability: c.stability,
    difficulty: c.difficulty || 5,
    elapsed_days: 0,
    scheduled_days: c.scheduled_days || 0,
    learning_steps: 0,
    reps: c.reps || 0,
    lapses: c.lapses || 0,
    state: 2, // 1 e 3 são do app; para o ts-fsrs a memória é a mesma
    last_review: ultima,
  };
}

/** Chance de lembrar agora (0 a 1); null se o cartão é novo. */
export function retrievability(c: CartaoFsrs, now: Date, s: FsrsSettings): number | null {
  if (ehNovo(c)) return null;
  return motor(s).get_retrievability(entrada(c, now, s), syn(now, s.day_start), false) as number;
}

export function answer(c: CartaoFsrs, nota: Nota, now: Date, s: FsrsSettings): Resultado {
  const { card } = motor(s).next(entrada(c, now, s), syn(now, s.day_start), nota);
  const errou = nota === 1;
  const dias = errou ? 0 : limitar(card.scheduled_days, s.maximum_interval);
  return {
    stability: card.stability,
    difficulty: card.difficulty,
    retrievability: retrievability(c, now, s),
    elapsed_days: ehNovo(c) || !c.lastReview ? 0 : studyDayDiff(lerData(c.lastReview), now, s.day_start),
    scheduledDays: dias,
    dueDate: errou ? now.toISOString() : dueAtStudyDay(studyDay(now, s.day_start), dias, s.day_start),
    state: errou ? (c.state === 2 || c.state === 3 ? 3 : 1) : 2,
  };
}

export function preview(c: CartaoFsrs, now: Date, s: FsrsSettings): Record<Nota, Resultado> {
  return { 1: answer(c, 1, now, s), 2: answer(c, 2, now, s), 3: answer(c, 3, now, s), 4: answer(c, 4, now, s) };
}

export function intervalFromStability(estabilidade: number, s: FsrsSettings): number {
  return limitar(estabilidade * motor(s).calculate_interval_modifier(s.retention), s.maximum_interval);
}
