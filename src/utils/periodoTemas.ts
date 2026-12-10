// src/utils/periodoTemas.ts
// Cálculos de período (semana/mês) do Cronograma de temas, sempre em data LOCAL.
// NUNCA usar toISOString() aqui: ele converte para UTC e, à noite no Brasil, "pula" para o dia seguinte.

import { localDateStr } from "./date";
import type { PeriodType, StudyThemeTimeline } from "@/types/study-plan";

/** Cópia da data ao meio-dia local: longe da virada do dia, então somar dias nunca cai no dia errado. */
function meioDiaLocal(data: Date): Date {
  return new Date(data.getFullYear(), data.getMonth(), data.getDate(), 12, 0, 0);
}

/** "AAAA-MM-DD" → data local ao meio-dia. */
function lerDataLocal(iso: string): Date {
  const [ano, mes, dia] = iso.split("-").map(Number);
  return new Date(ano, mes - 1, dia, 12, 0, 0);
}

/** Segunda-feira (local) da semana da data. Domingo pertence à semana que termina nele. */
export function segundaDaSemanaLocal(data: Date = new Date()): string {
  const d = meioDiaLocal(data);
  const dia = d.getDay(); // 0 = domingo
  d.setDate(d.getDate() + (dia === 0 ? -6 : 1 - dia));
  return localDateStr(d);
}

/** Dia 1 (local) do mês da data. */
export function primeiroDiaDoMesLocal(data: Date = new Date()): string {
  return localDateStr(new Date(data.getFullYear(), data.getMonth(), 1, 12, 0, 0));
}

/** Início do período (semana ou mês) que contém a data. */
export function inicioDoPeriodo(data: Date, tipo: PeriodType): string {
  return tipo === "month" ? primeiroDiaDoMesLocal(data) : segundaDaSemanaLocal(data);
}

/** Último dia do período que começa em `inicio` (semana: início + 6; mês: último dia do mês). */
export function fimDoPeriodo(inicio: string, tipo: PeriodType): string {
  const d = lerDataLocal(inicio);
  if (tipo === "month") {
    return localDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12, 0, 0));
  }
  d.setDate(d.getDate() + 6);
  return localDateStr(d);
}

/** Início do período anterior (delta = -1) ou seguinte (delta = 1). */
export function moverPeriodo(inicio: string, tipo: PeriodType, delta: number): string {
  const d = lerDataLocal(inicio);
  if (tipo === "month") {
    return localDateStr(new Date(d.getFullYear(), d.getMonth() + delta, 1, 12, 0, 0));
  }
  d.setDate(d.getDate() + delta * 7);
  return localDateStr(d);
}

/**
 * Em que tipo a tela deve abrir. Só conta período que tem tema.
 * Só semanas → semana. Só meses → mês. Os dois, ou nenhum → semana.
 */
export function escolherTipoInicial(
  timelines: ReadonlyArray<Pick<StudyThemeTimeline, "period_type" | "themes">>,
): PeriodType {
  const comTema = timelines.filter((t) => Array.isArray(t.themes) && t.themes.length > 0);
  const temSemana = comTema.some((t) => t.period_type === "week");
  const temMes = comTema.some((t) => t.period_type === "month");
  if (temMes && !temSemana) return "month";
  return "week";
}
