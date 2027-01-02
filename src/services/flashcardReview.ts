// Histórico de respostas dos flashcards (etapa D / P5): formato local e montagem da linha.
import { localDateStr } from '@/utils/date';
import { uid } from '@/utils/helpers';
import type { Rating } from '@/lib/fsrs/types';

const texto = { type: 'string' } as const;
const inteiro = { type: 'integer' } as const;
const numeroOuNulo = { type: ['number', 'null'] } as const;
const id = { type: 'string', maxLength: 100 } as const;

export const flashcardReviewSchema: any = {
  title: 'flashcard review schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id, user_id: id, card_id: id,
    deck_id: texto,
    rating: inteiro,
    kind: texto,
    reviewed_at: texto,
    study_day: texto,
    elapsed_days: inteiro,
    last_scheduled_days: inteiro,
    scheduled_days: inteiro,
    state_before: inteiro,
    state_after: inteiro,
    stability: numeroOuNulo,
    difficulty: numeroOuNulo,
    retrievability: numeroOuNulo,
    duration_ms: inteiro,
    session_id: texto,
    lapse_counted: { type: 'boolean' },
    undone: { type: 'boolean' },
    card_before: { type: 'object', additionalProperties: true },
    updated_at: texto,
    server_updated_at: texto,
    isDeleted: { type: 'boolean' },
  },
  required: ['id', 'user_id', 'card_id', 'reviewed_at'],
  indexes: ['user_id', 'card_id'],
};

export const NOTA: Record<Rating, number> = { again: 1, hard: 2, good: 3, easy: 4 };
const NOMES: Record<number, { rating: string; color: string }> = {
  1: { rating: 'Errei', color: 'text-red-500' },
  2: { rating: 'Difícil', color: 'text-orange-500' },
  3: { rating: 'Bom', color: 'text-green-600' },
  4: { rating: 'Fácil', color: 'text-blue-500' },
};

const CAMPOS_ANTES = [
  'difficulty', 'stability', 'retrievability', 'dueDate', 'reps',
  'lapses', 'state', 'elapsed_days', 'scheduled_days', 'lastReview',
];

export type ExtrasDaResposta = { sessionId?: string; durationMs?: number };

const int = (v: unknown): number => Math.round(Number(v) || 0);
const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

/** Uma linha de histórico. `antes` é o documento do cartão ANTES da resposta. */
export function montarRevisao(
  antes: any,
  depois: { state?: number; scheduled_days?: number; stability?: number; difficulty?: number },
  rating: Rating,
  extras: ExtrasDaResposta = {},
  agora: Date = new Date(),
) {
  const anterior = antes.lastReview ? Date.parse(antes.lastReview) : NaN;
  const cardBefore: Record<string, unknown> = {};
  for (const campo of CAMPOS_ANTES) cardBefore[campo] = antes[campo] ?? null;

  return {
    id: uid(),
    user_id: antes.user_id as string,
    card_id: antes.id as string,
    deck_id: (antes.deck_id ?? '') as string,
    rating: NOTA[rating],
    kind: 'review',
    reviewed_at: agora.toISOString(),
    study_day: localDateStr(agora),
    elapsed_days: Number.isNaN(anterior)
      ? 0
      : Math.max(0, Math.floor((agora.getTime() - anterior) / 86_400_000)),
    last_scheduled_days: int(antes.scheduled_days),
    scheduled_days: int(depois.scheduled_days),
    state_before: int(antes.state),
    state_after: int(depois.state),
    stability: num(depois.stability),
    difficulty: num(depois.difficulty),
    retrievability: null,
    duration_ms: Math.min(60_000, Math.max(0, int(extras.durationMs))),
    session_id: extras.sessionId ?? '',
    lapse_counted: NOTA[rating] === 1,
    undone: false,
    card_before: cardBefore,
    updated_at: agora.toISOString(),
    isDeleted: false,
  };
}

/** Linhas do histórico prontas para a tela, da mais antiga para a mais nova. */
export function formatarHistorico(linhas: any[]) {
  return linhas
    .filter((l) => !l.isDeleted && !l.undone)
    .sort((a, b) => Date.parse(a.reviewed_at) - Date.parse(b.reviewed_at))
    .map((l) => ({
      reviewed_at: l.reviewed_at as string,
      data: new Date(l.reviewed_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }),
      rating: NOMES[l.rating]?.rating ?? '—',
      color: NOMES[l.rating]?.color,
    }));
}
