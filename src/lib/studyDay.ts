// Dia de estudo: começa às `dayStart` horas (padrão 4h). Só aritmética de data local.
import { localDateStr, parseLocalDate } from '@/utils/date';

/**
 * A coluna dueDate do banco não guarda fuso: o app grava em UTC e o "Z" se perde.
 * Texto com hora e sem fuso é lido como UTC.
 */
export function lerData(valor: string | Date): Date {
  if (valor instanceof Date) return new Date(valor.getTime());
  const semFuso = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(valor);
  return semFuso ? new Date(valor.replace(' ', 'T') + 'Z') : new Date(valor);
}

export function studyDay(date: Date | string, dayStart: number): string {
  const d = lerData(date);
  if (d.getHours() < dayStart) d.setDate(d.getDate() - 1);
  return localDateStr(d);
}

export function startOfStudyDay(dia: string, dayStart: number): Date {
  const d = parseLocalDate(dia);
  d.setHours(dayStart, 0, 0, 0);
  return d;
}

export function dueAtStudyDay(dia: string, n: number, dayStart: number): string {
  const d = startOfStudyDay(dia, dayStart);
  d.setDate(d.getDate() + n);
  return d.toISOString();
}

function numeroDoDia(dia: string): number {
  const [a, m, d] = dia.split('-').map(Number);
  return Date.UTC(a, m - 1, d) / 86_400_000;
}

/** Dias de estudo entre `a` e `b` (nunca negativo). */
export function studyDayDiff(a: Date | string, b: Date | string, dayStart: number): number {
  return Math.max(0, numeroDoDia(studyDay(b, dayStart)) - numeroDoDia(studyDay(a, dayStart)));
}

export function isDue(
  card: { state?: number; dueDate?: string | null; suspended?: boolean; isDeleted?: boolean },
  now: Date,
  dayStart: number,
): boolean {
  if (card.suspended || card.isDeleted) return false;
  if (!card.state) return true;
  if (!card.dueDate) return true;
  return studyDay(card.dueDate, dayStart) <= studyDay(now, dayStart);
}
