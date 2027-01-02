// src/services/flashcardRepository.ts
// Caminho único de gravação de cartões e baralhos (etapa C / P2).
// Toda gravação passa por aqui: carimba updated_at, grava no RxDB, enfileira a operação
// e dispara o processamento da fila sem bloquear a tela.

import { getDb } from '@/lib/db';
import {
  enqueueCreatesEmLote,
  enqueueUpdatesEmLote,
  enqueueOperation,
  processPendingOperations,
} from '@/services/queueService';
import { toast } from "sonner";
import { getSupabaseWithToken } from '@/lib/supabaseClient';

type CartaoParaInserir = {
  id: string;
  deck_id: string;
  user_id: string;
  front: string;
  back: string;
  topico?: string | null;
  difficulty: number;
  stability: number;
  retrievability?: number;
  dueDate: string | null;
  reps: number;
  lapses: number;
  lastReview: string | null;
  state: number;
  elapsed_days: number;
  scheduled_days: number;
  createdAt: string;
  updatedAt?: string; // leitura de documentos antigos (não grava)
  shared_card_id?: string | null;
  isDeleted?: boolean;
  front_image_url?: string | null;
  back_image_url?: string | null;
};

type CartaoParaAtualizar = {
  id: string;
  [campo: string]: any;
};

type BaralhoParaInserir = {
  id: string;
  user_id: string;
  owner_id: string;
  name: string;
  description: string;
  createdAt: string;
  color?: string;
  isDeleted?: boolean;
  is_shared: boolean;
  shared_with: string[];
};

type BaralhoParaAtualizar = {
  id: string;
  [campo: string]: any;
};

const agora = (): string => new Date().toISOString();

// ============================================================
// CARTÕES
// ============================================================

const AVISO_SEM_CONEXAO =
  'Não foi possível consultar as cópias dos membros. Confira a internet e tente de novo. Nada foi alterado.';

/**
 * Ids de TODAS as cópias de um cartão compartilhado, consultados no servidor.
 * O aparelho da dona não baixa os cartões dos membros, então a busca local não basta.
 * Lança erro se a consulta falhar, para nada ser alterado pela metade.
 */
export async function listarCopiasCompartilhadas(
  deckId: string,
  sharedCardId: string,
): Promise<string[]> {
  try {
    const supabase = await getSupabaseWithToken();
    const { data, error } = await supabase
      .from('flashcards')
      .select('id')
      .eq('deck_id', deckId)
      .eq('shared_card_id', sharedCardId);
    if (error) throw error;
    return (data || []).map((linha: { id: string }) => linha.id);
  } catch (e) {
    console.error('❌ Cópias compartilhadas:', e);
    throw new Error(AVISO_SEM_CONEXAO);
  }
}

type OpcoesDeGravacao = {
  /** Enfileira também os ids que não existem neste aparelho (cópias dos membros). */
  incluirRemotos?: boolean;
};

/**
 * Insere vários cartões de uma vez.
 * Grava no RxDB em lote (bulkInsert) e enfileira criações em lote
 * (enqueueCreatesEmLote), evitando varrer a fila uma vez por item.
 */
export async function inserirCartoes(
  cartoes: CartaoParaInserir[],
): Promise<{ local: boolean }> {
  if (cartoes.length === 0) return { local: true };

  const now = agora();
  const db = await getDb();

  const docs = cartoes.map(({ updatedAt, ...c }) => ({
    ...c,
    updated_at: now,
  }));

  const resultadoBulk = await db.flashcards.bulkInsert(docs);
  if (resultadoBulk.error && resultadoBulk.error.length > 0) {
    const mensagem = `Falha ao gravar ${resultadoBulk.error.length} cartão(ões) localmente`;
    toast.error('Erro ao gravar cartões localmente', { description: mensagem });
    throw new Error(mensagem);
  }

  await enqueueCreatesEmLote('flashcards', docs);

  // Dispara o processamento da fila sem bloquear a tela.
  void processPendingOperations();

  return { local: true };
}

/**
 * Atualiza vários cartões. Cada um recebe updated_at e é gravado com
 * incrementalPatch, depois enfileirado como 'update'.
 */
export async function atualizarCartoes(
  atualizacoes: CartaoParaAtualizar[],
  opcoes: OpcoesDeGravacao = {},
): Promise<{ local: boolean }> {
  if (atualizacoes.length === 0) return { local: true };

  const now = agora();
  const db = await getDb();

  const paraFila: CartaoParaAtualizar[] = [];
  for (const att of atualizacoes) {
    const { id, ...dados } = att;
    const doc = await db.flashcards.findOne({ selector: { id } }).exec();
    if (!doc && !opcoes.incluirRemotos) continue;
    if (doc) await doc.incrementalPatch({ ...dados, updated_at: now });

    paraFila.push({ id, ...dados, updated_at: now });
  }
  await enqueueUpdatesEmLote('flashcards', paraFila);

  void processPendingOperations();

  return { local: true };
}

/**
 * Grava a resposta de um cartão: primeiro o cartão, depois a linha do histórico.
 * Se só o histórico falhar, a resposta continua valendo e aparece um aviso.
 */
export async function registrarResposta(
  cartao: CartaoParaAtualizar,
  revisao: { id: string; [campo: string]: any },
): Promise<{ local: boolean }> {
  await atualizarCartoes([cartao]);
  try {
    const db = await getDb();
    await db.flashcard_reviews.insert(revisao);
    await enqueueCreatesEmLote('flashcard_reviews', [revisao]);
    void processPendingOperations();
    return { local: true };
  } catch (e) {
    console.error('❌ Histórico da resposta:', e);
    toast.error('A resposta foi salva, mas o histórico dela não.');
    return { local: false };
  }
}

/**
 * Exclusão lógica (soft delete) de vários cartões.
 */
export async function excluirCartoes(
  ids: string[],
  opcoes: OpcoesDeGravacao = {},
): Promise<{ local: boolean }> {
  if (ids.length === 0) return { local: true };

  const now = agora();
  const db = await getDb();

  const paraFila: CartaoParaAtualizar[] = [];
  for (const id of ids) {
    const doc = await db.flashcards.findOne({ selector: { id } }).exec();
    if (!doc && !opcoes.incluirRemotos) continue;
    if (doc) await doc.incrementalPatch({ isDeleted: true, updated_at: now });

    paraFila.push({ id, isDeleted: true, updated_at: now });
  }
  await enqueueUpdatesEmLote('flashcards', paraFila);

  void processPendingOperations();

  return { local: true };
}

// ============================================================
// BARALHOS
// ============================================================

export async function inserirBaralho(
  baralho: BaralhoParaInserir,
): Promise<{ local: boolean }> {
  const now = agora();
  const db = await getDb();

  const doc = {
    ...baralho,
    updated_at: now,
    isDeleted: baralho.isDeleted ?? false,
  };

  await db.decks.insert(doc);

  await enqueueOperation('create', 'decks', doc);

  void processPendingOperations();

  return { local: true };
}

export async function atualizarBaralho(
  atualizacao: BaralhoParaAtualizar,
): Promise<{ local: boolean }> {
  const { id, ...dados } = atualizacao;
  const now = agora();
  const db = await getDb();

  const doc = await db.decks.findOne({ selector: { id } }).exec();
  if (!doc) {
    throw new Error(`Baralho não encontrado: ${id}`);
  }

  await doc.patch({ ...dados, updated_at: now });

  await enqueueOperation('update', 'decks', { id, ...dados, updated_at: now });

  void processPendingOperations();

  return { local: true };
}
