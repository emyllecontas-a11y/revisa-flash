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
): Promise<{ local: boolean }> {
  if (atualizacoes.length === 0) return { local: true };

  const now = agora();
  const db = await getDb();

  const paraFila: CartaoParaAtualizar[] = [];
  for (const att of atualizacoes) {
    const { id, ...dados } = att;
    const doc = await db.flashcards.findOne({ selector: { id } }).exec();
    if (!doc) continue;
    await doc.incrementalPatch({ ...dados, updated_at: now });

    paraFila.push({ id, ...dados, updated_at: now });
  }
  await enqueueUpdatesEmLote('flashcards', paraFila);

  void processPendingOperations();

  return { local: true };
}

/**
 * Exclusão lógica (soft delete) de vários cartões.
 */
export async function excluirCartoes(ids: string[]): Promise<{ local: boolean }> {
  if (ids.length === 0) return { local: true };

  const now = agora();
  const db = await getDb();

  const paraFila: CartaoParaAtualizar[] = [];
  for (const id of ids) {
    const doc = await db.flashcards.findOne({ selector: { id } }).exec();
    if (!doc) continue;
    await doc.incrementalPatch({ isDeleted: true, updated_at: now });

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
