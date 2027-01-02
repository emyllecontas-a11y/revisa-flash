// src/lib/fsrs/preview.ts
// Prévia dos prazos de cada botão (etapa B / P4). Não grava nada.

import type { FSRSScheduler } from './scheduler';
import type { CardState, Rating } from './types';

/** Conversão do documento do cartão para a entrada do algoritmo (usada também na resposta). */
export function paraCardState(doc: any): CardState {
  return {
    id: doc.id,
    deck_id: doc.deck_id,
    front: doc.front,
    back: doc.back,
    due: doc.dueDate,
    stability: doc.stability || 1.0,
    difficulty: doc.difficulty || 5.0,
    elapsed_days: doc.elapsed_days || 0,
    scheduled_days: doc.scheduled_days || 1,
    reps: doc.reps || 0,
    lapses: doc.lapses || 0,
    state: doc.state || 0,
    lastReview: doc.lastReview || null,
    created_at: doc.createdAt,
    updated_at: doc.updated_at || doc.updatedAt,
  };
}

export interface Previsao {
  dias: number;
  data: string; // ISO
}

export function preverIntervalos(doc: any, scheduler: FSRSScheduler): Record<Rating, Previsao> {
  const prever = (rating: Rating): Previsao => {
    const { card } = scheduler.review(paraCardState(doc), rating);
    return { dias: card.scheduled_days, data: card.due as string };
  };
  return { again: prever('again'), hard: prever('hard'), good: prever('good'), easy: prever('easy') };
}

export function textoDias(dias: number): string {
  return dias === 1 ? '1 dia' : `${dias} dias`;
}

/** "dd/mm" no horário local. */
export function textoData(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}
