import { buscarTudo } from './buscarTudo';
import { aplicarArquivos } from './arquivosSync';
import { studyNoteSchema, studyNoteAliasSchema, studyNoteRefSchema } from '@/services/notas/esquemas';
import { studyNoteAnaliseSchema, studyNoteLinkSchema } from '@/services/notas/esquemas_zettel';
import { sincronizarFlashcardsDecks } from '@/services/flashcardSync';
import { flashcardReviewSchema } from '@/services/flashcardReview';
// src/lib/db.ts
import { createRxDatabase, RxDatabase } from 'rxdb';
import { getRxStorageDexie } from 'rxdb/plugins/storage-dexie';
import { supabase, getSupabaseWithToken } from './supabaseClient';

// ============================================================
// CHAVE DE SINCRONIZAÇÃO POR USUÁRIO
// ============================================================
const LAST_SYNC_PREFIX = 'lastSyncTimestamp_';
const LAST_SYNC_LEGACY = 'lastSyncTimestamp';
const LAST_SYNCED_USER_KEY = 'revisaflash_last_synced_user';
// Pull incremental do banco de questões (ver pullTodasQuestoesBanco)
const OLD_DBS_CLEANED_KEY = 'revisaflash_old_dbs_cleaned';
const BANCO_PULL_CURSOR_KEY = 'revisaflash_banco_pull_cursor';
const BANCO_PULL_AT_KEY = 'revisaflash_banco_pull_at';
const BANCO_PULL_INTERVALO_MS = 10 * 60 * 1000; // no máximo 1 pull a cada 10 min

export function getLastSyncKey(userId: string): string {
  return `${LAST_SYNC_PREFIX}${userId}`;
}

export function readLastSync(userId: string): string {
  try {
    const key = getLastSyncKey(userId);
    const own = localStorage.getItem(key);
    if (own) return own;

    const legacy = localStorage.getItem(LAST_SYNC_LEGACY);
    if (legacy) {
      localStorage.setItem(key, legacy);
      localStorage.removeItem(LAST_SYNC_LEGACY);
      return legacy;
    }
  } catch { /* ignore */ }
  return '1970-01-01T00:00:00Z';
}

export function writeLastSync(userId: string, iso: string): void {
  try {
    localStorage.setItem(getLastSyncKey(userId), iso);
  } catch { /* ignore */ }
}

export function clearAllLastSync(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k === LAST_SYNC_LEGACY || k === BANCO_PULL_CURSOR_KEY || k === BANCO_PULL_AT_KEY || (k && k.startsWith(LAST_SYNC_PREFIX))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
  } catch { /* ignore */ }
}

// ============================================================
// PUSH COM VERIFICAÇÃO DE CONFLITO
// ============================================================
async function pushWithConflictCheck(
  supabaseClient: any,
  collectionName: string,
  collection: any,
  docsToPush: any[],
): Promise<{ pushed: number; skipped: number }> {
  if (docsToPush.length === 0) return { pushed: 0, skipped: 0 };

  const ids = docsToPush.map(d => d.id).filter(Boolean);
  if (ids.length === 0) return { pushed: 0, skipped: 0 };

  const CHUNK_SIZE = 200;
  const remoteMap = new Map<string, any>();

  for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
    const chunk = ids.slice(i, i + CHUNK_SIZE);
    const { data: remoteRows, error } = await supabaseClient
      .from(collectionName)
      .select('*')
      .in('id', chunk);

    if (error) {
      console.warn(`⚠️ [Conflito] Não foi possível verificar ${collectionName} (lote ${i / CHUNK_SIZE + 1}).`, error.message);
      return { pushed: 0, skipped: docsToPush.length };
    }

    (remoteRows || []).forEach((r: any) => {
      if (r.id) remoteMap.set(r.id, r);
    });
  }

  const toUpsert: any[] = [];
  let skipped = 0;

  for (const doc of docsToPush) {
    const remote = remoteMap.get(doc.id);

    if (!remote) {
      toUpsert.push(doc);
      continue;
    }

    const remoteTs = remote.updated_at || '1970-01-01T00:00:00Z';
    const localTs = doc.updated_at || '1970-01-01T00:00:00Z';

    if (remoteTs > localTs) {
      try {
        const existing = await collection.findOne({ selector: { id: doc.id } }).exec();
        if (existing) {
          await existing.patch(remote);
        }
      } catch (patchErr) {
        console.warn(`⚠️ [Conflito] Falha ao aplicar versão remota em ${collectionName}/${doc.id}:`, patchErr);
      }
      skipped++;
      console.log(`⚠️ [Conflito] ${collectionName}/${doc.id} — servidor (${remoteTs}) venceu local (${localTs}).`);
      continue;
    }

    toUpsert.push(doc);
  }

  if (toUpsert.length > 0) {
    const { error: upsertError } = await supabaseClient
      .from(collectionName)
      .upsert(toUpsert, { onConflict: 'id' });
    if (upsertError) {
      console.error(`❌ Push ${collectionName}:`, upsertError);
      throw upsertError;
    }
  }

  return { pushed: toUpsert.length, skipped };
}

const deckSchema = {
  title: 'deck schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    description: { type: 'string' },
    user_id: { type: 'string' },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    color: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
    is_shared: { type: 'boolean' },
    owner_id: { type: 'string' },
    shared_with: { type: 'array', items: { type: 'string' } }
  },
  required: ['id', 'name', 'user_id']
};

const flashcardSchema = {
  title: 'flashcard schema',
  version: 16,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    deck_id: { type: 'string' },
    user_id: { type: 'string' },
    front: { type: 'string' },
    back: { type: 'string' },
    topico: { type: 'string' },
    difficulty: { type: 'number' },
    stability: { type: 'number' },
    retrievability: { type: 'number' },
    dueDate: { type: 'string' },
    reps: { type: 'number' },
    lapses: { type: 'number' },
    lastReview: { type: 'string' },
    state: { type: 'number' },
    elapsed_days: { type: 'number' },
    scheduled_days: { type: 'number' },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    shared_card_id: { type: ['string', 'null'] },
    isDeleted: { type: 'boolean', default: false },
    front_image_url: { type: ['string', 'null'], default: null },
    back_image_url: { type: ['string', 'null'], default: null }
  },
  required: ['id', 'deck_id', 'user_id', 'front', 'back']
};

const disciplineSchema = {
  title: 'discipline schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    user_id: { type: 'string' },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false }
  },
  required: ['id', 'name', 'user_id']
};

const topicSchema = {
  title: 'topic schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    discipline_id: { type: 'string' },
    user_id: { type: 'string' },
    status: { type: 'string' },
    planned_date: { type: 'string' },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
    order: { type: 'number', default: 0 }
  },
  required: ['id', 'name', 'user_id']
};

const errorSchema = {
  title: 'error schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    question: { type: 'string' },
    area: { type: 'string' },
    correctAnswer: { type: 'string' },
    yourAnswer: { type: 'string' },
    topic: { type: 'string' },
    type: { type: 'string' },
    source: { type: 'string' },
    source_lista_id: { type: 'string' },
    discipline_id: { type: 'string' },
    comment: { type: 'string' },
    repetitions: { type: 'number' },
    status: { type: 'string' },
    flashcardId: { type: 'string' },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
    questao_origem_id: { type: ['string', 'null'] },
    tipo_questao: { type: ['string', 'null'] },
    alternativas: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    gabarito_ce: { type: ['boolean', 'null'] },
    imagem_url: { type: ['string', 'null'] },
    comentario_geral: { type: ['string', 'null'] },
    sublinhados_enunciado: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    sublinhados_comentario: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    negritos_enunciado: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    negritos_comentario: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    italicos_enunciado: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    italicos_comentario: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
  },
  required: ['id', 'user_id', 'question', 'area', 'correctAnswer']
};

const revisaoSchema = {
  title: 'revisao schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    topico_id: { type: 'string' },
    topicName: { type: 'string' },
    discipline: { type: 'string' },
    review_level: { type: 'number' },
    nextReviewDate: { type: 'string' },
    lastStudyDate: { type: 'string' },
    completedAt: { type: 'string' },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false }
  },
  required: ['id', 'user_id', 'topico_id']
};

const studyRecordSchema = {
  title: 'study_record schema',
  version: 1,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    date: { type: 'string' },
    type: { type: 'string' },
    discipline: { type: 'string' },
    topic: { type: 'string' },
    duration: { type: 'number' },
    material: { type: 'string' },
    questionsCount: { type: 'number' },
    correctCount: { type: 'number' },
    wrongCount: { type: 'number' },
    source: { type: 'string' },
    observations: { type: 'string' },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
    // Novos campos para ligação automática Plano→Agenda (v1)
    occurrenceSourceType: { type: ['string', 'null'] }, // 'block' | 'extra'
    occurrenceSourceId: { type: ['string', 'null'] },   // uuid da ocorrência
    occurrenceDate: { type: ['string', 'null'] },       // data da ocorrência
    autoGenerated: { type: 'boolean', default: false }  // true = gerado automaticamente
  },
  required: ['id', 'user_id', 'date', 'type', 'discipline', 'topic', 'duration']
};

const studySessionSchema = {
  title: 'study_session schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    deckId: { type: 'string' },
    startTime: { type: 'string' },
    endTime: { type: 'string' },
    totalTimeSeconds: { type: 'number' },
    completed: { type: 'boolean' },
    cardTimes: { type: 'object' },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' }
  },
  required: ['id', 'deckId']
};

const areaSchema = {
  title: 'area schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    name: { type: 'string' },
    icon: { type: 'string' },
    isDeleted: { type: 'boolean', default: false }
  },
  required: ['id', 'user_id', 'name']
};

const pendingOperationSchema = {
  title: 'pending operation schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    op_type: { type: 'string' },
    table_name: { type: 'string' },
    data: { type: 'object', additionalProperties: true },
    timestamp: { type: 'string' },
    retries: { type: 'number' },
    updated_at: { type: 'string' },
    failed: { type: 'boolean' },
    failed_at: { type: ['string', 'null'] }
  },
  required: ['id', 'op_type', 'table_name', 'data', 'timestamp']
};

const userSettingsSchema = {
  title: 'user_settings schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    daily_limit: { type: 'number', default: 100 },
    new_cards_per_day: { type: 'number', default: 20 },
    max_reviews_per_day: { type: 'number', default: 200 },
    leech_threshold: { type: 'number', default: 5 },
    show_new_first: { type: 'boolean', default: false },
    theme: { type: 'string', default: 'system' },
    learning_steps: { type: 'array', items: { type: 'number' }, default: [1, 10] },
    graduating_interval: { type: 'number', default: 1 },
    easy_interval: { type: 'number', default: 4 },
    relearning_steps: { type: 'array', items: { type: 'number' }, default: [10] },
    day_start: { type: 'number', default: 4 },
    fsrs_params: { type: ['object', 'null'], default: null },
    show_next_review_time: { type: 'boolean', default: false },
    updated_at: { type: 'string' }
  },
  required: ['id', 'user_id']
};

const fileSchema = {
  title: 'file schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    disciplina: { type: 'string' },
    topico_id: { type: 'string' },
    nome: { type: 'string' },
    tipo: { type: 'string' },
    url: { type: 'string' },
    storage_path: { type: 'string' },
    descricao: { type: 'string' },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
  },
  required: ['id', 'user_id', 'topico_id', 'nome', 'url'],
};

const pdfHighlightSchema = {
  title: 'pdf highlight schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    file_id: { type: 'string' },
    page_number: { type: 'number' },
    text_snippet: { type: 'string' },
    color: { type: 'string' },
    rects: { type: 'array', items: { type: 'object', additionalProperties: true } },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'file_id', 'page_number'],
};

const pdfNoteSchema = {
  title: 'pdf note schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    file_id: { type: 'string' },
    page_number: { type: 'number' },
    highlight_id: { type: ['string', 'null'], default: null },
    content: { type: 'string' },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'file_id', 'page_number', 'content'],
};

const pdfTextBoxSchema = {
  title: 'pdf text box schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    file_id: { type: 'string' },
    page_number: { type: 'number' },
    x: { type: 'number' },
    y: { type: 'number' },
    width: { type: 'number' },
    height: { type: 'number' },
    content: { type: 'string' },
    color: { type: 'string' },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'file_id', 'page_number'],
};

const aulaMaterialSchema = {
  title: 'aula material schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    aula_id: { type: 'string' },
    nome: { type: 'string' },
    storage_path: { type: 'string' },
    tamanho: { type: 'number' },
    mime: { type: 'string' },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
  },
  required: ['id', 'user_id', 'aula_id', 'nome', 'storage_path'],
};

const listaSchema = {
  title: 'lista schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    discipline_id: { type: 'string' },
    folder_id: { type: ['string', 'null'] },
    titulo: { type: 'string' },
    descricao: { type: ['string', 'null'] },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'discipline_id', 'titulo'],
};

const listaPastaSchema = {
  title: 'lista pasta schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    discipline_id: { type: 'string' },
    name: { type: 'string' },
    order: { type: 'number', default: 0 },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'discipline_id', 'name'],
};

const questaoListaSchema = {
  title: 'questao lista schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    discipline_id: { type: 'string' },
    tipo: { type: 'string' },
    enunciado: { type: 'string' },
    area: { type: ['string', 'null'] },
    imagem_url: { type: ['string', 'null'] },
    comentario_geral: { type: ['string', 'null'] },
    alternativas: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    gabarito_ce: { type: ['boolean', 'null'] },
    sublinhados_enunciado: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    sublinhados_comentario: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    negritos_enunciado: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    negritos_comentario: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    italicos_enunciado: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    italicos_comentario: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'discipline_id', 'tipo', 'enunciado'],
};

const listaQuestaoLinkSchema = {
  title: 'lista questao link schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    lista_id: { type: 'string' },
    questao_id: { type: 'string' },
    ordem: { type: 'number', default: 0 },
    created_at: { type: 'string' },
  },
  required: ['id', 'lista_id', 'questao_id'],
};

const progressoListaSchema = {
  title: 'progresso lista schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    lista_id: { type: 'string' },
    user_id: { type: 'string' },
    respostas: { type: 'object', additionalProperties: true },
    marcadas: { type: 'array', items: { type: 'number' } },
    tempo_decorrido: { type: 'number', default: 0 },
    status: { type: 'string', default: 'em-andamento' },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'lista_id', 'user_id'],
};

const resultadoListaSchema = {
  title: 'resultado lista schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    lista_id: { type: 'string' },
    user_id: { type: 'string' },
    total_questoes: { type: 'number', default: 0 },
    acertos: { type: 'number', default: 0 },
    erros: { type: 'number', default: 0 },
    nao_respondidas: { type: 'number', default: 0 },
    porcentagem: { type: 'number', default: 0 },
    tempo_segundos: { type: 'number', default: 0 },
    respostas: { type: 'object', additionalProperties: true },
    areas: { type: 'object', additionalProperties: true },
    acertos_por_area: { type: ['object', 'null'], additionalProperties: true },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'lista_id', 'user_id'],
};

const simuladoSchema = {
  title: 'simulado schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    titulo: { type: 'string' },
    descricao: { type: ['string', 'null'] },
    area: { type: 'string' },
    nivel: { type: 'string' },
    banca: { type: 'string' },
    ano: { type: 'number' },
    tempo_total: { type: 'number' },
    created_by: { type: 'string' },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
    folder_id: { type: ['string', 'null'] },
  },
  required: ['id', 'titulo', 'area'],
};

const simuladoPastaSchema = {
  title: 'simulado pasta schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    name: { type: 'string' },
    order: { type: 'number', default: 0 },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'name'],
};

const simuladoQuestaoSchema = {
  title: 'simulado questao schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    simulado_id: { type: 'string' },
    numero: { type: 'number' },
    enunciado: { type: 'string' },
    area: { type: ['string', 'null'] },
    comentario_geral: { type: ['string', 'null'] },
    imagem_url: { type: ['string', 'null'] },
    sublinhados_enunciado: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    sublinhados_comentario: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    negritos_enunciado: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    negritos_comentario: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    italicos_enunciado: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    italicos_comentario: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    gabarito_ce: { type: ['boolean', 'null'] },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'simulado_id', 'numero', 'enunciado'],
};

const alternativaSchema = {
  title: 'alternativa schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    questao_id: { type: 'string' },
    letra: { type: 'string' },
    texto: { type: 'string' },
    correta: { type: 'boolean', default: false },
    comentario: { type: ['string', 'null'] },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'questao_id', 'letra', 'texto'],
};

const progressoSimuladoSchema = {
  title: 'progresso simulado schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    simulado_id: { type: 'string' },
    user_id: { type: 'string' },
    respostas: { type: 'object', additionalProperties: true },
    eliminadas: { type: 'object', additionalProperties: true },
    marcadas: { type: 'array', items: { type: 'number' } },
    tempo_decorrido: { type: 'number', default: 0 },
    status: { type: 'string', default: 'em-andamento' },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'simulado_id', 'user_id'],
};

const resultadoSimuladoSchema = {
  title: 'resultado simulado schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    simulado_id: { type: 'string' },
    user_id: { type: 'string' },
    total_questoes: { type: 'number', default: 0 },
    acertos: { type: 'number', default: 0 },
    erros: { type: 'number', default: 0 },
    nao_respondidas: { type: 'number', default: 0 },
    porcentagem: { type: 'number', default: 0 },
    tempo_segundos: { type: 'number', default: 0 },
    respostas: { type: 'object', additionalProperties: true },
    areas: { type: 'object', additionalProperties: true },
    comentarios_gerais: { type: ['string', 'null'] },
    simulado_titulo: { type: ['string', 'null'] },
    simulado_area: { type: ['string', 'null'] },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'simulado_id', 'user_id'],
};

const anotacaoQuestaoSchema = {
  title: 'anotacao questao schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    questao_origem: { type: 'string' },
    questao_id: { type: 'string' },
    campo_alvo: { type: 'string' },
    texto_snippet: { type: ['string', 'null'] },
    cor: { type: 'string' },
    rects: { type: 'array', items: { type: 'object', additionalProperties: true } },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'questao_origem', 'questao_id', 'campo_alvo', 'cor'],
};

const planoSchema = {
  title: 'plano schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    nome: { type: 'string' },
    data_inicio: { type: 'string' },
    ativo: { type: 'boolean', default: true },
    semanas: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          n: { type: 'number' },
          dias: {
            type: 'array',
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  k: { type: 'string' },
                  t: { type: 'string' },
                  d: { type: 'string' },
                },
                required: ['k', 't'],
              },
            },
          },
        },
        required: ['n', 'dias'],
      },
    },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'nome', 'data_inicio', 'semanas'],
};

const planoFeitoSchema = {
  title: 'plano feito schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    plano_id: { type: 'string' },
    chave: { type: 'string' },
    concluidoEm: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'plano_id', 'chave'],
};

const subtopicoSchema = {
  title: 'subtopico schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    topico_id: { type: 'string' },
    name: { type: 'string' },
    status: { type: 'string' },
    order: { type: 'number', default: 0 },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'topico_id', 'name'],
};

const revisaoSubtopicoSchema = {
  title: 'revisao subtopico schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    subtopico_id: { type: 'string' },
    topicName: { type: 'string' },
    discipline: { type: 'string' },
    review_level: { type: 'number' },
    nextReviewDate: { type: 'string' },
    lastStudyDate: { type: 'string' },
    completedAt: { type: ['string', 'null'] },
    createdAt: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'subtopico_id'],
};

// ============================================================
// BANCO DE QUESTÕES E CADERNOS — v15
// ============================================================

const bancoQuestaoSchema = {
  title: 'banco questao schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    banca: { type: 'string' },
    ano: { type: ['number', 'null'] },
    concurso: { type: ['string', 'null'] },
    cargo: { type: ['string', 'null'] },
    disciplina: { type: 'string' },
    assunto: { type: ['string', 'null'] },
    subassunto: { type: ['string', 'null'] },
    tipo_questao: { type: 'string' },
    enunciado: { type: 'string' },
    alternativas: { type: ['array', 'null'], items: { type: 'object', additionalProperties: true } },
    gabarito_letra: { type: ['string', 'null'] },
    gabarito_ce: { type: ['boolean', 'null'] },
    comentario: { type: ['string', 'null'] },
    imagem_url: { type: ['string', 'null'] },
    hash_dedup: { type: 'string' },
    url_origem: { type: ['string', 'null'] },
    arquivo_origem: { type: ['string', 'null'] },
    importado_em: { type: 'string' },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'banca', 'disciplina', 'tipo_questao', 'enunciado', 'hash_dedup'],
};

const pastaCadernoSchema = {
  title: 'pasta caderno schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    name: { type: 'string' },
    order: { type: 'number', default: 0 },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'name'],
};

const cadernoSchema = {
  title: 'caderno schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    nome: { type: 'string' },
    descricao: { type: ['string', 'null'] },
    pasta_id: { type: ['string', 'null'] },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'nome'],
};

const cadernoQuestaoSchema = {
  title: 'caderno questao schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    caderno_id: { type: 'string' },
    questao_banco_id: { type: 'string' },
    ordem: { type: 'number', default: 0 },
    created_at: { type: 'string' },
  },
  required: ['id', 'caderno_id', 'questao_banco_id'],
};

const cadernoResultadoSchema = {
  title: 'caderno resultado schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    caderno_id: { type: 'string' },
    total_questoes: { type: 'number', default: 0 },
    acertos: { type: 'number', default: 0 },
    erros: { type: 'number', default: 0 },
    nao_respondidas: { type: 'number', default: 0 },
    porcentagem: { type: 'number', default: 0 },
    tempo_segundos: { type: 'number', default: 0 },
    respostas: { type: ['object', 'null'], additionalProperties: true },
    created_at: { type: 'string' },
  },
  required: ['id', 'user_id', 'caderno_id'],
};

const bancoTentativaSchema = {
  title: 'banco tentativa schema',
  version: 1,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    questao_banco_id: { type: 'string' },
    resposta: { type: ['string', 'null'] },
    acertou: { type: ['boolean', 'null'] },
    tempo_segundos: { type: 'number', default: 0 },
    contexto: { type: 'string' },
    caderno_resultado_id: { type: ['string', 'null'] },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isdeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'questao_banco_id', 'contexto'],
};

// ============================================================
// PLANO DE ESTUDOS INTELIGENTE — 4 CAMADAS + PAUSAS (v17)
// ============================================================

const studyTaskSchema = {
  title: 'study task schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    name: { type: 'string' },
    activity_type: { type: 'string', enum: ['theory', 'questions', 'review', 'cards', 'exam', 'break', 'other'] },
    color: { type: 'string' },
    theme_rule: { type: 'string', enum: ['period', 'all', 'none'] },
    default_duration_min: { type: 'number' },
    discipline: { type: ['string', 'null'] }, // v18: disciplina da tarefa (tema por disciplina)
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'name', 'activity_type', 'color', 'theme_rule', 'default_duration_min'],
};

const studyThemeTimelineSchema = {
  title: 'study theme timeline schema',
  version: 1,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    period_type: { type: 'string', enum: ['month', 'week'] },
    period_start: { type: 'string' }, // ISO date
    themes: { type: 'array', items: { type: 'string' } },
    topic_ids: { type: 'array', items: { type: 'string' }, default: [] },
    // v18: temas separados por disciplina (antes só existia a lista misturada em `themes`)
    entries: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          discipline: { type: 'string' },
          topic: { type: ['string', 'null'] },
          topic_id: { type: ['string', 'null'] },
        },
      },
    },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'period_type', 'period_start', 'themes'],
};

// v18: aulas/conteúdo de cada dia (aba "Aulas" do template de cronograma)
const studyDailyLessonSchema = {
  title: 'study daily lesson schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    date: { type: 'string' }, // ISO date
    discipline: { type: 'string' },
    topic: { type: 'string' },
    description: { type: 'string' },
    topic_id: { type: ['string', 'null'] },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'date', 'discipline'],
};

const studyWeeklyBlockSchema = {
  title: 'study weekly block schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    task_id: { type: 'string' },
    weekday: { type: 'number', minimum: 0, maximum: 6 },
    start_time: { type: 'string' }, // HH:MM
    end_time: { type: 'string' }, // HH:MM
    effective_from: { type: 'string' }, // ISO date
    effective_until: { type: ['string', 'null'], default: null }, // ISO date, null = sem fim
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'task_id', 'weekday', 'start_time', 'end_time', 'effective_from'],
};

const studyExtraEventSchema = {
  title: 'study extra event schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    task_id: { type: 'string' },
    weekdays: { type: 'array', items: { type: 'number', minimum: 0, maximum: 6 } },
    start_time: { type: 'string' }, // HH:MM
    end_time: { type: 'string' }, // HH:MM
    week_starts: { type: 'array', items: { type: 'string' } }, // ISO dates
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'task_id', 'weekdays', 'start_time', 'end_time', 'week_starts'],
};

const studyOccurrenceSchema = {
  title: 'study occurrence schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    source_type: { type: 'string', enum: ['block', 'extra'] },
    source_id: { type: 'string' },
    occurrence_date: { type: 'string' }, // ISO date
    start_time: { type: 'string' }, // HH:MM
    end_time: { type: 'string' }, // HH:MM
    task_id: { type: 'string' },
    task_name: { type: 'string' },
    task_color: { type: 'string' },
    task_activity_type: { type: 'string', enum: ['theory', 'questions', 'review', 'cards', 'exam', 'break', 'other'] },
    theme: { type: 'string' },
    status: { type: 'string', enum: ['pending', 'done', 'missed'] },
    override_theme: { type: ['string', 'null'] },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'source_type', 'source_id', 'occurrence_date', 'start_time', 'end_time', 'task_id', 'task_name', 'task_color', 'task_activity_type', 'theme', 'status'],
};

// ============================================================
// PLANO DE ESTUDOS — PAUSAS (ETAPA 7)
// ============================================================

const studyPlanPauseSchema = {
  title: 'study plan pause schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    start_date: { type: 'string' }, // ISO date
    end_date: { type: 'string' }, // ISO date
    reason: { type: ['string', 'null'] },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
  },
  required: ['id', 'user_id', 'start_date', 'end_date'],
};

// ============================================================
// STUDY RATS — CHECK-INS (cache de LEITURA dos check-ins da própria usuária)
// ============================================================
// O RxDB guarda uma cópia local dos check-ins (kind = 'checkin') da usuária para
// o calendário funcionar offline. O sync apenas PUXA estes dados: nunca enfileira
// escrita (publicar exige internet e passa pelo studyRatsService).

const studyPostSchema = {
  title: 'study post schema',
  version: 0,
  primaryKey: 'id',
  type: 'object',
  properties: {
    id: { type: 'string' },
    user_id: { type: 'string' },
    kind: { type: 'string', enum: ['checkin'] },
    category: { type: ['string', 'null'] },
    title: { type: ['string', 'null'] },
    caption: { type: ['string', 'null'] },
    subject: { type: ['string', 'null'] },
    duration_min: { type: 'number' },
    study_date: { type: 'string' },
    study_time: { type: ['string', 'null'] },
    in_feed: { type: 'boolean', default: true },
    created_at: { type: 'string' },
    updated_at: { type: 'string' },
    isDeleted: { type: 'boolean', default: false },
    photos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          path: { type: 'string' },
          position: { type: 'number' },
        },
        required: ['id', 'path', 'position'],
      },
    },
  },
  required: ['id', 'user_id', 'kind', 'study_date', 'created_at', 'updated_at'],
};

// ============================================================
// INSTÂNCIA
// ============================================================

const DB_VERSION_MARKER = 'revisaflash_db_version';
const CURRENT_DB_VERSION = 'v18';
const DB_NAME = 'revisaflash_db_v18';

// Versões antigas que NÃO devem ser deletadas imediatamente (fallback)
const LEGACY_VERSIONS_TO_KEEP = ['revisaflash_db_v15'];

// Coleções prioritárias para push de emergência antes da migração
const EMERGENCY_PUSH_COLLECTIONS = [
  'questoes_lista',
  'listas_questoes',
  'listas',
  'resultados_lista',
  'progresso_lista',
];

let dbInstance: RxDatabase | null = null;
let isCreating = false;
let dbCreatingPromise: Promise<RxDatabase> | null = null;

async function pushEmergencyDataToSupabase(): Promise<void> {
  try {
    const userId = localStorage.getItem('revisaflash_user_id');
    if (!userId) {
      console.log('📦 [EmergencyPush] Sem usuário logado, pulando push de emergência.');
      return;
    }

    console.log('🚨 [EmergencyPush] Iniciando push de emergência antes da migração...');

    // Abrir o banco antigo (v14) diretamente via Dexie para ler dados
    // Usamos indexedDB API nativa porque o RxDB v15 ainda não foi criado
    const oldDbName = 'revisaflash_db_v14';
    const oldDb = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(oldDbName);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Banco bloqueado'));
    });

    if (!oldDb.objectStoreNames.contains('questoes_lista') &&
        !oldDb.objectStoreNames.contains('listas_questoes')) {
      console.log('📦 [EmergencyPush] Banco antigo não tem as coleções alvo.');
      oldDb.close();
      return;
    }

    const supabaseClient = await getSupabaseWithToken();
    const userIdStr = String(userId);

    for (const collectionName of EMERGENCY_PUSH_COLLECTIONS) {
      if (!oldDb.objectStoreNames.contains(collectionName)) continue;

      const docs: any[] = [];
      await new Promise<void>((resolve, reject) => {
        const tx = oldDb.transaction([collectionName], 'readonly');
        const store = tx.objectStore(collectionName);
        const getAllReq = store.getAll();
        getAllReq.onsuccess = () => {
          docs.push(...getAllReq.result);
          resolve();
        };
        getAllReq.onerror = () => reject(getAllReq.error);
      });

      if (docs.length === 0) {
        console.log(`📦 [EmergencyPush] ${collectionName}: 0 documentos.`);
        continue;
      }

      // Filtrar apenas do usuário atual (exceto listas_questoes que não tem user_id)
      let userDocs = docs;
      if (collectionName !== 'listas_questoes') {
        userDocs = docs.filter(d => d.user_id === userIdStr);
      } else {
        // Para listas_questoes, pegar apenas links das listas do usuário
        const listaIds = docs
          .filter((d: any) => d.lista_id)
          .map((d: any) => d.lista_id);
        // Buscar quais listas pertencem ao usuário (precisa do banco antigo de listas)
        // Por simplicidade, empurrar tudo - o upsert onConflict id fará dedup
        userDocs = docs;
      }

      if (userDocs.length === 0) {
        console.log(`📦 [EmergencyPush] ${collectionName}: 0 docs do usuário.`);
        continue;
      }

      console.log(`📦 [EmergencyPush] Enviando ${userDocs.length} docs de ${collectionName}...`);

      const CHUNK_SIZE = 100;
      for (let i = 0; i < userDocs.length; i += CHUNK_SIZE) {
        const chunk = userDocs.slice(i, i + CHUNK_SIZE);
        const { error } = await supabaseClient
          .from(collectionName)
          .upsert(chunk, { onConflict: 'id' });
        if (error) {
          console.error(`❌ [EmergencyPush] Falha em ${collectionName} (lote ${i / CHUNK_SIZE + 1}):`, error);
        }
      }
      console.log(`✅ [EmergencyPush] ${collectionName}: ${userDocs.length} enviados.`);
    }

    oldDb.close();
    console.log('✅ [EmergencyPush] Concluído.');
  } catch (error) {
    console.warn('⚠️ [EmergencyPush] Falhou (pode ser normal se banco antigo não existir):', error);
  }
}

export async function getDb(): Promise<RxDatabase> {
  if (dbInstance) {
    if (dbInstance.collections && dbInstance.collections.study_records) {
      return dbInstance;
    } else {
      console.warn('⚠️ Instância do banco incompleta. Recriando...');
      try { await dbInstance.destroy(); } catch (e) {}
      dbInstance = null;
    }
  }

  // Se já está sendo criado, todos os chamadores esperam a MESMA criação
  // (antes: espera fixa de 500 ms e nova tentativa, o que atrasava quem chegasse junto).
  if (dbCreatingPromise) return dbCreatingPromise;
  dbCreatingPromise = criarDb();
  try {
    return await dbCreatingPromise;
  } finally {
    dbCreatingPromise = null;
  }
}

/**
 * Abre o banco local mais cedo, EM PARALELO ao carregamento do Clerk, para que
 * a abertura não entre na fila de espera do F5. Só faz isso no estado estável
 * (versão do banco já registrada): numa troca de versão o getDb faz um push de
 * emergência ao Supabase, e isso precisa do Clerk já carregado.
 */
export function aquecerDb(): void {
  try {
    if (!localStorage.getItem('revisaflash_user_id')) return;
    if (localStorage.getItem(DB_VERSION_MARKER) !== CURRENT_DB_VERSION) return;
    void getDb().catch(() => { /* o fluxo normal de inicialização trata o erro */ });
  } catch { /* localStorage indisponível: segue o fluxo normal */ }
}

async function criarDb(): Promise<RxDatabase> {
  isCreating = true;

  try {
    // 1. Verificar se a versão mudou e fazer push de emergência ANTES de criar o novo banco
    try {
      const markerVersion = localStorage.getItem(DB_VERSION_MARKER);
      if (markerVersion !== CURRENT_DB_VERSION) {
        console.log(`🔄 Versão do banco mudou (${markerVersion || 'none'} → ${CURRENT_DB_VERSION}).`);
        // Push de emergência do banco antigo ANTES de deletar/criar
        await pushEmergencyDataToSupabase();
        // Resetar lastSync para forçar pull completo no novo banco
        clearAllLastSync();
        localStorage.setItem(DB_VERSION_MARKER, CURRENT_DB_VERSION);
      }
    } catch (e) {
      console.warn('⚠️ Erro na verificação de versão/push de emergência:', e);
    }

    // 2. Deletar apenas versões com 2+ gerações de distância (manter v14 como fallback)
    //    Só precisa rodar UMA vez por aparelho (antes: 14 pedidos ao IndexedDB a cada F5).
    if (localStorage.getItem(OLD_DBS_CLEANED_KEY) !== '1') {
    try { indexedDB.deleteDatabase('revisaflash_db_v3'); } catch (e) {}
    try { indexedDB.deleteDatabase('revisaflash_db_v4'); } catch (e) {}
    try { indexedDB.deleteDatabase('revisaflash_db_v5'); } catch (e) {}
    try { indexedDB.deleteDatabase('revisaflash_db_v6'); } catch (e) {}
    try { indexedDB.deleteDatabase('revisaflash_db_v7'); } catch (e) {}
    try { indexedDB.deleteDatabase('revisaflash_db_v8'); } catch (e) {}
    try { indexedDB.deleteDatabase('revisaflash_db_v9'); } catch (e) {}
    try { indexedDB.deleteDatabase('revisaflash_db_v10'); } catch (e) {}
    try { indexedDB.deleteDatabase('revisaflash_db_v11'); } catch (e) {}
    try { indexedDB.deleteDatabase('revisaflash_db_v12'); } catch (e) {}
    try { indexedDB.deleteDatabase('revisaflash_db_v13'); } catch (e) {}
    try { indexedDB.deleteDatabase('revisaflash_db_v14'); } catch (e) {}
    // NÃO deletar revisaflash_db_v15 — mantém como fallback
    try { indexedDB.deleteDatabase('revisaflash-db'); } catch (e) {}
    try { localStorage.setItem(OLD_DBS_CLEANED_KEY, '1'); } catch (e) {}
    }

    const db = await createRxDatabase({
      name: DB_NAME,
      storage: getRxStorageDexie(),
      multiInstance: true,
      ignoreDuplicate: true
    });

    await db.addCollections({
      decks: { schema: deckSchema },
      flashcards: { schema: flashcardSchema },
      flashcard_reviews: { schema: flashcardReviewSchema },
      disciplines: { schema: disciplineSchema },
      topics: { schema: topicSchema },
      errors: { schema: errorSchema },
      revisoes: { schema: revisaoSchema },
      study_records: { schema: studyRecordSchema },
      study_sessions: { schema: studySessionSchema },
      areas: { schema: areaSchema },
      pending_operations: { schema: pendingOperationSchema },
      user_settings: { schema: userSettingsSchema },
      listas: { schema: listaSchema },
      listas_pastas: { schema: listaPastaSchema },
      questoes_lista: { schema: questaoListaSchema },
      listas_questoes: { schema: listaQuestaoLinkSchema },
      progresso_lista: { schema: progressoListaSchema },
      resultados_lista: { schema: resultadoListaSchema },
      simulados: { schema: simuladoSchema },
      simulados_pastas: { schema: simuladoPastaSchema },
      questoes: { schema: simuladoQuestaoSchema },
      alternativas: { schema: alternativaSchema },
      progresso_simulado: { schema: progressoSimuladoSchema },
      resultados_simulado: { schema: resultadoSimuladoSchema },
      pdf_highlights: { schema: pdfHighlightSchema },
      pdf_notes: { schema: pdfNoteSchema },
      pdf_text_boxes: { schema: pdfTextBoxSchema },
      files: { schema: fileSchema },
      aula_materiais: { schema: aulaMaterialSchema },
      anotacoes_questao: { schema: anotacaoQuestaoSchema },
      planos: { schema: planoSchema },
      plano_feitos: { schema: planoFeitoSchema },
      subtopicos: { schema: subtopicoSchema },
      revisoes_subtopico: { schema: revisaoSubtopicoSchema },
      banco_questoes: { schema: bancoQuestaoSchema },
      pastas_caderno: { schema: pastaCadernoSchema },
      cadernos: { schema: cadernoSchema },
      caderno_questoes: { schema: cadernoQuestaoSchema },
      caderno_resultados: { schema: cadernoResultadoSchema },
      banco_tentativas: {
        schema: bancoTentativaSchema,
        migrationStrategies: {
          // v1: adiciona updated_at e isdeleted. Tentativas antigas (sem
          // updated_at) recebem a data/hora ATUAL da migração, para serem
          // reenviadas UMA vez pelo sync em lote (upsert por id é idempotente).
          1: (oldDoc: any) => ({
            ...oldDoc,
            updated_at: oldDoc.updated_at || new Date().toISOString(),
            isdeleted: false,
          }),
        },
      },
      // Plano de Estudos Inteligente (4 camadas)
      study_tasks: { schema: studyTaskSchema },
      study_theme_timelines: { schema: studyThemeTimelineSchema },
      study_weekly_blocks: { schema: studyWeeklyBlockSchema },
      study_extra_events: { schema: studyExtraEventSchema },
      study_occurrences: { schema: studyOccurrenceSchema },
      // Aulas por dia (v18)
      study_daily_lessons: { schema: studyDailyLessonSchema },
      // Pausas do Plano de Estudos (ETAPA 7)
      study_plan_pauses: { schema: studyPlanPauseSchema },
      // Study Rats — cache de leitura dos check-ins da própria usuária
      study_posts: { schema: studyPostSchema },
      // Meu Segundo Cérebro
      study_notes: { schema: studyNoteSchema },
      study_note_aliases: { schema: studyNoteAliasSchema },
      study_note_analises: { schema: studyNoteAnaliseSchema },
      study_note_links: { schema: studyNoteLinkSchema },
      study_note_refs: { schema: studyNoteRefSchema },
    });

    console.log('✅ Banco local criado com sucesso (v16).');
    dbInstance = db;
    return db;
  } catch (error: any) {
    console.error('❌ Erro ao criar banco:', error);
    throw error;
  } finally {
    isCreating = false;
  }
}

// ============================================================
// SYNC
// ============================================================

let isSyncing = false;
// Quando o último sync terminou SEM erro. Evita sincronizar de novo à toa
// (cada sync faz ~38 requisições e varre o banco local inteiro).
let ultimoSyncOkEm = 0;

/** Sincroniza só se o último sync bem-sucedido for mais antigo que `maxIdadeMs`. */
export function syncSeDesatualizado(
  userId: string,
  onComplete?: () => void,
  maxIdadeMs: number = 2 * 60 * 1000
): Promise<void> {
  if (Date.now() - ultimoSyncOkEm < maxIdadeMs) return Promise.resolve();
  return syncWithSupabase(userId, onComplete) as Promise<void>;
}

export async function syncWithSupabase(userId: string, onComplete?: () => void) {
  if (isSyncing) {
    console.log('⏳ Sincronização já em andamento.');
    return;
  }
  isSyncing = true;
  const syncStartTime = new Date().toISOString();
  let houveErro = false;

  try {
    const { processPendingOperations } = await import('@/services/queueService');
    console.log('📦 Processando operações pendentes...');
    await processPendingOperations();

    const database = await getDb();
    const supabaseClient = await getSupabaseWithToken();
    const userIdStr = String(userId);

    // Troca de conta no mesmo navegador: o banco local é um só para todas as contas,
    // e o sync de compartilhados da OUTRA conta remove do aparelho os dados desta.
    // Por isso, quando a conta muda, zera o lastSync desta conta para forçar um
    // pull COMPLETO e trazer tudo de volta do servidor.
    try {
      const ultimaConta = localStorage.getItem(LAST_SYNCED_USER_KEY);
      if (ultimaConta !== userIdStr) {
        console.log(`🔄 Conta diferente da última sincronizada neste aparelho — forçando pull completo.`);
        localStorage.removeItem(getLastSyncKey(userIdStr));
        localStorage.setItem(LAST_SYNCED_USER_KEY, userIdStr);
      }
    } catch { /* ignore */ }

    // Flashcards e decks primeiro, para aparecerem logo: a fila já foi processada
    // acima, e aqui o reenvio (se pendente) e o PUSH rodam antes do PULL.
    try {
      const flashcardsSync = await sincronizarFlashcardsDecks(userIdStr);
      if (!flashcardsSync.ok) {
        houveErro = true;
        console.error('❌ Sync flashcards/decks falhou:', flashcardsSync.erro);
      }
    } catch (flashcardsErr) {
      houveErro = true;
      console.error('❌ Erro no sync de flashcards/decks:', flashcardsErr);
    }
    // Avisa a tela mesmo com erro: parte dos dados pode ter chegado.
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('revisaflash:flashcards-sincronizados', { detail: userIdStr }));
    }

    const lastSyncGlobal = readLastSync(userId);
    if (lastSyncGlobal === '1970-01-01T00:00:00Z') {
      console.log('🔄 Pull COMPLETO (lastSyncTimestamp zerado).');
    } else {
      console.log(`🔄 Pull incremental a partir de ${lastSyncGlobal}.`);
    }

    const collectionsToCheck = [
      'disciplines', 'topics', 'errors',
      'revisoes', 'study_records', 'user_settings',
      'listas_pastas', 'listas', 'questoes_lista', 'progresso_lista',
      'progresso_simulado', 'resultados_lista', 'resultados_simulado',
      'simulados', 'simulados_pastas',
      'pdf_highlights', 'pdf_notes',
      'pdf_text_boxes',
      'files',
      'aula_materiais',
      'planos', 'plano_feitos', 'subtopicos', 'revisoes_subtopico',
      'anotacoes_questao',
      'banco_questoes', 'pastas_caderno', 'cadernos', 'caderno_resultados', 'banco_tentativas',
      // Plano de Estudos Inteligente
      'study_tasks', 'study_theme_timelines', 'study_weekly_blocks', 'study_extra_events', 'study_occurrences',
      // Aulas por dia (v18)
      'study_daily_lessons',
      // Pausas do Plano de Estudos (ETAPA 7)
      'study_plan_pauses',
    ];
    const emptyCollections = new Set<string>();
    for (const name of collectionsToCheck) {
      const collection = database.collections[name];
      if (collection) {
        // count() só conta no banco local; antes, find().exec() carregava TODOS
        // os documentos de TODAS as coleções na memória só para ver se havia algum.
        const total = await collection.count().exec();
        if (total === 0) {
          emptyCollections.add(name);
          console.log(`📭 Coleção "${name}" vazia — pull completo será forçado.`);
        }
      }
    }

    const collections = [
      'disciplines', 'topics', 'errors',
      'revisoes', 'study_records', 'user_settings',
      'listas_pastas', 'listas', 'listas_questoes', 'questoes_lista',
      'progresso_simulado',
      'simulados_pastas',
      'pdf_highlights', 'pdf_notes',
      'pdf_text_boxes',
      'aula_materiais',
      'planos', 'plano_feitos', 'subtopicos', 'revisoes_subtopico',
      'anotacoes_questao',
      'pastas_caderno', 'cadernos', 'caderno_resultados', 'banco_tentativas',
      // Plano de Estudos Inteligente
      'study_tasks', 'study_theme_timelines', 'study_weekly_blocks', 'study_extra_events', 'study_occurrences',
      // Aulas por dia (v18)
      'study_daily_lessons',
      // Pausas do Plano de Estudos (ETAPA 7)
      'study_plan_pauses',
    ];

    // Cada coleção é independente (pull -> grava na própria coleção local -> envia as
    // suas alterações), então rodam em PARALELO, algumas por vez. Antes eram ~34
    // requisições uma esperando a outra (com 150 ms de latência: ~5 s de fila).
    // Única dependência: 'listas_questoes' lê a coleção local 'listas' já atualizada,
    // por isso roda por último.
    const sincronizarColecao = async (name: string): Promise<void> => {
      const collection = database.collections[name];
      if (!collection) return;

      const pullFrom = (name === 'user_settings' || name === 'anotacoes_questao' || emptyCollections.has(name))
        ? '1970-01-01T00:00:00Z' 
        : lastSyncGlobal;

      let supabaseData: any[] = [];
      let error: any = null;

      if (name === 'study_records') {
        const { data, error: rpcError } = await supabaseClient
          .rpc('buscar_study_records_usuario', { p_user_id: userIdStr, p_last_sync: pullFrom });
        if (rpcError) { console.error(`❌ RPC study_records:`, rpcError); houveErro = true; return; }
        supabaseData = data || [];
      } else if (name === 'user_settings') {
        const { data, error: rpcError } = await supabaseClient
          .rpc('buscar_user_settings_usuario', { p_user_id: userIdStr, p_last_sync: pullFrom });
        if (rpcError) { console.error(`❌ RPC user_settings:`, rpcError); houveErro = true; return; }
        supabaseData = data || [];
      } else if (name === 'listas_questoes') {
        const listasCollection = database.collections.listas;
        const userListas = await listasCollection.find({
          selector: { user_id: userIdStr, isdeleted: false }
        }).exec();
        const listaIds = userListas.map(d => d.get('id'));

        if (listaIds.length > 0) {
          const chunkArray = <T,>(arr: T[], size: number): T[][] => {
            const chunks: T[][] = [];
            for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
            return chunks;
          };
          const chunks = chunkArray(listaIds, 100);
          for (const chunk of chunks) {
            const { data, error: queryError } = await buscarTudo(() => supabaseClient
              .from('listas_questoes')
              .select('*')
              .in('lista_id', chunk));
            if (queryError) { console.error(`❌ Pull ${name} (chunk):`, queryError); houveErro = true; continue; }
            if (data) supabaseData.push(...data);
          }
        }
      } else {
        const { data, error: queryError } = await buscarTudo(() => supabaseClient
          .from(name)
          .select('*')
          .eq('user_id', userIdStr)
          .gte('updated_at', pullFrom));
        if (queryError) { console.error(`❌ Pull ${name}:`, queryError); houveErro = true; return; }
        supabaseData = data || [];
      }

      if (supabaseData.length > 0) {
        for (const doc of supabaseData) {
          const existing = await collection.findOne({ selector: { id: doc.id } }).exec();
          if (existing) {
            const localUpdated = existing.get('updated_at') || '1970-01-01T00:00:00Z';
            if (doc.updated_at > localUpdated) {
              await existing.patch(doc);
            }
          } else {
            await collection.insert(doc);
          }
        }
        console.log(`✅ Pull ${name}: ${supabaseData.length}`);
      }

      const localDocs = await collection.find({
        selector: { user_id: userIdStr, updated_at: { $gt: lastSyncGlobal } }
      }).exec();

      if (localDocs.length > 0) {
        const docsToPush = localDocs.map(doc => doc.toJSON());

        if (name === 'study_records') {
          const { error: rpcError } = await supabaseClient
            .rpc('salvar_study_records_batch', { p_records: docsToPush });
          if (rpcError) { console.error(`❌ Push ${name} via RPC:`, rpcError); houveErro = true; }
          else console.log(`✅ Push ${name} via RPC: ${docsToPush.length}`);
        } else if (name === 'user_settings') {
          const { error: rpcError } = await supabaseClient
            .rpc('salvar_user_settings_batch', { p_records: docsToPush });
          if (rpcError) { console.error(`❌ Push ${name} via RPC:`, rpcError); houveErro = true; }
          else console.log(`✅ Push ${name} via RPC: ${docsToPush.length}`);
        } else if (name === 'listas_questoes') {
          // listas_questoes não tem user_id; o push é feito no bloco manual dedicado mais abaixo
          console.log(`⏭️ Push ${name} pulado no loop principal (feito no bloco dedicado)`);
        } else {
          try {
            const result = await pushWithConflictCheck(supabaseClient, name, collection, docsToPush);
            if (result.pushed > 0 || result.skipped > 0) {
              console.log(`✅ Push ${name}: ${result.pushed} enviados, ${result.skipped} em conflito (servidor venceu).`);
            }
          } catch (pushErr) {
            console.error(`❌ Push ${name}:`, pushErr);
            houveErro = true;
          }
        }
      }
    };

    const CONCORRENCIA_SYNC = 6;
    const fila = collections.filter((n) => n !== 'listas_questoes');
    let proximaDaFila = 0;
    const trabalhadores = Array.from({ length: Math.min(CONCORRENCIA_SYNC, fila.length) }, async () => {
      while (proximaDaFila < fila.length) {
        const nomeColecao = fila[proximaDaFila++];
        try {
          await sincronizarColecao(nomeColecao);
        } catch (colErr) {
          // Uma coleção com problema não derruba as outras; marca erro para o
          // lastSync NÃO avançar (a coleção será tentada de novo no próximo sync).
          console.error(`❌ Erro ao sincronizar ${nomeColecao}:`, colErr);
          houveErro = true;
        }
      }
    });
    await Promise.all(trabalhadores);

    {
      const collection = database.collections.files;
      if (collection) {
        // Busca todos os arquivos da conta (são poucos): assim o aparelho também
        // recebe a troca de endereço de arquivos que já estavam guardados.
        const { data, error } = await buscarTudo(() => supabaseClient
          .from('files')
          .select('*')
          .eq('user_id', userIdStr));
        if (error) {
          console.error('❌ Pull files:', error);
          houveErro = true;
        } else if (data) {
          const { novos, atualizados } = await aplicarArquivos(collection, data);
          if (novos > 0) console.log(`✅ Pull files: ${novos} novo(s)`);
          if (atualizados > 0) console.log(`✅ Pull files: ${atualizados} endereço(s) atualizado(s)`);
        }
      }
    }

    {
      const collection = database.collections.aula_materiais;
      if (collection) {
        const pullFrom = emptyCollections.has('aula_materiais') ? '1970-01-01T00:00:00Z' : lastSyncGlobal;
        // O Supabase devolve no máximo 1.000 linhas por consulta; por isso buscamos em páginas até acabar.
        // Material de apoio é COMPARTILHADO: puxa os de todos (o banco já limita a usuários logados).
        const data: any[] = [];
        let error: { message: string } | null = null;
        for (let pagina = 0; pagina < 100; pagina++) {
          const { data: lote, error: erroLote } = await supabaseClient
            .from('aula_materiais')
            .select('*')
            .gte('created_at', pullFrom)
            .order('created_at', { ascending: true })
            .order('id', { ascending: true })
            .range(data.length, data.length + 999);
          if (erroLote) {
            error = erroLote;
            break;
          }
          if (!lote || lote.length === 0) break;
          data.push(...lote);
        }
        if (error) {
          console.error('❌ Pull aula_materiais:', error);
          houveErro = true;
        } else if (data) {
          let added = 0;
          for (const doc of data) {
            const existing = await collection.findOne({ selector: { id: doc.id } }).exec();
            if (!existing) {
              await collection.insert({ ...doc, updated_at: doc.updated_at || doc.created_at });
              added++;
            }
          }
          if (added > 0) console.log(`✅ Pull aula_materiais: ${added} novo(s)`);

          // Propagação de exclusão: busca todos os IDs remotos do usuário
          // e remove do RxDB local os que não estão mais no Supabase.
          try {
            // Também em páginas: com mais de 1.000 materiais, uma lista cortada apagaria materiais locais por engano.
            const remoteIds: Array<{ id: string }> = [];
            let idsError: { message: string } | null = null;
            for (let pagina = 0; pagina < 100; pagina++) {
              const { data: lote, error: erroLote } = await supabaseClient
                .from('aula_materiais')
                .select('id')
                .order('id', { ascending: true })
                .range(remoteIds.length, remoteIds.length + 999);
              if (erroLote) {
                idsError = erroLote;
                break;
              }
              if (!lote || lote.length === 0) break;
              remoteIds.push(...lote);
            }

            if (!idsError && Array.isArray(remoteIds)) {
              const remoteIdSet = new Set(remoteIds.map(r => r.id));
              const localDocs = await collection.find().exec();

              let removed = 0;
              for (const localDoc of localDocs) {
                if (!remoteIdSet.has(localDoc.id)) {
                  await localDoc.remove();
                  removed++;
                }
              }
              if (removed > 0) console.log(`🗑️ Pull aula_materiais: ${removed} órfão(s) removido(s) localmente`);
            } else if (idsError) {
              console.warn('⚠️ Falha ao buscar IDs remotos para limpeza de aula_materiais:', idsError.message);
            }
          } catch (cleanupErr) {
            console.warn('⚠️ Erro inesperado na limpeza de aula_materiais:', cleanupErr);
          }
        }
      }
    }

    {
      const collection = database.collections.resultados_lista;
      const { data, error } = await buscarTudo(() => supabaseClient
        .from('resultados_lista')
        .select('*')
        .eq('user_id', userIdStr)
        // Só o que mudou desde o último sync (tudo, se não houver cópia local)
        .or(`updated_at.gte."${emptyCollections.has('resultados_lista') ? '1970-01-01T00:00:00Z' : lastSyncGlobal}",updated_at.is.null`));
      if (error) { console.error('❌ Pull resultados_lista:', error); houveErro = true; }
      else if (data) {
        let atualizados = 0;
        for (const doc of data) {
          const existing = await collection.findOne({ selector: { id: doc.id } }).exec();
          if (existing) {
            const remoteTs = doc.updated_at || doc.created_at;
            const localTs = existing.get('updated_at') || existing.get('created_at') || '1970-01-01T00:00:00Z';
            if (remoteTs > localTs) { await existing.patch(doc); atualizados++; }
          } else { await collection.insert(doc); atualizados++; }
        }
        console.log(`✅ Pull resultados_lista: ${atualizados} novos/atualizados`);
      }
      const localDocs = await collection.find({
        selector: { user_id: userIdStr, updated_at: { $gt: lastSyncGlobal } }
      }).exec();
      if (localDocs.length > 0) {
        try {
          const result = await pushWithConflictCheck(supabaseClient, 'resultados_lista', collection, localDocs.map(d => d.toJSON()));
          if (result.pushed > 0 || result.skipped > 0) {
            console.log(`✅ Push resultados_lista: ${result.pushed} enviados, ${result.skipped} em conflito.`);
          }
        } catch (pushErr) {
          console.error('❌ Push resultados_lista:', pushErr);
          houveErro = true;
        }
      }
    }

    {
      const collection = database.collections.resultados_simulado;
      const { data, error } = await buscarTudo(() => supabaseClient
        .from('resultados_simulado')
        .select('*')
        .eq('user_id', userIdStr)
        // Só o que mudou desde o último sync (tudo, se não houver cópia local)
        .or(`updated_at.gte."${emptyCollections.has('resultados_simulado') ? '1970-01-01T00:00:00Z' : lastSyncGlobal}",updated_at.is.null`));
      if (error) { console.error('❌ Pull resultados_simulado:', error); houveErro = true; }
      else if (data) {
        let atualizados = 0;
        for (const doc of data) {
          const existing = await collection.findOne({ selector: { id: doc.id } }).exec();
          if (existing) {
            const remoteTs = doc.updated_at || doc.created_at;
            const localTs = existing.get('updated_at') || existing.get('created_at') || '1970-01-01T00:00:00Z';
            if (remoteTs > localTs) { await existing.patch(doc); atualizados++; }
          } else { await collection.insert(doc); atualizados++; }
        }
        console.log(`✅ Pull resultados_simulado: ${atualizados} novos/atualizados`);
      }
      const localDocs = await collection.find({
        selector: { user_id: userIdStr, updated_at: { $gt: lastSyncGlobal } }
      }).exec();
      if (localDocs.length > 0) {
        try {
          const result = await pushWithConflictCheck(supabaseClient, 'resultados_simulado', collection, localDocs.map(d => d.toJSON()));
          if (result.pushed > 0 || result.skipped > 0) {
            console.log(`✅ Push resultados_simulado: ${result.pushed} enviados, ${result.skipped} em conflito.`);
          }
        } catch (pushErr) {
          console.error('❌ Push resultados_simulado:', pushErr);
          houveErro = true;
        }
      }
    }

    {
      const collection = database.collections.caderno_questoes;
      const cadernosCollection = database.collections.cadernos;
      const userCadernos = await cadernosCollection.find({
        selector: { user_id: userIdStr, isdeleted: false }
      }).exec();
      const cadernoIds = userCadernos.map(d => d.get('id'));

      if (cadernoIds.length > 0) {
        const chunkArray = <T,>(arr: T[], size: number): T[][] => {
          const chunks: T[][] = [];
          for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
          return chunks;
        };
        const chunks = chunkArray(cadernoIds, 100);
        const noServidor = new Map<string, any>();
        for (const chunk of chunks) {
          const { data, error } = await buscarTudo(() => supabaseClient
            .from('caderno_questoes')
            .select('*')
            .in('caderno_id', chunk));
          if (error) { console.error('❌ Pull caderno_questoes (chunk):', error); houveErro = true; continue; }
          if (!data) continue;
          for (const doc of data) noServidor.set(doc.id, doc);
          for (const doc of data) {
            const existing = await collection.findOne({ selector: { id: doc.id } }).exec();
            if (!existing) { await collection.insert(doc); }
          }
        }
        const localLinks = await collection.find({ selector: { caderno_id: { $in: cadernoIds } } }).exec();
        // Envia só vínculos novos ou reordenados (antes reenviava e rebaixava todos)
        const toPush = localLinks.map(d => d.toJSON()).filter((l: any) => {
          const remoto = noServidor.get(l.id);
          return !remoto || remoto.ordem !== l.ordem;
        });
        if (toPush.length > 0) {
          try {
            const result = await pushWithConflictCheck(supabaseClient, 'caderno_questoes', collection, toPush);
            if (result.pushed > 0 || result.skipped > 0) {
              console.log(`✅ Push caderno_questoes: ${result.pushed} enviados, ${result.skipped} em conflito.`);
            }
          } catch (pushErr) {
            console.error('❌ Push caderno_questoes:', pushErr);
            houveErro = true;
          }
        }
      }
    }

    {
      const collection = database.collections.listas_questoes;
      const listasCollection = database.collections.listas;
      const userListas = await listasCollection.find({
        selector: { user_id: userIdStr, isdeleted: false }
      }).exec();
      const listaIds = userListas.map(d => d.get('id'));

      if (listaIds.length > 0) {
        const chunkArray = <T,>(arr: T[], size: number): T[][] => {
          const chunks: T[][] = [];
          for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
          return chunks;
        };
        const chunks = chunkArray(listaIds, 100);
        const noServidor = new Map<string, any>();
        for (const chunk of chunks) {
          const { data, error } = await buscarTudo(() => supabaseClient
            .from('listas_questoes')
            .select('*')
            .in('lista_id', chunk));
          if (error) { console.error('❌ Pull listas_questoes (chunk):', error); houveErro = true; continue; }
          if (!data) continue;
          for (const doc of data) noServidor.set(doc.id, doc);
          for (const doc of data) {
            const existing = await collection.findOne({ selector: { id: doc.id } }).exec();
            if (existing) {
              if (existing.get('ordem') !== doc.ordem) {
                await existing.patch({ ordem: doc.ordem });
              }
            } else { await collection.insert(doc); }
          }
        }
        const localLinks = await collection.find({ selector: { lista_id: { $in: listaIds } } }).exec();
        // Envia só vínculos novos ou reordenados (antes reenviava e rebaixava todos)
        const toPush = localLinks.map(d => d.toJSON()).filter((l: any) => {
          const remoto = noServidor.get(l.id);
          return !remoto || remoto.ordem !== l.ordem;
        });
        if (toPush.length > 0) {
          try {
            const result = await pushWithConflictCheck(supabaseClient, 'listas_questoes', collection, toPush);
            if (result.pushed > 0 || result.skipped > 0) {
              console.log(`✅ Push listas_questoes: ${result.pushed} enviados, ${result.skipped} em conflito.`);
            }
          } catch (pushErr) {
            console.error('❌ Push listas_questoes:', pushErr);
            houveErro = true;
          }
        }
      }
    }

    {
      // As questões de uma lista não pertencem necessariamente ao dono dela (lista importada ou
      // compartilhada aponta para questões de outro user_id) e várias não têm updated_at. Por isso o
      // pull genérico por user_id + updated_at voltava vazio para sempre e a lista abria sem questões.
      // Aqui buscamos exatamente as questões referenciadas pelos links que já estão no banco local.
      const questoesCollection = database.collections.questoes_lista;
      const linksCollection = database.collections.listas_questoes;
      if (questoesCollection && linksCollection) {
        const chunkArray = <T,>(arr: T[], size: number): T[][] => {
          const chunks: T[][] = [];
          for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
          return chunks;
        };

        const linkDocs = await linksCollection.find({ selector: {} }).exec();
        const questaoIds = Array.from(
          new Set(linkDocs.map((d: any) => d.get('questao_id')).filter(Boolean))
        ) as string[];

        // Só baixa as que faltam. Edições chegam pelo pull geral e pelo de compartilhados.
        const jaTenho: Map<string, any> = await questoesCollection.findByIds(questaoIds).exec();
        const faltando = questaoIds.filter((id) => !jaTenho.has(id));

        let baixadas = 0;
        for (const chunk of chunkArray(faltando, 100)) {
          const { data, error } = await supabaseClient
            .from('questoes_lista')
            .select('*')
            .in('id', chunk);
          if (error) {
            console.error('❌ Pull questoes_lista (por lista):', error);
            houveErro = true;
            continue;
          }
          if (!data) continue;
          for (const doc of data) {
            const existing = await questoesCollection.findOne({ selector: { id: doc.id } }).exec();
            if (existing) {
              const localTs = existing.get('updated_at') || '';
              if (doc.updated_at && doc.updated_at > localTs) {
                await existing.patch(doc);
              }
            } else {
              await questoesCollection.insert(doc);
              baixadas++;
            }
          }
        }
        if (baixadas > 0) console.log(`✅ Pull questoes_lista (por lista): ${baixadas}`);
      }
    }

    {
      const chunkArray = <T,>(arr: T[], size: number): T[][] => {
        const chunks: T[][] = [];
        for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
        return chunks;
      };
      const simuladosCollection = database.collections.simulados;
      const pullFrom = emptyCollections.has('simulados') ? '1970-01-01T00:00:00Z' : lastSyncGlobal;
      const { data: simData, error: simErr } = await buscarTudo(() => supabaseClient
        .from('simulados')
        .select('*')
        .eq('created_by', userIdStr)
        .eq('isdeleted', false)
        .gte('updated_at', pullFrom));
      if (!simErr && simData) {
        for (const doc of simData) {
          const existing = await simuladosCollection.findOne({ selector: { id: doc.id } }).exec();
          if (existing) {
            if (doc.updated_at > (existing.get('updated_at') || '1970-01-01T00:00:00Z')) {
              await existing.patch(doc);
            }
          } else { await simuladosCollection.insert(doc); }
        }
        if (simData.length > 0) console.log(`✅ Pull simulados: ${simData.length}`);
      } else if (simErr) {
        console.error('❌ Pull simulados:', simErr);
        houveErro = true;
      }

      const questoesCollection = database.collections.questoes;
      const localSimsAll = await simuladosCollection.find({ selector: { created_by: userIdStr } }).exec();
      const simIds = localSimsAll.map(d => d.get('id'));

      if (simIds.length > 0) {
        const simIdChunks = chunkArray(simIds, 100);
        for (const chunk of simIdChunks) {
          // Primeiro só os ids; as linhas inteiras apenas do que falta no aparelho
          const { data: remotos, error: qErr } = await buscarTudo(() => supabaseClient
            .from('questoes')
            .select('id')
            .in('simulado_id', chunk)
            .eq('isdeleted', false));
          if (qErr) { console.error('❌ Pull questoes (chunk):', qErr); houveErro = true; continue; }
          if (!remotos) continue;
          const ids = remotos.map((r: any) => r.id);
          const jaTenho: Map<string, any> = await questoesCollection.findByIds(ids).exec();
          const faltando = ids.filter((id: string) => !jaTenho.has(id));
          const qData: any[] = [];
          for (let i = 0; i < faltando.length; i += 100) {
            const { data, error } = await supabaseClient
              .from('questoes')
              .select('*')
              .in('id', faltando.slice(i, i + 100));
            if (error) { console.error('❌ Pull questoes:', error); houveErro = true; continue; }
            qData.push(...(data || []));
          }
          for (const doc of qData) {
            const existing = await questoesCollection.findOne({ selector: { id: doc.id } }).exec();
            if (!existing) { await questoesCollection.insert(doc); }
          }
        }

        const altCollection = database.collections.alternativas;
        const localQ = await questoesCollection.find({ selector: { simulado_id: { $in: simIds } } }).exec();
        const qIds = localQ.map(d => d.get('id'));
        if (qIds.length > 0) {
          const qIdChunks = chunkArray(qIds, 100);
          for (const chunk of qIdChunks) {
            // Primeiro só os ids; as linhas inteiras apenas do que falta no aparelho
          const { data: remotos, error: aErr } = await buscarTudo(() => supabaseClient
            .from('alternativas')
            .select('id')
            .in('questao_id', chunk)
            .eq('isdeleted', false));
          if (aErr) { console.error('❌ Pull alternativas (chunk):', aErr); houveErro = true; continue; }
          if (!remotos) continue;
          const ids = remotos.map((r: any) => r.id);
          const jaTenho: Map<string, any> = await altCollection.findByIds(ids).exec();
          const faltando = ids.filter((id: string) => !jaTenho.has(id));
          const aData: any[] = [];
          for (let i = 0; i < faltando.length; i += 100) {
            const { data, error } = await supabaseClient
              .from('alternativas')
              .select('*')
              .in('id', faltando.slice(i, i + 100));
            if (error) { console.error('❌ Pull alternativas:', error); houveErro = true; continue; }
            aData.push(...(data || []));
          }
            for (const doc of aData) {
              const existing = await altCollection.findOne({ selector: { id: doc.id } }).exec();
              if (!existing) { await altCollection.insert(doc); }
            }
          }
        }
      }

      const localSimsToPush = await simuladosCollection.find({
        selector: { created_by: userIdStr, updated_at: { $gt: lastSyncGlobal } }
      }).exec();
      if (localSimsToPush.length > 0) {
        const toPush = localSimsToPush.map((d: any) => d.toJSON());
        try {
          const result = await pushWithConflictCheck(supabaseClient, 'simulados', simuladosCollection, toPush);
          if (result.pushed > 0 || result.skipped > 0) {
            console.log(`✅ Push simulados: ${result.pushed} enviados, ${result.skipped} em conflito.`);
          }
        } catch (pushErr) {
          console.error('❌ Push simulados:', pushErr);
          houveErro = true;
        }
      }
    }

    try {
      const decksCollection = database.collections.decks;
      const userDecks = await decksCollection.find({
        selector: { user_id: userIdStr, isDeleted: { $ne: true } }
      }).exec();
      const deckIds = userDecks.map(doc => doc.get('id'));

      if (deckIds.length > 0) {
        const sessionsPullFrom = emptyCollections.has('study_sessions')
          ? '1970-01-01T00:00:00Z' : lastSyncGlobal;
        const { data: sessionsData, error } = await buscarTudo(() => supabaseClient
          .from('study_sessions')
          .select('*')
          .in('deckId', deckIds)
          .gte('updated_at', sessionsPullFrom));
        if (error) { console.error('❌ Pull study_sessions:', error); houveErro = true; }
        else if (sessionsData && sessionsData.length > 0) {
          const collection = database.collections.study_sessions;
          for (const doc of sessionsData) {
            const existing = await collection.findOne({ selector: { id: doc.id } }).exec();
            if (existing) {
              if (doc.updated_at > (existing.get('updated_at') || '1970-01-01T00:00:00Z')) {
                await existing.patch(doc);
              }
            } else { await collection.insert(doc); }
          }
        }

        const collection = database.collections.study_sessions;
        const localSessions = await collection.find({
          selector: { updated_at: { $gt: lastSyncGlobal } }
        }).exec();
        if (localSessions.length > 0) {
          const toPush = localSessions.map(d => d.toJSON()).filter(s => deckIds.includes(s.deckId));
          if (toPush.length > 0) {
            try {
              const result = await pushWithConflictCheck(supabaseClient, 'study_sessions', collection, toPush);
              if (result.pushed > 0 || result.skipped > 0) {
                console.log(`✅ Push study_sessions: ${result.pushed} enviados, ${result.skipped} em conflito.`);
              }
            } catch (pushErr) {
              console.error('❌ Push study_sessions:', pushErr);
              houveErro = true;
            }
          }
        }
      }
    } catch (err) {
      console.error('❌ Erro na sincronização de study_sessions:', err);
      houveErro = true;
    }

    try {
      const { syncSharedContent } = await import('./sharedSync');
      const okShared = await syncSharedContent(userIdStr);
      if (!okShared) console.warn('⚠️ Sync de compartilhados incompleto (será retentado).');
    } catch (sharedErr) {
      console.error('❌ Erro no sync de compartilhados:', sharedErr);
    }

    // Anotações: sincronização própria; uma falha aqui não altera houveErro
    await (await import('@/services/notas/notasSync')).sincronizarNotas(userIdStr);

    // ============================================================
    // 🔧 SYNC AUTO-CURATIVA: Se listas têm 0 vínculos locais mas há evidência
    // de que tinham questões (questoes_lista OU resultados_lista/progresso_lista),
    // forçar re-push de questoes_lista e listas_questoes locais.
    // ============================================================
    // Chave localStorage para rastrear quais listas já tiveram AutoHeal tentado
    const AUTOHEAL_ATTEMPTED_KEY = `autoheal_attempted_${userIdStr}`;

    function getAutoHealAttempted(): Set<string> {
      try {
        const raw = localStorage.getItem(AUTOHEAL_ATTEMPTED_KEY);
        return raw ? new Set(JSON.parse(raw)) : new Set();
      } catch { return new Set(); }
    }

    function markAutoHealAttempted(listaId: string): void {
      try {
        const set = getAutoHealAttempted();
        set.add(listaId);
        localStorage.setItem(AUTOHEAL_ATTEMPTED_KEY, JSON.stringify(Array.from(set)));
      } catch { /* ignore */ }
    }

    const autoHealAttempted = getAutoHealAttempted();

    try {
      const listasCollection = database.collections.listas;
      const linksCollection = database.collections.listas_questoes;
      const questoesCollection = database.collections.questoes_lista;
      const resultadosCollection = database.collections.resultados_lista;
      const progressoCollection = database.collections.progresso_lista;

      if (listasCollection && linksCollection && questoesCollection) {
        const userListas = await listasCollection.find({
          selector: { user_id: userIdStr, isdeleted: false }
        }).exec();

        for (const listaDoc of userListas) {
          const lista = listaDoc.toJSON();
          const listaId = lista.id;

          // Pular se AutoHeal já foi tentado para esta lista
          if (autoHealAttempted.has(listaId)) {
            continue;
          }

          // Contar vínculos locais para esta lista
          const localLinks = await linksCollection.find({
            selector: { lista_id: listaId }
          }).exec();
          const vinculosLocal = localLinks.length;

          if (vinculosLocal === 0) {
            // Verificar evidência: questões locais órfãs apontando para esta lista?
            // Como listas_questoes não tem user_id, buscar questões que poderiam pertencer
            // Verificar resultados_lista e progresso_lista para esta lista
            const temResultados = await resultadosCollection.findOne({
              selector: { lista_id: listaId, user_id: userIdStr, isdeleted: false }
            }).exec();

            const temProgresso = await progressoCollection.findOne({
              selector: { lista_id: listaId, user_id: userIdStr, isdeleted: false }
            }).exec();

            // Verificar se há questões locais que poderiam ser desta lista
            // (buscar questões do usuário que não estão linkadas a nenhuma lista)
            // Por simplicidade: se há resultados OU progresso, há evidência
            const haEvidencia = !!temResultados || !!temProgresso;

            if (haEvidencia) {
              console.log(`🔧 [AutoHeal] Lista ${listaId} ("${lista.titulo}") tem 0 vínculos mas há evidência (resultados/progresso). Forçando re-push...`);

              // 1. Push de questões locais do usuário (questoes_lista)
              const localQuestoes = await questoesCollection.find({
                selector: { user_id: userIdStr, isdeleted: false }
              }).exec();

              if (localQuestoes.length > 0) {
                const qToPush = localQuestoes.map(d => d.toJSON());
                console.log(`🔧 [AutoHeal] Re-enviando ${qToPush.length} questões de questoes_lista...`);
                try {
                  await pushWithConflictCheck(supabaseClient, 'questoes_lista', questoesCollection, qToPush);
                } catch (e) {
                  console.error('❌ [AutoHeal] Falha push questoes_lista:', e);
                }
              }

              // 2. Re-criar vínculos listas_questoes baseados nas questões locais
              // Como não sabemos o mapeamento original, tentamos buscar do servidor
              // Se o servidor também estiver vazio, não há o que fazer
              console.log(`🔧 [AutoHeal] Tentando baixar vínculos do servidor para lista ${listaId}...`);
              const { data: serverLinks, error: linkErr } = await supabaseClient
                .from('listas_questoes')
                .select('*')
                .eq('lista_id', listaId);

              if (!linkErr && serverLinks && serverLinks.length > 0) {
                console.log(`🔧 [AutoHeal] Encontrados ${serverLinks.length} vínculos no servidor. Inserindo localmente...`);
                for (const link of serverLinks) {
                  const existing = await linksCollection.findOne({ selector: { id: link.id } }).exec();
                  if (!existing) await linksCollection.insert(link);
                }
                // Push dos links recém-baixados
                const newLocalLinks = await linksCollection.find({ selector: { lista_id: listaId } }).exec();
                if (newLocalLinks.length > 0) {
                  const lToPush = newLocalLinks.map(d => d.toJSON());
                  try {
                    await pushWithConflictCheck(supabaseClient, 'listas_questoes', linksCollection, lToPush);
                    console.log(`✅ [AutoHeal] ${lToPush.length} vínculos re-sincronizados para lista ${listaId}.`);
                  } catch (e) {
                    console.error('❌ [AutoHeal] Falha push listas_questoes:', e);
                  }
                }
              } else {
                console.warn(`⚠️ [AutoHeal] Servidor também não tem vínculos para lista ${listaId}. Dados podem estar perdidos no servidor.`);
              }

              // Marcar que AutoHeal foi tentado para esta lista (evita repetir a cada sync)
              markAutoHealAttempted(listaId);
            }
          }
        }
      }
    } catch (healErr) {
      console.error('❌ [AutoHeal] Erro na sincronização auto-curativa:', healErr);
    }

    // ============================================================
    // 🔍 VERIFICAÇÃO DE INTEGRIDADE: comparar contagens local vs remoto
    // ============================================================
    try {
      const listasCollection = database.collections.listas;
      const linksCollection = database.collections.listas_questoes;
      const questoesCollection = database.collections.questoes_lista;

      if (listasCollection && linksCollection && questoesCollection) {
        const userListas = await listasCollection.find({
          selector: { user_id: userIdStr, isdeleted: false }
        }).exec();

        let totalListas = userListas.length;
        let totalQuestoesLocal = 0;
        let totalVinculosLocal = 0;

        for (const listaDoc of userListas) {
          const lista = listaDoc.toJSON();
          const listaId = lista.id;

          const localLinks = await linksCollection.find({ selector: { lista_id: listaId } }).exec();
          totalVinculosLocal += localLinks.length;

          const questaoIds = localLinks.map(l => l.get('questao_id')).filter(Boolean);
          if (questaoIds.length > 0) {
            const qDocs = await questoesCollection.find({
              selector: { id: { $in: questaoIds } }
            }).exec();
            totalQuestoesLocal += qDocs.length;
          }
        }

        // Contagens remotas (sample: buscar count exato via head)
        let totalQuestoesRemoto = 0;
        let totalVinculosRemoto = 0;

        // Contar questões remotas do usuário
        const { count: qCount } = await supabaseClient
          .from('questoes_lista')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', userIdStr)
          .eq('isdeleted', false);
        totalQuestoesRemoto = qCount || 0;

        // Contar vínculos remotos das listas do usuário
        const listaIds = userListas.map(d => d.get('id'));
        if (listaIds.length > 0) {
          const chunkArray = <T,>(arr: T[], size: number): T[][] => {
            const chunks: T[][] = [];
            for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
            return chunks;
          };
          const chunks = chunkArray(listaIds, 100);
          for (const chunk of chunks) {
            const { count } = await supabaseClient
              .from('listas_questoes')
              .select('*', { count: 'exact', head: true })
              .in('lista_id', chunk);
            totalVinculosRemoto += count || 0;
          }
        }

        // Log permanente de integridade
        console.log(`[INTEGRITY] listas=${totalListas} questoes_local=${totalQuestoesLocal} questoes_remoto=${totalQuestoesRemoto} vinculos_local=${totalVinculosLocal} vinculos_remoto=${totalVinculosRemoto}`);

        // Alerta se remoto < local
        if (totalVinculosRemoto < totalVinculosLocal || totalQuestoesRemoto < totalQuestoesLocal) {
          const msg = `Vínculos dessincronizados detectados (local: ${totalVinculosLocal} vínculos, ${totalQuestoesLocal} questões | remoto: ${totalVinculosRemoto} vínculos, ${totalQuestoesRemoto} questões). Use "Reparar listas" nas Configurações.`;
          console.warn('⚠️ [Integrity] ' + msg);
          // Toast será mostrado via hook no componente que chama syncWithSupabase
          // Disparar evento customizado para UI reagir
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('revisaflash:integrity-alert', {
              detail: { message: msg, userId: userIdStr }
            }));
          }
        }
      }
    } catch (integrityErr) {
      console.error('❌ [Integrity] Erro na verificação de integridade:', integrityErr);
    }

    // ============================================================
    // STUDY RATS — check-ins da própria usuária (somente PULL, nunca push)
    // ============================================================
    // A policy de leitura do banco também libera posts de amizades; por isso o
    // filtro por user_id + kind = 'checkin' é obrigatório aqui, senão cairiam no
    // cache local e no calendário. Os apagados (is_deleted = true) também vêm para
    // serem removidos localmente.
    {
      const collection = database.collections.study_posts;
      if (collection) {
        try {
          const remoteRows: any[] = [];
          for (let pagina = 0; pagina < 100; pagina++) {
            const { data: lote, error: erroLote } = await supabaseClient
              .from('study_posts')
              .select('id, user_id, kind, category, title, caption, subject, duration_min, study_date, study_time, in_feed, created_at, updated_at, is_deleted')
              .eq('user_id', userIdStr)
              .eq('kind', 'checkin')
              .order('created_at', { ascending: true })
              .order('id', { ascending: true })
              .range(remoteRows.length, remoteRows.length + 999);
            if (erroLote) throw erroLote;
            if (!lote || lote.length === 0) break;
            remoteRows.push(...lote);
          }

          const photosByPost = new Map<string, Array<{ id: string; path: string; position: number }>>();
          const ids = remoteRows.map((r) => r.id);
          for (let i = 0; i < ids.length; i += 100) {
            const chunk = ids.slice(i, i + 100);
            const { data: fotos, error: erroFotos } = await supabaseClient
              .from('study_post_photos')
              .select('id, post_id, photo_path, position')
              .in('post_id', chunk)
              .order('position', { ascending: true });
            if (erroFotos) throw erroFotos;
            for (const foto of fotos || []) {
              const lista = photosByPost.get(foto.post_id) || [];
              lista.push({ id: foto.id, path: foto.photo_path, position: foto.position });
              photosByPost.set(foto.post_id, lista);
            }
          }

          const remoteIds = new Set<string>();
          for (const row of remoteRows) {
            remoteIds.add(row.id);
            const existing = await collection.findOne({ selector: { id: row.id } }).exec();

            if (row.is_deleted === true) {
              if (existing) await existing.remove();
              continue;
            }

            const doc = {
              id: row.id,
              user_id: row.user_id,
              kind: row.kind,
              category: row.category ?? null,
              title: row.title ?? null,
              caption: row.caption ?? null,
              subject: row.subject ?? null,
              duration_min: row.duration_min ?? 0,
              study_date: row.study_date || '',
              study_time: row.study_time ?? null,
              in_feed: row.in_feed === true,
              created_at: row.created_at,
              updated_at: row.updated_at || row.created_at,
              isDeleted: false,
              photos: (photosByPost.get(row.id) || []).sort((a, b) => a.position - b.position),
            };

            if (existing) {
              const localTs = existing.get('updated_at') || '1970-01-01T00:00:00Z';
              if ((doc.updated_at || '') >= localTs) {
                await existing.patch(doc);
              }
            } else {
              await collection.insert(doc);
            }
          }

          const locais = await collection.find({ selector: { user_id: userIdStr } }).exec();
          let removidos = 0;
          for (const local of locais) {
            if (!remoteIds.has(local.get('id'))) {
              await local.remove();
              removidos++;
            }
          }
          console.log(
            `🐭 Study Rats: ${remoteRows.length} check-in(s) no cache local${removidos ? `, ${removidos} removido(s)` : ''}.`,
          );
        } catch (studyRatsErr) {
          console.error('❌ Pull study_posts:', studyRatsErr);
          houveErro = true;
        }
      }
    }

    if (houveErro) {
      console.warn('⚠️ Houve erros durante a sincronização. lastSyncTimestamp NÃO será avançado.');
    } else {
      writeLastSync(userId, syncStartTime);
      ultimoSyncOkEm = Date.now();
      console.log('✅ Sincronização concluída.');
    }

    if (onComplete) onComplete();

  } catch (err) {
    console.error('❌ Erro na sincronização:', err);
  } finally {
    isSyncing = false;
  }
}

// ============================================================
// PULL SOB DEMANDA DO BANCO DE QUESTÕES
// ============================================================
// Função antiga mantida por compatibilidade (paginação manual)
export async function pullBancoQuestoesOtimizado(userId: string, pagina: number = 0, limite: number = 50) {
  try {
    const database = await getDb();
    const supabaseClient = await getSupabaseWithToken();
    
    const offset = pagina * limite;
    
    console.log(`📥 Baixando lote de questões do banco global (offset: ${offset}, limite: ${limite})...`);

    const { data, error } = await supabaseClient
      .from('banco_questoes')
      .select('id, user_id, banca, ano, concurso, cargo, disciplina, assunto, subassunto, tipo_questao, enunciado, alternativas, gabarito_letra, gabarito_ce, imagem_url, hash_dedup, url_origem, arquivo_origem, importado_em, created_at, updated_at, isdeleted')
      .eq('isdeleted', false)
      .order('created_at', { ascending: false })
      .range(offset, offset + limite - 1);

    if (error) {
      console.error('❌ Erro ao baixar lote do banco global:', error);
      return { success: false, error: error.message };
    }

    if (!data || data.length === 0) {
      return { success: true, count: 0 };
    }

    const collection = database.collections.banco_questoes;
    for (const doc of data) {
      const existing = await collection.findOne({ selector: { id: doc.id } }).exec();
      if (!existing) {
        await collection.insert(doc);
      }
    }

    console.log(`✅ Baixadas ${data.length} questões do banco global.`);
    return { success: true, count: data.length };
  } catch (err: any) {
    console.error('❌ Falha no pullBancoQuestoesOtimizado:', err);
    return { success: false, error: err.message };
  }
}

// ============================================================
// PULL INCREMENTAL DO BANCO DE QUESTÕES
// ============================================================
// Antes: a cada abertura da aba baixava o banco INTEIRO e fazia um findOne por
// questão. Agora:
//  - guarda um "cursor" (updated_at + id da última questão recebida) e só pede
//    o que mudou depois dele;
//  - no máximo 1 pull a cada 10 minutos (use { force: true } para ignorar);
//  - confere os ids do lote de uma só vez e grava com bulkInsert;
//  - se o banco local estiver vazio, ignora o cursor e faz o pull completo.
// Não sobrescreve questões que já existem localmente (preserva o comentário
// em cache); só propaga exclusões (isdeleted).
const BANCO_COLUNAS =
  'id, user_id, banca, ano, concurso, cargo, disciplina, assunto, subassunto, tipo_questao, enunciado, alternativas, gabarito_letra, gabarito_ce, imagem_url, hash_dedup, url_origem, arquivo_origem, importado_em, created_at, updated_at, isdeleted';

export async function pullTodasQuestoesBanco(userId: string, opts: { force?: boolean } = {}) {
  const LIMITE_POR_LOTE = 500;
  const MAX_LOTES = 100; // segurança: até 50.000 questões por execução
  let totalBaixadas = 0;
  let totalJaExistiam = 0;
  let lotesProcessados = 0;

  try {
    const database = await getDb();
    const collection = database.collections.banco_questoes;
    const totalLocal = await collection.count().exec();

    // Intervalo mínimo entre pulls — só vale se já há questões locais
    // (banco local vazio, ex.: recriado, sempre baixa tudo).
    if (!opts.force && totalLocal > 0) {
      const ultimo = Number(localStorage.getItem(BANCO_PULL_AT_KEY) || 0);
      if (ultimo && Date.now() - ultimo < BANCO_PULL_INTERVALO_MS) {
        return { success: true, total: 0, jaExistiam: 0, pulado: true };
      }
    }

    const supabaseClient = await getSupabaseWithToken();

    // Banco local vazio => ignora o cursor e baixa tudo
    let cursor: { updated_at: string; id: string } | null = null;
    if (totalLocal > 0) {
      try {
        const bruto = localStorage.getItem(BANCO_PULL_CURSOR_KEY);
        if (bruto) cursor = JSON.parse(bruto);
      } catch { cursor = null; }
    }

    console.log(cursor ? `📥 Pull incremental do banco de questões (após ${cursor.updated_at})...` : '📥 Pull completo do banco de questões...');

    while (lotesProcessados < MAX_LOTES) {
      let query = supabaseClient
        .from('banco_questoes')
        .select(BANCO_COLUNAS)
        .order('updated_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(LIMITE_POR_LOTE);

      if (cursor) {
        // Mesmo updated_at pode se repetir (importação em lote), por isso o id desempata.
        query = query.or(
          `updated_at.gt."${cursor.updated_at}",and(updated_at.eq."${cursor.updated_at}",id.gt."${cursor.id}")`
        );
      } else {
        query = query.eq('isdeleted', false);
      }

      const { data, error } = await query;
      if (error) {
        console.error(`❌ Erro no lote ${lotesProcessados + 1}:`, error);
        return { success: false, error: error.message, total: totalBaixadas, jaExistiam: totalJaExistiam };
      }
      if (!data || data.length === 0) break;

      // Um único acesso ao banco local para saber quais ids já existem.
      // findByIds usa a chave primária (rápido); find({ id: { $in } }) no RxDB 14
      // faz varredura completa da coleção.
      const idsLote = data.map((d: any) => d.id);
      const existentesPorId: Map<string, any> = await collection.findByIds(idsLote).exec();

      const paraInserir: any[] = [];
      for (const doc of data as any[]) {
        const local = existentesPorId.get(doc.id);
        if (!local) {
          if (!doc.isdeleted) paraInserir.push(doc);
        } else {
          totalJaExistiam++;
          if (doc.isdeleted && !local.get('isdeleted')) {
            await local.patch({ isdeleted: true, updated_at: doc.updated_at });
          }
        }
      }

      if (paraInserir.length > 0) {
        const res = await collection.bulkInsert(paraInserir);
        totalBaixadas += paraInserir.length - (res.error?.length || 0);
      }

      const ultimaLinha: any = data[data.length - 1];
      cursor = { updated_at: ultimaLinha.updated_at, id: ultimaLinha.id };
      localStorage.setItem(BANCO_PULL_CURSOR_KEY, JSON.stringify(cursor));

      lotesProcessados++;
      if (data.length < LIMITE_POR_LOTE) break;
    }

    localStorage.setItem(BANCO_PULL_AT_KEY, String(Date.now()));
    console.log(`✅ Pull do banco de questões: ${totalBaixadas} novas, ${totalJaExistiam} já existiam.`);
    return { success: true, total: totalBaixadas, jaExistiam: totalJaExistiam };
  } catch (err: any) {
    console.error('❌ Falha no pullTodasQuestoesBanco:', err);
    return { success: false, error: err.message, total: totalBaixadas, jaExistiam: totalJaExistiam };
  }
}
