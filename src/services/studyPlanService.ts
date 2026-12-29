// src/services/studyPlanService.ts
// Serviço base para o Plano de Estudos Inteligente (4 camadas)
// Usa RxDB local (reativo via .subscribe()) e sincroniza com Supabase via enqueueOperation

import { comDesfazer, desfazer } from './desfazerService';
import { marcarMovida } from '@/utils/atividadeAtrasada';
import { ehLembrete } from '@/utils/pausa';
import type { StudyPlanEvent } from '@/types/study-plan';
import { getDb } from '@/lib/db';
import { enqueueOperation } from './queueService';
import { uid } from '@/utils/helpers';
import { updateTopicStatusAndRevisions } from './topicService';
import { resolverTemaDoDia, disciplinaDaTarefa } from '@/utils/temaDoDia';
import { disciplinaDaTarefaCasaComTema, normalizarChave } from '@/lib/cronogramaApelidos';
import type {
  StudyTask,
  StudyThemeTimeline,
  StudyDailyLesson,
  StudyWeeklyBlock,
  StudyExtraEvent,
  StudyOccurrence,
  StudyPlanPause,
  ActivityType,
  ThemeRule,
  PeriodType,
  OccurrenceStatus,
  SourceType,
  Weekday,
} from '@/types/study-plan';
import { localDateStr } from '@/utils/date';

// Re-export types for consumers
export type {
  StudyTask,
  StudyThemeTimeline,
  StudyDailyLesson,
  StudyWeeklyBlock,
  StudyExtraEvent,
  StudyOccurrence,
  StudyPlanPause,
  ActivityType,
  ThemeRule,
  PeriodType,
  OccurrenceStatus,
  SourceType,
  Weekday,
};

// ============================================================
// HELPERS
// ============================================================

function nowISO(): string {
  return new Date().toISOString();
}

function getCurrentUserId(): string | null {
  try {
    return localStorage.getItem('revisaflash_user_id');
  } catch {
    return null;
  }
}

async function assertUserId(): Promise<string> {
  const userId = getCurrentUserId();
  if (!userId) throw new Error('Usuário não autenticado');
  return userId;
}

/**
 * Busca um documento pelo id (chave primária) e confere se é do usuário.
 * NÃO usar findOne({ selector: { id, user_id } }): no RxDB 14.0.0 (versão do
 * package-lock) com Dexie, juntar o id com outro campo gera
 * IDBKeyRange.bound(x, x, true, true) e o navegador lança
 * "DataError: ... lower key and upper key are equal and one of the bounds is open".
 * findOne(id) usa o atalho de busca por chave primária e não monta esse intervalo.
 */
async function findOwnDoc(collection: any, id: string, userId: string): Promise<any | null> {
  const doc = await collection.findOne(id).exec();
  if (!doc || doc.toJSON().user_id !== userId) return null;
  return doc;
}

// ============================================================
// STUDY TASKS (Camada 2 - Biblioteca)
// ============================================================

export async function createStudyTask(data: Omit<StudyTask, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'isDeleted'>): Promise<StudyTask> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  const task: StudyTask = {
    id: uid(),
    user_id: userId,
    ...data,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  };

  await db.study_tasks.insert(task);
  await enqueueOperation('create', 'study_tasks', task);
  return task;
}

export async function updateStudyTask(id: string, data: Partial<Omit<StudyTask, 'id' | 'user_id' | 'created_at'>>): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_tasks, id, userId);
  if (!doc) throw new Error('Tarefa não encontrada');

  const updated = { ...doc.toJSON(), ...data, updated_at: nowISO() };
  await doc.patch(updated);
  await enqueueOperation('update', 'study_tasks', updated);
}

export async function deleteStudyTask(id: string): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_tasks, id, userId);
  if (!doc) throw new Error('Tarefa não encontrada');

  // Espelha localmente o ON DELETE CASCADE do Supabase: blocos semanais, eventos extras
  // e ocorrências futuras dessa tarefa saem da grade (senão ficam "órfãos" no RxDB).
  // Só local: não mexe em updated_at nem enfileira nada, para o sync não reenviar ao
  // servidor filhos de uma tarefa que lá já foi apagada (o CASCADE remoto cuida deles).
  // Ocorrências passadas ficam como histórico (já guardam task_name/task_color).
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const hojeStr = localDateStr(hoje);

  const filhos = [
    ...(await db.study_weekly_blocks.find({
      selector: { user_id: userId, task_id: id, isDeleted: { $ne: true } },
    }).exec()),
    ...(await db.study_extra_events.find({
      selector: { user_id: userId, task_id: id, isDeleted: { $ne: true } },
    }).exec()),
    ...(await db.study_occurrences.find({
      selector: { user_id: userId, task_id: id, isDeleted: { $ne: true } },
    }).exec()).filter((o: any) => String(o.get('occurrence_date') ?? '') >= hojeStr),
  ];
  for (const filho of filhos) {
    await filho.patch({ isDeleted: true });
  }

  await doc.patch({ isDeleted: true, updated_at: nowISO() });
  await enqueueOperation('delete', 'study_tasks', { id });
}

export async function getStudyTasks(userId?: string): Promise<StudyTask[]> {
  const uid = userId || (await assertUserId());
  const db = await getDb();

  const docs = await db.study_tasks.find({
    selector: { user_id: uid, isDeleted: { $ne: true } },
  }).exec();

  return docs.map(d => d.toJSON() as StudyTask);
}

/**
 * Busca tarefa por nome (case-insensitive), ignorando isDeleted=true.
 * Filtra em JavaScript para evitar depender de regex no selector do RxDB.
 */
export async function findStudyTaskByName(userId: string, name: string): Promise<StudyTask | null> {
  const db = await getDb();
  const searchName = name.trim().toLowerCase();

  const docs = await db.study_tasks.find({
    selector: { user_id: userId, isDeleted: { $ne: true } },
  }).exec();

  for (const doc of docs) {
    const task = doc.toJSON() as StudyTask;
    if (task.name.trim().toLowerCase() === searchName) {
      return task;
    }
  }
  return null;
}

/**
 * Upsert idempotente de StudyTask pelo nome.
 * Recebe dados sem id/user_id/created_at/updated_at/isDeleted.
 * Converte duration_min (do parser) para default_duration_min (do StudyTask).
 * Retorna { action, task } onde action = 'created' | 'updated' | 'skipped'.
 */
export async function upsertStudyTaskByName(data: {
  name: string;
  activity_type: string;
  duration_min: number;
  color: string;
  theme_rule: string;
  /** Disciplina da tarefa (ex.: "Português"). Quando omitida, mantém a que já existe. */
  discipline?: string | null;
}): Promise<{ action: 'created' | 'updated' | 'skipped'; task: StudyTask }> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  const existing = await findStudyTaskByName(userId, data.name);

  // Converter duration_min para default_duration_min
  const taskData: Omit<StudyTask, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'isDeleted'> = {
    name: data.name.trim(),
    activity_type: data.activity_type as ActivityType,
    default_duration_min: data.duration_min,
    color: data.color,
    theme_rule: data.theme_rule as ThemeRule,
    discipline: data.discipline !== undefined ? data.discipline : (existing?.discipline ?? null),
  };

  if (existing) {
    // Verificar se houve mudança nos campos relevantes
    const changed =
      existing.activity_type !== taskData.activity_type ||
      existing.default_duration_min !== taskData.default_duration_min ||
      existing.color !== taskData.color ||
      existing.theme_rule !== taskData.theme_rule ||
      (existing.discipline ?? null) !== (taskData.discipline ?? null);

    if (!changed) {
      return { action: 'skipped', task: existing };
    }

    // Atualizar
    const updated = { ...existing, ...taskData, updated_at: now };
    await db.study_tasks.findOne({ selector: { id: existing.id } }).exec().then(doc => {
      if (doc) doc.patch(updated);
    });
    await enqueueOperation('update', 'study_tasks', updated);
    return { action: 'updated', task: updated };
  }

  // Criar nova
  const newTask: StudyTask = {
    id: uid(),
    user_id: userId,
    ...taskData,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  };

  await db.study_tasks.insert(newTask);
  await enqueueOperation('create', 'study_tasks', newTask);
  return { action: 'created', task: newTask };
}

export function subscribeStudyTasks(userId: string, callback: (tasks: StudyTask[]) => void): () => void {
  let unsub: (() => void) | null = null;

  (async () => {
    const db = await getDb();
    if (!db.collections?.study_tasks) return;

    // Initial load
    const initial = await db.study_tasks.find({
      selector: { user_id: userId, isDeleted: { $ne: true } },
    }).exec();
    callback(initial.map(d => d.toJSON() as StudyTask));

    // Subscribe to changes
    const subscription = db.collections.study_tasks.$.subscribe(() => {
      db.study_tasks.find({
        selector: { user_id: userId, isDeleted: { $ne: true } },
      }).exec().then(docs => {
        callback(docs.map(d => d.toJSON() as StudyTask));
      });
    });

    unsub = () => subscription.unsubscribe();
  })();

  return () => { if (unsub) unsub(); };
}

// ============================================================
// STUDY THEME TIMELINES (Camada 1 - Linha do Tempo)
// ============================================================

export async function createStudyThemeTimeline(data: Omit<StudyThemeTimeline, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'isDeleted'>): Promise<StudyThemeTimeline> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  const timeline: StudyThemeTimeline = {
    id: uid(),
    user_id: userId,
    ...data,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  };

  await db.study_theme_timelines.insert(timeline);
  await enqueueOperation('create', 'study_theme_timelines', timeline);
  return timeline;
}

export async function updateStudyThemeTimeline(id: string, data: Partial<Omit<StudyThemeTimeline, 'id' | 'user_id' | 'created_at'>>): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_theme_timelines, id, userId);
  if (!doc) throw new Error('Linha do tempo não encontrada');

  const updated = { ...doc.toJSON(), ...data, updated_at: nowISO() };
  await doc.patch(updated);
  await enqueueOperation('update', 'study_theme_timelines', updated);
}

export async function upsertStudyThemeTimeline(data: Omit<StudyThemeTimeline, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'isDeleted'>): Promise<StudyThemeTimeline> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  // Try to find existing
  const existing = await db.study_theme_timelines.findOne({
    selector: { user_id: userId, period_type: data.period_type, period_start: data.period_start, isDeleted: { $ne: true } },
  }).exec();

  if (existing) {
    const updated = { ...existing.toJSON(), ...data, themes: data.themes, updated_at: now };
    await existing.patch(updated);
    await enqueueOperation('update', 'study_theme_timelines', updated);
    return updated as StudyThemeTimeline;
  }

  // Create new
  const timeline: StudyThemeTimeline = {
    id: uid(),
    user_id: userId,
    ...data,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  };

  await db.study_theme_timelines.insert(timeline);
  await enqueueOperation('create', 'study_theme_timelines', timeline);
  return timeline;
}

export async function deleteStudyThemeTimeline(id: string): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_theme_timelines, id, userId);
  if (!doc) throw new Error('Linha do tempo não encontrada');

  await doc.patch({ isDeleted: true, updated_at: nowISO() });
  await enqueueOperation('delete', 'study_theme_timelines', { id });
}

export async function getStudyThemeTimelines(userId?: string): Promise<StudyThemeTimeline[]> {
  const uid = userId || (await assertUserId());
  const db = await getDb();

  const docs = await db.study_theme_timelines.find({
    selector: { user_id: uid, isDeleted: { $ne: true } },
  }).exec();

  return docs.map(d => d.toJSON() as StudyThemeTimeline);
}

export function subscribeStudyThemeTimelines(userId: string, callback: (timelines: StudyThemeTimeline[]) => void): () => void {
  let unsub: (() => void) | null = null;

  (async () => {
    const db = await getDb();
    if (!db.collections?.study_theme_timelines) return;

    const initial = await db.study_theme_timelines.find({
      selector: { user_id: userId, isDeleted: { $ne: true } },
    }).exec();
    callback(initial.map(d => d.toJSON() as StudyThemeTimeline));

    const subscription = db.collections.study_theme_timelines.$.subscribe(() => {
      db.study_theme_timelines.find({
        selector: { user_id: userId, isDeleted: { $ne: true } },
      }).exec().then(docs => {
        callback(docs.map(d => d.toJSON() as StudyThemeTimeline));
      });
    });

    unsub = () => subscription.unsubscribe();
  })();

  return () => { if (unsub) unsub(); };
}

// ============================================================
// STUDY WEEKLY BLOCKS (Camada 3 - Padrão Semanal)
// ============================================================

export async function createStudyWeeklyBlock(data: Omit<StudyWeeklyBlock, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'isDeleted'>): Promise<StudyWeeklyBlock> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  const block: StudyWeeklyBlock = {
    id: uid(),
    user_id: userId,
    ...data,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  };

  await db.study_weekly_blocks.insert(block);
  await enqueueOperation('create', 'study_weekly_blocks', block);
  return block;
}

export async function updateStudyWeeklyBlock(id: string, data: Partial<Omit<StudyWeeklyBlock, 'id' | 'user_id' | 'created_at'>>): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_weekly_blocks, id, userId);
  if (!doc) throw new Error('Bloco semanal não encontrado');

  const updated = { ...doc.toJSON(), ...data, updated_at: nowISO() };
  await doc.patch(updated);
  await enqueueOperation('update', 'study_weekly_blocks', updated);
}

export async function deleteStudyWeeklyBlock(id: string): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_weekly_blocks, id, userId);
  if (!doc) throw new Error('Bloco semanal não encontrado');

  await doc.patch({ isDeleted: true, updated_at: nowISO() });
  await enqueueOperation('delete', 'study_weekly_blocks', { id });
}

/**
 * Atualiza uma série de blocos semanais "a partir de hoje" (semântica da seção 5 da ETAPA 4).
 * - A versão antiga recebe effective_until = ontem
 * - Uma NOVA versão é criada com os novos valores e effective_from = hoje
 * - Ocorrências passadas (status/overrides) continuam vinculadas ao source_id antigo
 */
export async function updateWeeklyBlockSeriesFromToday(
  blockId: string,
  cambios: Partial<Omit<StudyWeeklyBlock, 'id' | 'user_id' | 'created_at' | 'effective_from' | 'effective_until'>>
): Promise<StudyWeeklyBlock> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  // Buscar bloco original
  const originalDoc = await findOwnDoc(db.study_weekly_blocks, blockId, userId);
  if (!originalDoc) throw new Error('Bloco semanal não encontrado');
  const original = originalDoc.toJSON() as StudyWeeklyBlock;

  // Data de hoje (sem horário)
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const hojeStr = localDateStr(hoje);

  // Ontem
  const ontem = new Date(hoje);
  ontem.setDate(ontem.getDate() - 1);
  const ontemStr = localDateStr(ontem);

  // 1. Encerrar versão antiga: definir effective_until = ontem
  const oldUpdated = { ...original, effective_until: ontemStr, updated_at: now };
  await originalDoc.patch(oldUpdated);
  await enqueueOperation('update', 'study_weekly_blocks', oldUpdated);

  // 2. Criar NOVA versão com effective_from = hoje e os cambios
  const novoBloco: StudyWeeklyBlock = {
    id: uid(),
    user_id: userId,
    task_id: cambios.task_id ?? original.task_id,
    weekday: (cambios.weekday ?? original.weekday) as Weekday,
    start_time: cambios.start_time ?? original.start_time,
    end_time: cambios.end_time ?? original.end_time,
    effective_from: hojeStr,
    effective_until: null,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  };

  await db.study_weekly_blocks.insert(novoBloco);
  await enqueueOperation('create', 'study_weekly_blocks', novoBloco);

  return novoBloco;
}

/**
 * Encerra uma série de blocos semanais "a partir de hoje" (exclusão de série preservando passado).
 * - A versão antiga recebe effective_until = ontem + isDeleted = true
 * - Ocorrências passadas permanecem intactas vinculadas ao source_id antigo
 */
export async function closeWeeklyBlockSeriesFromToday(blockId: string): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  // Buscar bloco original
  const originalDoc = await findOwnDoc(db.study_weekly_blocks, blockId, userId);
  if (!originalDoc) throw new Error('Bloco semanal não encontrado');
  const original = originalDoc.toJSON() as StudyWeeklyBlock;

  // Data de hoje (sem horário)
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const hojeStr = localDateStr(hoje);

  // Ontem
  const ontem = new Date(hoje);
  ontem.setDate(ontem.getDate() - 1);
  const ontemStr = localDateStr(ontem);

  // Encerrar versão antiga: effective_until = ontem + isDeleted = true
  const closedVersion = { ...original, effective_until: ontemStr, isDeleted: true, updated_at: now };
  await originalDoc.patch(closedVersion);
  await enqueueOperation('update', 'study_weekly_blocks', closedVersion);
}

export async function getStudyWeeklyBlocks(userId?: string): Promise<StudyWeeklyBlock[]> {
  const uid = userId || (await assertUserId());
  const db = await getDb();

  const docs = await db.study_weekly_blocks.find({
    selector: { user_id: uid, isDeleted: { $ne: true } },
  }).exec();

  return docs.map(d => d.toJSON() as StudyWeeklyBlock);
}

/**
 * Busca bloco semanal pela chave de negócio (task_id + weekday + start_time + effective_from),
 * ignorando isDeleted=true.
 */
export async function findStudyWeeklyBlock(
  userId: string,
  task_id: string,
  weekday: number,
  start_time: string,
  effective_from: string
): Promise<StudyWeeklyBlock | null> {
  const db = await getDb();

  const docs = await db.study_weekly_blocks.find({
    selector: { user_id: userId, isDeleted: { $ne: true } },
  }).exec();

  for (const doc of docs) {
    const block = doc.toJSON() as StudyWeeklyBlock;
    if (
      block.task_id === task_id &&
      block.weekday === weekday &&
      block.start_time === start_time &&
      block.effective_from === effective_from
    ) {
      return block;
    }
  }
  return null;
}

/**
 * Upsert idempotente de StudyWeeklyBlock pela chave de negócio.
 * Chave = task_id + weekday + start_time + effective_from.
 * Se mudou end_time, atualiza; senão pula; senão cria.
 * Retorna { action, block } onde action = 'created' | 'updated' | 'skipped'.
 */
/**
 * Procura um bloco semanal que ainda esteja valendo (sem fim, ou com fim a partir de `hoje`)
 * com a mesma tarefa, dia da semana e horário de início — independente da data de início.
 * Usado pelo importador de cronograma para não duplicar blocos ao importar de novo.
 */
export async function findActiveWeeklyBlock(
  task_id: string,
  weekday: number,
  start_time: string,
  hoje: string,
): Promise<StudyWeeklyBlock | null> {
  const userId = await assertUserId();
  const db = await getDb();
  const docs = await db.study_weekly_blocks.find({
    selector: { user_id: userId, isDeleted: { $ne: true } },
  }).exec();

  const hhmm = (t: string) => (t || '').slice(0, 5);
  for (const doc of docs) {
    const block = doc.toJSON() as StudyWeeklyBlock;
    if (
      block.task_id === task_id &&
      block.weekday === weekday &&
      hhmm(block.start_time) === hhmm(start_time) &&
      (!block.effective_until || block.effective_until >= hoje)
    ) {
      return block;
    }
  }
  return null;
}

export async function upsertStudyWeeklyBlock(data: {
  task_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
  effective_from: string;
  effective_until?: string | null;
}): Promise<{ action: 'created' | 'updated' | 'skipped'; block: StudyWeeklyBlock }> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  const existing = await findStudyWeeklyBlock(
    userId,
    data.task_id,
    data.weekday,
    data.start_time,
    data.effective_from
  );

  const blockData = {
    task_id: data.task_id,
    weekday: data.weekday as Weekday,
    start_time: data.start_time,
    end_time: data.end_time,
    effective_from: data.effective_from,
    effective_until: data.effective_until ?? null,
  };

  if (existing) {
    // Verificar se houve mudança (apenas end_time é mutável nessa chave)
    const changed = existing.end_time !== blockData.end_time || existing.effective_until !== blockData.effective_until;

    if (!changed) {
      return { action: 'skipped', block: existing };
    }

    // Atualizar
    const updated = { ...existing, ...blockData, updated_at: now };
    await db.study_weekly_blocks.findOne({ selector: { id: existing.id } }).exec().then(doc => {
      if (doc) doc.patch(updated);
    });
    await enqueueOperation('update', 'study_weekly_blocks', updated);
    return { action: 'updated', block: updated };
  }

  // Criar novo
  const newBlock: StudyWeeklyBlock = {
    id: uid(),
    user_id: userId,
    ...blockData,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  };

  await db.study_weekly_blocks.insert(newBlock);
  await enqueueOperation('create', 'study_weekly_blocks', newBlock);
  return { action: 'created', block: newBlock };
}

export function subscribeStudyWeeklyBlocks(userId: string, callback: (blocks: StudyWeeklyBlock[]) => void): () => void {
  let unsub: (() => void) | null = null;

  (async () => {
    const db = await getDb();
    if (!db.collections?.study_weekly_blocks) return;

    const initial = await db.study_weekly_blocks.find({
      selector: { user_id: userId, isDeleted: { $ne: true } },
    }).exec();
    callback(initial.map(d => d.toJSON() as StudyWeeklyBlock));

    const subscription = db.collections.study_weekly_blocks.$.subscribe(() => {
      db.study_weekly_blocks.find({
        selector: { user_id: userId, isDeleted: { $ne: true } },
      }).exec().then(docs => {
        callback(docs.map(d => d.toJSON() as StudyWeeklyBlock));
      });
    });

    unsub = () => subscription.unsubscribe();
  })();

  return () => { if (unsub) unsub(); };
}

// ============================================================
// STUDY EXTRA EVENTS (Camada 4 - Exceções)
// ============================================================

export async function createStudyExtraEvent(data: Omit<StudyExtraEvent, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'isDeleted'>): Promise<StudyExtraEvent> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  const event: StudyExtraEvent = {
    id: uid(),
    user_id: userId,
    ...data,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  };

  await db.study_extra_events.insert(event);
  await enqueueOperation('create', 'study_extra_events', event);
  return event;
}

export async function updateStudyExtraEvent(id: string, data: Partial<Omit<StudyExtraEvent, 'id' | 'user_id' | 'created_at'>>): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_extra_events, id, userId);
  if (!doc) throw new Error('Evento extra não encontrado');

  const updated = { ...doc.toJSON(), ...data, updated_at: nowISO() };
  await doc.patch(updated);
  await enqueueOperation('update', 'study_extra_events', updated);
}

export async function deleteStudyExtraEvent(id: string): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_extra_events, id, userId);
  if (!doc) throw new Error('Evento extra não encontrado');

  await doc.patch({ isDeleted: true, updated_at: nowISO() });
  await enqueueOperation('delete', 'study_extra_events', { id });
}

export async function getStudyExtraEvents(userId?: string): Promise<StudyExtraEvent[]> {
  const uid = userId || (await assertUserId());
  const db = await getDb();

  const docs = await db.study_extra_events.find({
    selector: { user_id: uid, isDeleted: { $ne: true } },
  }).exec();

  return docs.map(d => d.toJSON() as StudyExtraEvent);
}

export function subscribeStudyExtraEvents(userId: string, callback: (events: StudyExtraEvent[]) => void): () => void {
  let unsub: (() => void) | null = null;

  (async () => {
    const db = await getDb();
    if (!db.collections?.study_extra_events) return;

    const initial = await db.study_extra_events.find({
      selector: { user_id: userId, isDeleted: { $ne: true } },
    }).exec();
    callback(initial.map(d => d.toJSON() as StudyExtraEvent));

    const subscription = db.collections.study_extra_events.$.subscribe(() => {
      db.study_extra_events.find({
        selector: { user_id: userId, isDeleted: { $ne: true } },
      }).exec().then(docs => {
        callback(docs.map(d => d.toJSON() as StudyExtraEvent));
      });
    });

    unsub = () => subscription.unsubscribe();
  })();

  return () => { if (unsub) unsub(); };
}

// ============================================================
// STUDY OCCURRENCES (Motor - Ocorrências Geradas)
// ============================================================

export async function createStudyOccurrence(data: Omit<StudyOccurrence, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'isDeleted'>): Promise<StudyOccurrence> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  const occurrence: StudyOccurrence = {
    id: uid(),
    user_id: userId,
    ...data,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  };

  await db.study_occurrences.insert(occurrence);
  await enqueueOperation('create', 'study_occurrences', occurrence);
  return occurrence;
}

export async function bulkCreateStudyOccurrences(occurrences: Omit<StudyOccurrence, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'isDeleted'>[]): Promise<StudyOccurrence[]> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  const toInsert = occurrences.map(o => ({
    ...o,
    id: uid(),
    user_id: userId,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  }));

  await db.study_occurrences.bulkInsert(toInsert);
  for (const occ of toInsert) {
    await enqueueOperation('create', 'study_occurrences', occ);
  }

  return toInsert;
}

export async function updateStudyOccurrence(id: string, data: Partial<Omit<StudyOccurrence, 'id' | 'user_id' | 'created_at'>>): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_occurrences, id, userId);
  if (!doc) throw new Error('Ocorrência não encontrada');

  const updated = { ...doc.toJSON(), ...data, updated_at: nowISO() };
  await doc.patch(updated);
  await enqueueOperation('update', 'study_occurrences', updated);
}

export async function updateStudyOccurrenceStatus(id: string, status: OccurrenceStatus): Promise<void> {
  await updateStudyOccurrence(id, { status });
}

export async function deleteStudyOccurrence(id: string): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_occurrences, id, userId);
  if (!doc) throw new Error('Ocorrência não encontrada');

  await doc.patch({ isDeleted: true, updated_at: nowISO() });
  await enqueueOperation('delete', 'study_occurrences', { id });
}

export async function getStudyOccurrencesForDateRange(
  userId: string,
  startDate: string,
  endDate: string
): Promise<StudyOccurrence[]> {
  const db = await getDb();

  const docs = await db.study_occurrences.find({
    selector: {
      user_id: userId,
      occurrence_date: { $gte: startDate, $lte: endDate },
      isDeleted: { $ne: true },
    },
  }).exec();

  return docs.map(d => d.toJSON() as StudyOccurrence);
}

export async function getStudyOccurrencesForWeek(userId: string, weekStart: string): Promise<StudyOccurrence[]> {
  const db = await getDb();

  const start = new Date(weekStart + 'T00:00:00');
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  end.setHours(23, 59, 59, 999);

  const startStr = localDateStr(start);
  const endStr = localDateStr(end);

  return getStudyOccurrencesForDateRange(userId, startStr, endStr);
}

export function subscribeStudyOccurrences(userId: string, callback: (occurrences: StudyOccurrence[]) => void): () => void {
  let unsub: (() => void) | null = null;

  (async () => {
    const db = await getDb();
    if (!db.collections?.study_occurrences) return;

    const initial = await db.study_occurrences.find({
      selector: { user_id: userId, isDeleted: { $ne: true } },
    }).exec();
    callback(initial.map(d => d.toJSON() as StudyOccurrence));

    const subscription = db.collections.study_occurrences.$.subscribe(() => {
      db.study_occurrences.find({
        selector: { user_id: userId, isDeleted: { $ne: true } },
      }).exec().then(docs => {
        callback(docs.map(d => d.toJSON() as StudyOccurrence));
      });
    });

    unsub = () => subscription.unsubscribe();
  })();

  return () => { if (unsub) unsub(); };
}

// ============================================================
// OCORRÊNCIAS: OVERRIDES E EDICÃO INDIVIDUAL (ETAPA 6)
// ============================================================

export interface GeneratedOccurrenceInput {
  source_type?: SourceType;
  sourceType?: SourceType;
  source_id?: string;
  sourceId?: string;
  occurrence_date?: string;
  date?: string;
  start_time?: string;
  startTime?: string;
  end_time?: string;
  endTime?: string;
  task_id?: string;
  taskId?: string;
  task_name?: string;
  taskName?: string;
  task_color?: string;
  taskColor?: string;
  task_activity_type?: ActivityType;
  activityType?: ActivityType;
  theme?: string;
  status?: OccurrenceStatus;
  topic_id?: string | null;
  topicId?: string | null;
  /** Campos extras do evento gerado (disciplina e conteúdo do dia). */
  discipline?: string | null;
  lessonTopic?: string | null;
  lessonDescription?: string | null;
}

/**
 * Procura linha existente por (user_id, source_type, source_id, occurrence_date).
 * Se existe, atualiza; se não existe, cria preenchendo todos os campos a partir da gerada + mudanças.
 * NUNCA duplica linha.
 */
export async function upsertOccurrenceOverride(
  userId: string,
  generatedOccurrence: GeneratedOccurrenceInput,
  changes: {
    status?: OccurrenceStatus;
    override_theme?: string | null;
    start_time?: string;
    end_time?: string;
    is_deleted?: boolean;
  }
): Promise<StudyOccurrence> {
  const db = await getDb();
  const now = nowISO();

  const sourceType = generatedOccurrence.source_type ?? generatedOccurrence.sourceType ?? 'block';
  const sourceId = generatedOccurrence.source_id ?? generatedOccurrence.sourceId ?? '';
  const occDate = generatedOccurrence.occurrence_date ?? generatedOccurrence.date ?? '';

  const existing = await db.study_occurrences.findOne({
    selector: {
      user_id: userId,
      source_type: sourceType,
      source_id: sourceId,
      occurrence_date: occDate,
    },
  }).exec();

  if (existing) {
    const patchData: Record<string, any> = { updated_at: now };
    if (changes.status !== undefined) patchData.status = changes.status;
    if (changes.override_theme !== undefined) patchData.override_theme = changes.override_theme;
    if (changes.start_time !== undefined) patchData.start_time = changes.start_time;
    if (changes.end_time !== undefined) patchData.end_time = changes.end_time;
    if (changes.is_deleted !== undefined) patchData.isDeleted = changes.is_deleted;

    await existing.patch(patchData);
    const updated = existing.toJSON() as StudyOccurrence;
    await enqueueOperation('update', 'study_occurrences', updated);
    return updated;
  }

  const newOcc: StudyOccurrence = {
    id: uid(),
    user_id: userId,
    source_type: sourceType,
    source_id: sourceId,
    occurrence_date: occDate,
    start_time: changes.start_time ?? generatedOccurrence.start_time ?? generatedOccurrence.startTime ?? '08:00',
    end_time: changes.end_time ?? generatedOccurrence.end_time ?? generatedOccurrence.endTime ?? '09:00',
    task_id: generatedOccurrence.task_id ?? generatedOccurrence.taskId ?? '',
    task_name: generatedOccurrence.task_name ?? generatedOccurrence.taskName ?? '',
    task_color: generatedOccurrence.task_color ?? generatedOccurrence.taskColor ?? '#3B82F6',
    task_activity_type: generatedOccurrence.task_activity_type ?? generatedOccurrence.activityType ?? 'other',
    theme: generatedOccurrence.theme ?? '',
    status: changes.status ?? generatedOccurrence.status ?? 'pending',
    override_theme: changes.override_theme !== undefined ? changes.override_theme : null,
    topic_id: generatedOccurrence.topic_id ?? generatedOccurrence.topicId ?? null,
    created_at: now,
    updated_at: now,
    isDeleted: changes.is_deleted ?? false,
  };

  await db.study_occurrences.insert(newOcc);
  await enqueueOperation('create', 'study_occurrences', newOcc);
  return newOcc;
}

// ============================================================
// REGISTRO AUTOMÁTICO PLANO→AGENDA (FASE 3 - M1) — DESATIVADO
// ============================================================
// DESATIVADO: marcar "Feita" NÃO cria mais horas. O horário do plano é só um guia de
// agenda (usado em "planejado" nas estatísticas). As horas reais vêm SOMENTE do
// cronômetro (aba Sessões) e dos registros manuais.
// As funções abaixo continuam no arquivo (e exportadas) para não quebrar importações,
// mas setOccurrenceStatus não chama mais createAutoStudyRecord.
// removeAutoStudyRecord ainda é usada ao desmarcar "Feita", só para limpar registros
// automáticos ANTIGOS (ela só toca registros com autoGenerated=true).

/**
 * Verifica se existe registro manual (autoGenerated=false) com mesmo user_id, date e discipline.
 * Comparação de discipline sem caixa e sem espaços extras.
 */
async function hasManualRecordForDateAndDiscipline(
  userId: string,
  date: string,
  discipline: string
): Promise<boolean> {
  const db = await getDb();
  const normalizedDiscipline = discipline.trim().toLowerCase();

  const docs = await db.study_records.find({
    selector: {
      user_id: userId,
      date: date,
      isDeleted: { $ne: true },
      autoGenerated: { $ne: true },
    },
  }).exec();

  return docs.some((doc) => {
    const record = doc.toJSON() as any;
    return (record.discipline || '').trim().toLowerCase() === normalizedDiscipline;
  });
}

/**
 * DESATIVADO: ninguém chama esta função mais (horas vêm só do cronômetro/manual).
 * Mantida apenas para não quebrar importações e testes. NÃO volte a chamá-la na marcação
 * de "Feita", senão as horas voltam a duplicar.
 *
 * Cria ou atualiza registro de estudo automático a partir de uma ocorrência marcada como "done".
 * Idempotente pela chave composta (user_id, occurrenceSourceType, occurrenceSourceId, occurrenceDate).
 */
export async function createAutoStudyRecord(
  userId: string,
  occurrence: GeneratedOccurrenceInput & { override_theme?: string | null }
): Promise<void> {
  const db = await getDb();

  // Não gerar registro para break/other
  const activityType = occurrence.task_activity_type ?? occurrence.activityType ?? 'other';
  if (activityType === 'break' || activityType === 'other') {
    return;
  }

  const sourceType = occurrence.source_type ?? occurrence.sourceType ?? 'block';
  const sourceId = occurrence.source_id ?? occurrence.sourceId ?? '';
  const occDate = occurrence.occurrence_date ?? occurrence.date ?? '';

  if (!sourceId || !occDate) {
    console.warn('[createAutoStudyRecord] sourceId ou occurrenceDate ausentes', occurrence);
    return;
  }

  // Verificar se já existe registro manual para mesmo date + discipline (regra "manual vence")
  // Disciplina REAL da tarefa (antes gravava o texto do tema, que podia ser a mistura de todas).
  const nomeTarefa = occurrence.task_name ?? occurrence.taskName ?? '';
  const discipline =
    (occurrence.discipline && occurrence.discipline.trim()) ||
    disciplinaDaTarefa({ name: nomeTarefa, discipline: null }) ||
    occurrence.override_theme ||
    occurrence.theme ||
    '';
  if (discipline && await hasManualRecordForDateAndDiscipline(userId, occDate, discipline)) {
    console.log('[createAutoStudyRecord] Registro manual já existe para', occDate, discipline, '- pulando automático');
    return;
  }

  // Calcular duração em minutos com regra de meia-noite
  const startTime = occurrence.start_time ?? occurrence.startTime ?? '08:00';
  const endTime = occurrence.end_time ?? occurrence.endTime ?? '09:00';
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  let startMin = sh * 60 + sm;
  let endMin = eh * 60 + em;
  if (endMin <= startMin) endMin += 24 * 60; // cruzou meia-noite
  const duration = endMin - startMin;

  const now = nowISO();
  const type = activityType === 'theory' ? 'teorico' : 'pratico';

  // Buscar registro automático existente pela chave composta
  const existing = await db.study_records.findOne({
    selector: {
      user_id: userId,
      occurrenceSourceType: sourceType,
      occurrenceSourceId: sourceId,
      occurrenceDate: occDate,
      autoGenerated: true,
    },
  }).exec();

  const recordData = {
    id: existing ? existing.toJSON().id : uid(),
    user_id: userId,
    date: occDate,
    type,
    discipline: discipline,
    topic: (occurrence.lessonTopic && occurrence.lessonTopic.trim()) || nomeTarefa,
    duration,
    material: '',
    questionsCount: 0,
    correctCount: 0,
    wrongCount: 0,
    source: 'plano_automatico',
    observations: 'Gerado automaticamente pelo Plano de Estudos',
    createdAt: existing ? existing.toJSON().createdAt : now,
    updated_at: now,
    isDeleted: false,
    occurrenceSourceType: sourceType,
    occurrenceSourceId: sourceId,
    occurrenceDate: occDate,
    autoGenerated: true,
  };

  if (existing) {
    await existing.patch(recordData);
    await enqueueOperation('update', 'study_records', recordData);
  } else {
    await db.study_records.insert(recordData);
    await enqueueOperation('create', 'study_records', recordData);
  }
}

/**
 * Remove (soft delete) registro automático vinculado a uma ocorrência.
 * Remove SOMENTE registros com autoGenerated=true dessa ocorrência específica.
 */
export async function removeAutoStudyRecord(
  userId: string,
  sourceType: SourceType,
  sourceId: string,
  occurrenceDate: string
): Promise<void> {
  const db = await getDb();

  const existing = await db.study_records.findOne({
    selector: {
      user_id: userId,
      occurrenceSourceType: sourceType,
      occurrenceSourceId: sourceId,
      occurrenceDate: occurrenceDate,
      autoGenerated: true,
    },
  }).exec();

  if (existing) {
    const record = existing.toJSON();
    const deletedRecord = { ...record, isDeleted: true, updated_at: nowISO() };
    await existing.patch(deletedRecord);
    await enqueueOperation('update', 'study_records', deletedRecord);
  }
}

/**
 * Registros antigos criados pelo "Feita" do plano (que duplicavam as horas do cronômetro).
 * Só entram aqui os que têm autoGenerated=true E source='plano_automatico' e ainda não foram apagados.
 */
async function buscarRegistrosAutomaticosDoPlano(userId: string) {
  const db = await getDb();
  const docs = await db.study_records.find({
    selector: {
      user_id: userId,
      isDeleted: { $ne: true },
      autoGenerated: true,
    },
  }).exec();
  return docs.filter((doc) => (doc.toJSON() as any).source === 'plano_automatico');
}

/**
 * Só CONTA (não altera nada): quantos registros automáticos do plano existem e quantos minutos somam.
 */
export async function contarRegistrosAutomaticosDoPlano(
  userId: string
): Promise<{ quantidade: number; minutos: number }> {
  const docs = await buscarRegistrosAutomaticosDoPlano(userId);
  const minutos = docs.reduce((total, doc) => total + (Number((doc.toJSON() as any).duration) || 0), 0);
  return { quantidade: docs.length, minutos };
}

/**
 * Limpeza ÚNICA e reversível: apaga (soft delete: isDeleted=true) todos os registros
 * automáticos do plano. Não toca em registros do cronômetro nem manuais.
 * Idempotente: se rodar de novo, não encontra mais nada para apagar.
 */
export async function limparRegistrosAutomaticosDoPlano(
  userId: string
): Promise<{ quantidade: number; minutos: number }> {
  const docs = await buscarRegistrosAutomaticosDoPlano(userId);
  let quantidade = 0;
  let minutos = 0;

  for (const doc of docs) {
    const record = doc.toJSON() as any;
    const deletedRecord = { ...record, isDeleted: true, updated_at: nowISO() };
    await doc.patch(deletedRecord);
    await enqueueOperation('update', 'study_records', deletedRecord);
    quantidade += 1;
    minutos += Number(record.duration) || 0;
  }

  return { quantidade, minutos };
}

// ============================================================
// "FEITA" → CONTEÚDO + REVISÕES (igual ao registro do Calendário)
// ============================================================

export interface TopicoSincronizado {
  topicId: string;
  nome: string;
  status: 'estudando' | 'revisado';
}

export interface ResultadoSincConteudo {
  /** Tópicos que mudaram de status (vazio quando nada foi alterado). */
  topicos: TopicoSincronizado[];
  /** Por que nada foi feito, quando for útil explicar para a usuária. */
  motivo?: 'nao_e_teoria' | 'sem_topico' | 'varios_topicos' | 'ja_estava_adiantado' | 'erro' | 'revisoes_desfeitas' | 'revisoes_mantidas';
}

const ORDEM_STATUS_TOPICO: Record<string, number> = {
  nao_estudado: 0,
  estudando: 1,
  revisado: 2,
  dominado: 3,
};

/**
 * Ao marcar uma TEORIA (ou "Questões" em dia com aula marcada) como feita:
 *  - tópico "não estudado" → "estudando" (cria a revisão de 1 dia, como o registro do Calendário);
 *  - se esta é a ÚLTIMA aula do tópico (aba "Aulas") → "revisado" (cria as 5 revisões: 1, 7, 15, 30, 60 dias).
 * Nunca retrocede o status. Chamar de novo é seguro (idempotente).
 * Sem aulas por dia, só age se a disciplina tem UM único tópico no período (senão não dá para saber qual foi estudado).
 */
const chaveDesfazer = (o: GeneratedOccurrenceInput) =>
  `occ:${o.source_type ?? o.sourceType}|${o.source_id ?? o.sourceId}|${o.occurrence_date ?? o.date}`;

export async function sincronizarConteudoAoMarcarFeita(
  userId: string,
  occurrence: GeneratedOccurrenceInput & { topicIds?: string[]; originalDate?: string | null },
  /** Dia em que a usuária disse que estudou (YYYY-MM-DD). Sem informar, é hoje. */
  dataInformada?: string,
): Promise<ResultadoSincConteudo> {
  const nenhum = (motivo: ResultadoSincConteudo['motivo']): ResultadoSincConteudo => ({ topicos: [], motivo });

  const activityType = occurrence.task_activity_type ?? occurrence.activityType ?? 'other';
  // Teoria sempre conta. "Questões" só conta em dia com aula marcada (ex.: Português e Matemática,
  // cujo bloco é diagnóstico → questões → vídeo): aí o bloco é o estudo daquele tópico.
  if (activityType !== 'theory' && activityType !== 'questions') return nenhum('nao_e_teoria');

  // Atividade remarcada: a aula é procurada no dia em que estava planejada
  const occDate = occurrence.originalDate ?? occurrence.occurrence_date ?? occurrence.date ?? '';
  if (!occDate) return nenhum('sem_topico');

  const db = await getDb();
  const nomeTarefa = occurrence.task_name ?? occurrence.taskName ?? '';
  const disciplina =
    (occurrence.discipline && occurrence.discipline.trim()) ||
    disciplinaDaTarefa({ name: nomeTarefa, discipline: null });

  const todasAulas = await getStudyDailyLessons(userId);
  const aulasDaDisciplina = todasAulas.filter((l) => disciplinaDaTarefaCasaComTema(disciplina, l.discipline));
  const aulasDoDia = aulasDaDisciplina.filter((l) => l.date === occDate);
  if (activityType === 'questions' && aulasDoDia.length === 0) return nenhum('nao_e_teoria');

  // Tópicos candidatos
  let idsTopicos: string[] = [];
  if (aulasDoDia.length > 0) {
    idsTopicos = [...new Set(aulasDoDia.map((l) => l.topic_id).filter((x): x is string => !!x))];
    if (idsTopicos.length === 0 && occurrence.topicId) idsTopicos = [occurrence.topicId];
  } else {
    const candidatos = occurrence.topicIds ?? [];
    if (candidatos.length > 1) return nenhum('varios_topicos');
    const unico = candidatos[0] ?? occurrence.topic_id ?? occurrence.topicId ?? null;
    if (unico) idsTopicos = [unico];
  }
  if (idsTopicos.length === 0) return nenhum('sem_topico');

  // Data de estudo: o dia em que a usuária marcou como feita (e não o dia planejado),
  // para as revisões contarem a partir de quando o conteúdo foi realmente estudado.
  const hojeStr = localDateStr(new Date());
  const dataEstudo = dataInformada && dataInformada < hojeStr ? dataInformada : hojeStr;

  const alterados: TopicoSincronizado[] = [];
  let algumAdiantado = false;

  for (const topicId of idsTopicos) {
    const doc = await db.topics.findOne({ selector: { id: topicId } }).exec();
    if (!doc) continue;
    const topico = doc.toJSON() as any;
    if (topico.isDeleted === true) continue;

    // Última data em que este tópico tem aula (aba "Aulas")
    const nomeTopico = normalizarChave(topico.name ?? '');
    const aulasDoTopico = aulasDaDisciplina.filter(
      (l) => l.topic_id === topicId || (nomeTopico !== '' && normalizarChave(l.topic) === nomeTopico),
    );
    const ultimaData = aulasDoTopico.reduce((max, l) => (l.date > max ? l.date : max), '');
    const ehUltimaAula = ultimaData !== '' && occDate >= ultimaData;

    const alvo: 'estudando' | 'revisado' = ehUltimaAula ? 'revisado' : 'estudando';
    const atual = ORDEM_STATUS_TOPICO[String(topico.status ?? 'nao_estudado')] ?? 0;
    if (atual >= ORDEM_STATUS_TOPICO[alvo]) {
      algumAdiantado = true;
      continue;
    }

    await comDesfazer(
      chaveDesfazer(occurrence),
      String(topico.name ?? ''),
      [{ tabela: 'topics', selector: { id: topicId } }, { tabela: 'revisoes', selector: { topico_id: topicId } }],
      () => updateTopicStatusAndRevisions(topicId, alvo, userId, dataEstudo),
    );
    alterados.push({ topicId, nome: String(topico.name ?? ''), status: alvo });
  }

  if (alterados.length === 0 && algumAdiantado) return nenhum('ja_estava_adiantado');
  return { topicos: alterados };
}

/**
 * Atalho para alternar ou definir status de uma ocorrência.
 * - Entrar em "done" → só atualiza o Conteúdo e agenda as revisões. NÃO cria horas:
 *   as horas reais vêm só do cronômetro (Sessões) e dos registros manuais.
 * - Sair de "done" → removeAutoStudyRecord, que apenas limpa registros automáticos ANTIGOS
 *   (nunca toca no cronômetro/manual). O status do tópico e as revisões NÃO são desfeitos.
 * `onConteudo` recebe o que mudou no Conteúdo, para a tela avisar a usuária.
 */
export async function setOccurrenceStatus(
  userId: string,
  generatedOccurrence: GeneratedOccurrenceInput,
  status: OccurrenceStatus,
  onConteudo?: (resultado: ResultadoSincConteudo) => void,
  dataEstudo?: string
): Promise<StudyOccurrence> {
  const updated = await upsertOccurrenceOverride(userId, generatedOccurrence, { status });

  // Integração automática Plano→Agenda
  const sourceType = generatedOccurrence.source_type ?? generatedOccurrence.sourceType ?? 'block';
  const sourceId = generatedOccurrence.source_id ?? generatedOccurrence.sourceId ?? '';
  const occDate = generatedOccurrence.occurrence_date ?? generatedOccurrence.date ?? '';

  if (status === 'done') {
    // (Antes aqui era criado um registro de horas com o horário da agenda — removido de propósito,
    //  porque duplicava as horas do cronômetro.)

    // Plano→Conteúdo: uma falha aqui NUNCA pode impedir a marcação como feita.
    try {
      const resultado = await sincronizarConteudoAoMarcarFeita(userId, generatedOccurrence, dataEstudo);
      onConteudo?.(resultado);
    } catch (err) {
      console.error('[setOccurrenceStatus] Falha ao atualizar o Conteúdo (a atividade foi marcada como feita):', err);
      onConteudo?.({ topicos: [], motivo: 'erro' });
    }
  } else if (sourceId && occDate) {
    // Desmarcou: desfaz as revisões que o "Feita" tinha criado (se nada mudou depois)
    try {
      const r = await desfazer(chaveDesfazer(generatedOccurrence));
      if (r !== 'nada') onConteudo?.({ topicos: [], motivo: r === 'ok' ? 'revisoes_desfeitas' : 'revisoes_mantidas' });
    } catch (err) {
      console.error('[setOccurrenceStatus] Falha ao desfazer as revisões:', err);
    }
    // Saiu de "done" (para pending ou missed) → limpa só registro automático antigo, se existir
    await removeAutoStudyRecord(userId, sourceType, sourceId, occDate);
  }

  return updated;
}

/**
 * Muda uma atividade atrasada de dia: cria um evento avulso no novo dia e tira a do dia antigo.
 */
export async function moverParaData(
  userId: string,
  event: StudyPlanEvent,
  data: string,
  horario: { startTime: string; endTime: string } = event,
): Promise<void> {
  const { startTime, endTime } = horario;
  const db = await getDb();
  const [ano, mes, dia] = data.split('-').map(Number);
  const novoDia = new Date(ano, mes - 1, dia);
  const segunda = new Date(ano, mes - 1, dia - ((novoDia.getDay() + 6) % 7));
  const anterior = await db.study_occurrences.findOne({
    selector: { user_id: userId, source_type: event.sourceType, source_id: event.sourceId, occurrence_date: event.date },
  }).exec();

  const extra = await createStudyExtraEvent({
    task_id: event.taskId,
    weekdays: [novoDia.getDay() as Weekday],
    start_time: startTime,
    end_time: endTime,
    week_starts: [localDateStr(segunda)],
  });
  await upsertOccurrenceOverride(
    userId,
    {
      ...event,
      startTime,
      endTime,
      sourceType: 'extra',
      sourceId: extra.id,
      date: data,
      status: 'pending',
      theme: marcarMovida(event.originalDate ?? event.date),
    },
    anterior?.get('override_theme') ? { override_theme: anterior.get('override_theme') } : {},
  );
  await upsertOccurrenceOverride(userId, event, { is_deleted: true });
}

export async function passarParaHoje(userId: string, event: StudyPlanEvent): Promise<void> {
  await moverParaData(userId, event, localDateStr(new Date()));
}

/**
 * Exclui individualmente uma instância de ocorrência (is_deleted: true naquele dia). A série continua.
 */
export async function deleteOccurrenceInstance(
  userId: string,
  generatedOccurrence: GeneratedOccurrenceInput
): Promise<StudyOccurrence> {
  return upsertOccurrenceOverride(userId, generatedOccurrence, { is_deleted: true });
}

/**
 * Remove a linha de override local e remota, fazendo o dia voltar ao padrão da série.
 */
export async function resetOccurrenceOverride(
  userId: string,
  sourceType: SourceType,
  sourceId: string,
  occurrenceDate: string
): Promise<void> {
  const db = await getDb();
  const existing = await db.study_occurrences.findOne({
    selector: {
      user_id: userId,
      source_type: sourceType,
      source_id: sourceId,
      occurrence_date: occurrenceDate,
    },
  }).exec();

  if (existing) {
    const docId = existing.toJSON().id;
    await existing.remove();
    await enqueueOperation('delete', 'study_occurrences', { id: docId });
  }
}

// ============================================================
// RESOLUÇÃO DE TEMA (Helper para o Motor - ETAPA 3)
// ============================================================

/**
 * Resolve o tema para uma data específica baseado na theme_rule da task
 * e na theme_timeline vigente.
 */
export function resolveThemeForOccurrence(
  task: StudyTask,
  occurrenceDate: string,
  themeTimelines: StudyThemeTimeline[],
  lessons: StudyDailyLesson[] = []
): string {
  return resolverTemaDoDia(task, occurrenceDate, themeTimelines, lessons).theme;
}

// ============================================================
// AULAS POR DIA (aba "Aulas" do template)
// ============================================================

/** Aulas de um período (ou todas, se não passar datas). */
export async function getStudyDailyLessons(userId?: string): Promise<StudyDailyLesson[]> {
  const uidAtual = userId || (await assertUserId());
  const db = await getDb();
  if (!db.collections?.study_daily_lessons) return [];

  const docs = await db.study_daily_lessons.find({
    selector: { user_id: uidAtual, isDeleted: { $ne: true } },
  }).exec();
  return docs.map((d: any) => d.toJSON() as StudyDailyLesson);
}

export function subscribeStudyDailyLessons(
  userId: string,
  callback: (lessons: StudyDailyLesson[]) => void
): () => void {
  let unsub: (() => void) | null = null;

  (async () => {
    const db = await getDb();
    if (!db.collections?.study_daily_lessons) return;

    const carregar = async () => {
      const docs = await db.study_daily_lessons.find({
        selector: { user_id: userId, isDeleted: { $ne: true } },
      }).exec();
      callback(docs.map((d: any) => d.toJSON() as StudyDailyLesson));
    };

    await carregar();
    const subscription = db.collections.study_daily_lessons.$.subscribe(() => { void carregar(); });
    unsub = () => subscription.unsubscribe();
  })();

  return () => { if (unsub) unsub(); };
}

/**
 * Upsert idempotente de uma aula pela chave de negócio (data + disciplina + tópico).
 * Importar de novo atualiza em vez de duplicar.
 */
export async function upsertStudyDailyLesson(data: {
  date: string;
  discipline: string;
  topic: string;
  description: string;
  topic_id?: string | null;
}): Promise<{ action: 'created' | 'updated' | 'skipped'; lesson: StudyDailyLesson }> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  const candidatas = await db.study_daily_lessons.find({
    selector: { user_id: userId, date: data.date, isDeleted: { $ne: true } },
  }).exec();
  const chaveDisc = normalizarChave(data.discipline);
  const chaveTopico = normalizarChave(data.topic);
  const doc = candidatas.find((d: any) => {
    const l = d.toJSON() as StudyDailyLesson;
    return normalizarChave(l.discipline) === chaveDisc && normalizarChave(l.topic) === chaveTopico;
  });

  if (doc) {
    const atual = doc.toJSON() as StudyDailyLesson;
    const novoTopicId = data.topic_id !== undefined ? data.topic_id : (atual.topic_id ?? null);
    if (atual.description === data.description && (atual.topic_id ?? null) === (novoTopicId ?? null)) {
      return { action: 'skipped', lesson: atual };
    }
    const atualizada: StudyDailyLesson = { ...atual, description: data.description, topic_id: novoTopicId, updated_at: now };
    await doc.patch(atualizada);
    await enqueueOperation('update', 'study_daily_lessons', atualizada);
    return { action: 'updated', lesson: atualizada };
  }

  const nova: StudyDailyLesson = {
    id: uid(),
    user_id: userId,
    date: data.date,
    discipline: data.discipline.trim(),
    topic: data.topic.trim(),
    description: data.description.trim(),
    topic_id: data.topic_id ?? null,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  };
  await db.study_daily_lessons.insert(nova);
  await enqueueOperation('create', 'study_daily_lessons', nova);
  return { action: 'created', lesson: nova };
}

// ============================================================
// INÍCIO DO PLANO — ajuste de blocos antigos
// ============================================================

export interface AjusteInicioPlano {
  /** Blocos ativos cuja data de início foi movida para o início do plano. */
  blocosAjustados: number;
  /** Blocos antigos (de tarefas que não estão na planilha) encerrados no dia anterior ao início. */
  blocosEncerrados: number;
}

function diaAnterior(iso: string): string {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() - 1);
  return localDateStr(d);
}

/**
 * Faz o plano começar de verdade na data de início:
 *  - blocos DO ARQUIVO que começavam ANTES do início passam a começar no início;
 *  - (opcional) blocos ativos que NÃO estão no arquivo novo (ex.: "Português - Teoria" de uma importação
 *    antiga) são encerrados com effective_until = dia anterior ao início. Nada é apagado.
 */
export async function ajustarInicioDoPlano(
  userId: string,
  inicioDoPlano: string,
  opcoes: { idsBlocosDoArquivo: ReadonlySet<string>; encerrarAntigos?: boolean }
): Promise<AjusteInicioPlano> {
  const db = await getDb();
  const docs = await db.study_weekly_blocks.find({
    selector: { user_id: userId, isDeleted: { $ne: true } },
  }).exec();

  const resultado: AjusteInicioPlano = { blocosAjustados: 0, blocosEncerrados: 0 };
  const now = nowISO();
  const ultimoDiaAntes = diaAnterior(inicioDoPlano);

  for (const doc of docs) {
    const bloco = doc.toJSON() as StudyWeeklyBlock;
    const jaEncerrado = bloco.effective_until != null && bloco.effective_until < inicioDoPlano;
    if (jaEncerrado) continue;

    const doArquivo = opcoes.idsBlocosDoArquivo.has(bloco.id);

    if (!doArquivo) {
      if (opcoes.encerrarAntigos && bloco.effective_until == null) {
        const encerrado = { ...bloco, effective_until: ultimoDiaAntes, updated_at: now };
        await doc.patch(encerrado);
        await enqueueOperation('update', 'study_weekly_blocks', encerrado);
        resultado.blocosEncerrados++;
      }
      continue;
    }

    if (bloco.effective_from < inicioDoPlano) {
      const ajustado = { ...bloco, effective_from: inicioDoPlano, updated_at: now };
      await doc.patch(ajustado);
      await enqueueOperation('update', 'study_weekly_blocks', ajustado);
      resultado.blocosAjustados++;
    }
  }
  return resultado;
}

/**
 * Lista os blocos ativos que NÃO são do arquivo novo (candidatos a encerrar), para mostrar no preview.
 * Uma tarefa conta uma vez só ("Português - Teoria (5 blocos)").
 */
export async function contarBlocosAntigos(
  userId: string,
  tarefasDoArquivo: ReadonlySet<string>,
  blocosSemelhantesDoArquivo: ReadonlySet<string>
): Promise<{ total: number; nomes: string[] }> {
  const db = await getDb();
  const [blocos, tarefas] = await Promise.all([
    db.study_weekly_blocks.find({ selector: { user_id: userId, isDeleted: { $ne: true } } }).exec(),
    db.study_tasks.find({ selector: { user_id: userId, isDeleted: { $ne: true } } }).exec(),
  ]);
  const nomePorId = new Map<string, string>(tarefas.map((t: any) => [t.get('id') as string, t.get('name') as string]));
  const contagemPorNome = new Map<string, number>();
  let total = 0;
  for (const b of blocos) {
    const bloco = b.toJSON() as StudyWeeklyBlock;
    if (bloco.effective_until != null) continue;
    const nome = nomePorId.get(bloco.task_id) ?? '(tarefa sem nome)';
    const chaveBloco = `${normalizarChave(nome)}|${bloco.weekday}|${(bloco.start_time || '').slice(0, 5)}`;
    if (tarefasDoArquivo.has(normalizarChave(nome)) && blocosSemelhantesDoArquivo.has(chaveBloco)) continue;
    total++;
    contagemPorNome.set(nome, (contagemPorNome.get(nome) ?? 0) + 1);
  }
  const nomes = [...contagemPorNome.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'pt-BR'))
    .map(([nome, n]) => (n > 1 ? `${nome} (${n} blocos)` : nome));
  return { total, nomes };
}

// ============================================================
// PAUSAS DO PLANO DE ESTUDOS (ETAPA 7)
// ============================================================

/**
 * Converte campos camelCase do RxDB para snake_case esperado pelo SQL (salvar_study_plan_pauses_batch).
 */
function toPauseSyncPayload(pause: StudyPlanPause): Record<string, any> {
  return {
    id: pause.id,
    user_id: pause.user_id,
    start_date: pause.start_date,
    end_date: pause.end_date,
    reason: pause.reason,
    created_at: pause.created_at,
    updated_at: pause.updated_at,
    is_deleted: pause.isDeleted,
  };
}

/**
 * Cria uma pausa no plano de estudos.
 * Validação: start_date >= hoje (feita na UI).
 */
export async function createStudyPlanPause(data: Omit<StudyPlanPause, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'isDeleted'>): Promise<StudyPlanPause> {
  const userId = await assertUserId();
  const db = await getDb();
  const now = nowISO();

  const pause: StudyPlanPause = {
    id: uid(),
    user_id: userId,
    ...data,
    created_at: now,
    updated_at: now,
    isDeleted: false,
  };

  await db.study_plan_pauses.insert(pause);
  await enqueueOperation('create', 'study_plan_pauses', toPauseSyncPayload(pause));
  return pause;
}

/**
 * Atualiza uma pausa existente.
 */
export async function updateStudyPlanPause(id: string, data: Partial<Omit<StudyPlanPause, 'id' | 'user_id' | 'created_at'>>): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_plan_pauses, id, userId);
  if (!doc) throw new Error('Pausa não encontrada');

  const updated = { ...doc.toJSON(), ...data, updated_at: nowISO() };
  await doc.patch(updated);
  await enqueueOperation('update', 'study_plan_pauses', toPauseSyncPayload(updated));
}

/**
 * Exclui uma pausa (soft delete).
 */
export async function deleteStudyPlanPause(id: string): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();

  const doc = await findOwnDoc(db.study_plan_pauses, id, userId);
  if (!doc) throw new Error('Pausa não encontrada');

  await doc.patch({ isDeleted: true, updated_at: nowISO() });
  // Para delete, o SQL usa apenas { id }, mas mantemos consistência
  await enqueueOperation('delete', 'study_plan_pauses', { id });
}

/**
 * Busca todas as pausas do usuário (não deletadas).
 */
export async function getStudyPlanPauses(userId?: string): Promise<StudyPlanPause[]> {
  const uid = userId || (await assertUserId());
  const db = await getDb();

  const docs = await db.study_plan_pauses.find({
    selector: { user_id: uid, isDeleted: { $ne: true } },
  }).exec();

  return docs.map(d => d.toJSON() as StudyPlanPause);
}

/**
 * Subscribe reativo às pausas do usuário.
 */
export function subscribeStudyPlanPauses(userId: string, callback: (pauses: StudyPlanPause[]) => void): () => void {
  let unsub: (() => void) | null = null;

  (async () => {
    const db = await getDb();
    if (!db.collections?.study_plan_pauses) return;

    const initial = await db.study_plan_pauses.find({
      selector: { user_id: userId, isDeleted: { $ne: true } },
    }).exec();
    callback(initial.map(d => d.toJSON() as StudyPlanPause));

    const subscription = db.collections.study_plan_pauses.$.subscribe(() => {
      db.study_plan_pauses.find({
        selector: { user_id: userId, isDeleted: { $ne: true } },
      }).exec().then(docs => {
        callback(docs.map(d => d.toJSON() as StudyPlanPause));
      });
    });

    unsub = () => subscription.unsubscribe();
  })();

  return () => { if (unsub) unsub(); };
}

/**
 * "Retomar agora" = define end_date da pausa ativa como ontem.
 * Se houver múltiplas pausas ativas, atualiza a que começou mais recentemente.
 */
export async function resumeStudyPlanNow(): Promise<void> {
  const userId = await assertUserId();
  const db = await getDb();
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const ontem = new Date(hoje);
  ontem.setDate(ontem.getDate() - 1);
  const ontemStr = localDateStr(ontem);

  const pausas = await db.study_plan_pauses.find({
    selector: {
      user_id: userId,
      isDeleted: { $ne: true },
      start_date: { $lte: localDateStr(hoje) },
      end_date: { $gte: localDateStr(hoje) },
    },
  }).exec();

  if (pausas.length === 0) return;

  // Atualiza a pausa mais recente (maior start_date)
  const pausaAtiva = pausas.reduce((latest, current) => {
    return current.start_date > latest.start_date ? current : latest;
  });

  await pausaAtiva.patch({ end_date: ontemStr, updated_at: nowISO() });
  await enqueueOperation('update', 'study_plan_pauses', toPauseSyncPayload(pausaAtiva.toJSON()));
}

/**
 * Verifica se uma data está dentro de uma pausa ativa.
 * Retorna a pausa se a data estiver no intervalo, senão null.
 */
export function getActivePauseForDate(pauses: StudyPlanPause[], dateStr: string): StudyPlanPause | null {
  const date = new Date(dateStr + 'T12:00:00');
  date.setHours(0, 0, 0, 0);

  for (const pause of pauses) {
    const start = new Date(pause.start_date + 'T00:00:00');
    const end = new Date(pause.end_date + 'T00:00:00');
    if (date >= start && date <= end) {
      return pause;
    }
  }
  return null;
}

/**
 * Verifica se uma ocorrência deve ser suprimida por pausa.
 * NÃO suprime se:
 * - status === 'done' ou 'missed' (histórico preservado)
 * - isOverride === true (tem override salvo)
 * - isDeleted === true (já excluída individualmente)
 */
export function shouldSuppressByPause(
  event: { date: string; status: OccurrenceStatus; isOverride?: boolean; isDeleted?: boolean },
  pauses: StudyPlanPause[]
): boolean {
  const pause = getActivePauseForDate(pauses, event.date);
  if (!pause) return false;

  // Histórico preservado: done, missed, overrides, exclusões individuais
  if (event.status === 'done' || event.status === 'missed') return false;
  if (event.isOverride) return false;
  if (event.isDeleted) return false;

  return true;
}

// ============================================================
// ESTATÍSTICAS: HORAS PLANEJADAS VS EFETIVAS (FASE 4 - M2)
// ============================================================

export interface StudyStatistics {
  plannedMinutes: number;
  effectiveMinutes: number;
  adherence: number; // 0 se planned=0, sem cap (>100% possível)
  daysWithActivity: number;
  plannedCount: number;
  effectiveCount: number;
}

/**
 * Calcula estatísticas de aderência: horas planejadas vs horas efetivas.
 * - plannedMinutes: soma das durações das ocorrências NÃO suprimidas por pausa e não is_deleted
 *   (INDEPENDENTE do status: missed também foi planejado)
 * - effectiveMinutes: soma dos study_records (manuais + auto, isDeleted=false) no período
 * - adherence: effective/planned (0 se planned=0, sem cap)
 * - daysWithActivity: dias com ≥1 registro efetivo
 * - plannedCount: número de ocorrências planejadas
 * - effectiveCount: número de registros efetivos
 */
export async function getStudyStatistics(
  userId: string,
  startDate: string,
  endDate: string
): Promise<StudyStatistics> {
  const db = await getDb();

  // 1. Buscar pausas do usuário para excluir ocorrências suprimidas
  const pauses = await db.study_plan_pauses.find({
    selector: { user_id: userId, isDeleted: { $ne: true } },
  }).exec();
  const pausesList = pauses.map((d) => d.toJSON() as StudyPlanPause);

  // 2. Buscar ocorrências planejadas no período (não isDeleted)
  const occDocs = await db.study_occurrences.find({
    selector: {
      user_id: userId,
      occurrence_date: { $gte: startDate, $lte: endDate },
      isDeleted: { $ne: true },
    },
  }).exec();

  let plannedMinutes = 0;
  let plannedCount = 0;

  for (const doc of occDocs) {
    const occ = doc.toJSON() as StudyOccurrence;

    // Verificar se está suprimida por pausa
    const suppressed = shouldSuppressByPause(
      { date: occ.occurrence_date, status: occ.status, isOverride: !!occ.override_theme, isDeleted: occ.isDeleted },
      pausesList
    );

    // Lembrete de horário não entra no planejado (senão derruba a aderência)
    if (suppressed || ehLembrete(occ.task_activity_type, occ.task_name)) continue;

    // Calcular duração da ocorrência
    const [sh, sm] = occ.start_time.split(':').map(Number);
    const [eh, em] = occ.end_time.split(':').map(Number);
    let startMin = sh * 60 + sm;
    let endMin = eh * 60 + em;
    if (endMin <= startMin) endMin += 24 * 60;

    plannedMinutes += endMin - startMin;
    plannedCount++;
  }

  // 3. Buscar registros de estudo efetivos no período (manuais + auto, não deletados)
  const recordDocs = await db.study_records.find({
    selector: {
      user_id: userId,
      date: { $gte: startDate, $lte: endDate },
      isDeleted: { $ne: true },
    },
  }).exec();

  let effectiveMinutes = 0;
  let effectiveCount = 0;
  const daysWithActivitySet = new Set<string>();

  for (const doc of recordDocs) {
    const record = doc.toJSON() as any;
    effectiveMinutes += record.duration || 0;
    effectiveCount++;
    if (record.date) daysWithActivitySet.add(record.date);
  }

  const adherence = plannedMinutes > 0 ? effectiveMinutes / plannedMinutes : 0;

  return {
    plannedMinutes,
    effectiveMinutes,
    adherence,
    daysWithActivity: daysWithActivitySet.size,
    plannedCount,
    effectiveCount,
  };
}

/**
 * Hook reativo para estatísticas de estudo via subscriptions existentes.
 * Usa subscribeStudyOccurrences + subscribeStudyPlanPauses + listener de study_records.
 */
export function useStudyStatistics(
  userId: string,
  startDate: string,
  endDate: string,
  callback: (stats: StudyStatistics) => void
): () => void {
  let unsubOccurrences: (() => void) | null = null;
  let unsubPauses: (() => void) | null = null;
  let unsubRecords: (() => void) | null = null;
  let isActive = true;

  const recalc = async () => {
    if (!isActive) return;
    try {
      const stats = await getStudyStatistics(userId, startDate, endDate);
      callback(stats);
    } catch (e) {
      console.warn('[useStudyStatistics] Erro ao recalcular:', e);
    }
  };

  (async () => {
    // Initial load
    await recalc();

    // Subscribe to occurrences
    unsubOccurrences = subscribeStudyOccurrences(userId, recalc);

    // Subscribe to pauses
    unsubPauses = subscribeStudyPlanPauses(userId, recalc);

    // Subscribe to study_records changes
    try {
      const db = await getDb();
      if (db.collections?.study_records) {
        const sub = db.collections.study_records.$.subscribe(recalc);
        unsubRecords = () => sub.unsubscribe();
      }
    } catch (e) {
      console.warn('[useStudyStatistics] Erro ao subscrever study_records:', e);
    }
  })();

  return () => {
    isActive = false;
    if (unsubOccurrences) unsubOccurrences();
    if (unsubPauses) unsubPauses();
    if (unsubRecords) unsubRecords();
  };
}

// ============================================================
// EXPORT ALL
// ============================================================

export const studyPlanService = {
  // Tasks
  createStudyTask,
  updateStudyTask,
  deleteStudyTask,
  getStudyTasks,
  subscribeStudyTasks,
  findStudyTaskByName,
  upsertStudyTaskByName,

  // Theme Timelines
  createStudyThemeTimeline,
  updateStudyThemeTimeline,
  upsertStudyThemeTimeline,
  deleteStudyThemeTimeline,
  getStudyThemeTimelines,
  subscribeStudyThemeTimelines,

  // Weekly Blocks
  createStudyWeeklyBlock,
  updateStudyWeeklyBlock,
  deleteStudyWeeklyBlock,
  updateWeeklyBlockSeriesFromToday,
  closeWeeklyBlockSeriesFromToday,
  getStudyWeeklyBlocks,
  subscribeStudyWeeklyBlocks,
  findStudyWeeklyBlock,
  upsertStudyWeeklyBlock,

  // Extra Events
  createStudyExtraEvent,
  updateStudyExtraEvent,
  deleteStudyExtraEvent,
  getStudyExtraEvents,
  subscribeStudyExtraEvents,

  // Occurrences
  createStudyOccurrence,
  bulkCreateStudyOccurrences,
  updateStudyOccurrence,
  updateStudyOccurrenceStatus,
  deleteStudyOccurrence,
  getStudyOccurrencesForDateRange,
  getStudyOccurrencesForWeek,
  subscribeStudyOccurrences,
  upsertOccurrenceOverride,
  setOccurrenceStatus,
  passarParaHoje,
  moverParaData,
  deleteOccurrenceInstance,
  resetOccurrenceOverride,

  // Registro Automático (FASE 3 - M1)
  createAutoStudyRecord,
  removeAutoStudyRecord,
  contarRegistrosAutomaticosDoPlano,
  limparRegistrosAutomaticosDoPlano,

  // Pausas (ETAPA 7)
  createStudyPlanPause,
  updateStudyPlanPause,
  deleteStudyPlanPause,
  getStudyPlanPauses,
  subscribeStudyPlanPauses,
  resumeStudyPlanNow,
  getActivePauseForDate,
  shouldSuppressByPause,

  // Helpers
  resolveThemeForOccurrence,

  // Estatísticas (FASE 4 - M2)
  getStudyStatistics,
  useStudyStatistics,
};