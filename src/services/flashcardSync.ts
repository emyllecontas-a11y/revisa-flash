// src/services/flashcardSync.ts
// Sincronização de flashcards e decks (etapa C / P3).
//
// Ordem obrigatória: fila → reenvio completo (se pendente) → PUSH → PULL.
// O push primeiro permite ao servidor guardar a versão recusada antes que o
// pull a sobrescreva no aparelho.
//
// Chamado por src/lib/db.ts (syncWithSupabase) para decks e flashcards.

import { getDb } from '@/lib/db';
import { getSupabaseWithToken } from '@/lib/supabaseClient';
import { buscarTudo } from '@/lib/buscarTudo';

const PUSH_LOTE = 200;
const PULL_JANELA_MIN = 5;

// Coluna updatedAt existe no servidor somente em flashcards (conforme diagnóstico).
const COLUNA_UPDATED_AT_NO_SERVIDOR: Record<string, boolean> = {
  flashcards: true,
  decks: false,
};

// ============================================================
// localStorage — cursores e flags (por usuário e por tabela)
// ============================================================

function chaveCursor(tabela: string, userId: string): string {
  return `rf_cursor_${tabela}_${userId}`;
}

function chavePushCursor(tabela: string, userId: string): string {
  return `rf_push_cursor_${tabela}_${userId}`;
}

function chaveReenvio(userId: string): string {
  return `rf_reenvio_c_v2_${userId}`;
}

function lerItem(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}

function gravarItem(chave: string, valor: string): void {
  try {
    localStorage.setItem(chave, valor);
  } catch { /* ignore */ }
}

function removerItem(chave: string): void {
  try {
    localStorage.removeItem(chave);
  } catch { /* ignore */ }
}

export function lerCursor(tabela: string, userId: string): string | null {
  return lerItem(chaveCursor(tabela, userId));
}

export function salvarCursor(tabela: string, userId: string, valor: string | null): void {
  if (valor === null) {
    removerItem(chaveCursor(tabela, userId));
    return;
  }
  gravarItem(chaveCursor(tabela, userId), valor);
}

export function lerPushCursor(tabela: string, userId: string): string | null {
  return lerItem(chavePushCursor(tabela, userId));
}

export function salvarPushCursor(tabela: string, userId: string, valor: string | null): void {
  if (valor === null) {
    removerItem(chavePushCursor(tabela, userId));
    return;
  }
  gravarItem(chavePushCursor(tabela, userId), valor);
}

export function reenvioFeito(userId: string): boolean {
  return lerItem(chaveReenvio(userId)) === '1';
}

export function marcarReenvioFeito(userId: string): void {
  gravarItem(chaveReenvio(userId), '1');
}

/** Remove todos os cursores (pull e push) e a flag de reenvio de uma conta. */
export function limparCursoresDaConta(userId: string): void {
  try {
    const chaves: string[] = [];
    const prefixos = [
      `rf_cursor_flashcards_${userId}`,
      `rf_cursor_decks_${userId}`,
      `rf_push_cursor_flashcards_${userId}`,
      `rf_push_cursor_decks_${userId}`,
      chaveReenvio(userId),
    ];
    // Remove também chaves órfãs de contas antigas que contenham o prefixo genérico.
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (
        k.startsWith('rf_cursor_') ||
        k.startsWith('rf_push_cursor_') ||
        k.startsWith('rf_reenvio_c_')
      ) {
        chaves.push(k);
      }
    }
    prefixos.forEach((p) => {
      if (!chaves.includes(p)) chaves.push(p);
    });
    chaves.forEach((k) => removerItem(k));
  } catch { /* ignore */ }
}

/** Data mais atual entre updated_at, updatedAt, lastReview e createdAt. Nunca "agora". */
function maiorData(doc: any): string | null {
  const candidatos: (string | null | undefined)[] = [
    doc?.updated_at,
    doc?.updatedAt,
    doc?.lastReview,
    doc?.createdAt,
  ];
  let mais: string | null = null;
  let maisMs = -1;
  for (const c of candidatos) {
    if (!c) continue;
    const ms = Date.parse(c);
    if (Number.isNaN(ms)) continue;
    if (ms > maisMs) {
      maisMs = ms;
      mais = c;
    }
  }
  return mais;
}

function removerCamposNaoEnviar(doc: any): any {
  const { updatedAt, server_updated_at, ...rest } = doc || {};
  return rest;
}

// ============================================================
// PUSH — envio de alterações locais para o servidor
// ============================================================

/**
 * Envia documentos do user_id com alteração desde o último envio (push_cursor).
 * Upsert por id em lotes de 200, sem comparar no cliente (o gatilho decide).
 * Não envia updatedAt nem server_updated_at.
 * Devolve o maior updated_at enviado (ou o push_cursor atual, se nada enviado).
 */
async function pushTabela(
  supabaseClient: any,
  tabela: string,
  userId: string,
  pushCursor: string | null
): Promise<string | null> {
  const db = await getDb();
  const collection = db.collections[tabela];
  if (!collection) return pushCursor;

  const desde = pushCursor || '1970-01-01T00:00:00Z';
  const docs = await collection
    .find({
      selector: {
        user_id: userId,
        updated_at: { $gt: desde },
      },
    })
    .exec();

  if (docs.length === 0) return pushCursor;

  let maiorAtual = pushCursor;

  for (let i = 0; i < docs.length; i += PUSH_LOTE) {
    const lote = docs.slice(i, i + PUSH_LOTE).map((d) => {
      const json = d.toJSON();
      if (!json.updated_at && json.updatedAt) {
        json.updated_at = json.updatedAt;
      }
      return removerCamposNaoEnviar(json);
    });

    const { error } = await supabaseClient
      .from(tabela)
      .upsert(lote, { onConflict: 'id', defaultToNull: false });

    if (error) {
      console.error(`❌ Push ${tabela} (lote ${i / PUSH_LOTE + 1}):`, error);
      throw error;
    }

    for (const d of docs.slice(i, i + PUSH_LOTE)) {
      const ts = d.get('updated_at');
      if (ts && (!maiorAtual || Date.parse(ts) > Date.parse(maiorAtual))) {
        maiorAtual = ts;
      }
    }
  }

  return maiorAtual;
}

/** Envia TODOS os baralhos e cartões do usuário (inclusive excluídos). */
async function pushTodos(
  supabaseClient: any,
  tabela: string,
  userId: string
): Promise<string | null> {
  const db = await getDb();
  const collection = db.collections[tabela];
  if (!collection) return null;

  const docs = await collection
    .find({
      selector: { user_id: userId },
    })
    .exec();

  if (docs.length === 0) return null;

  let maiorAtual: string | null = null;

  for (let i = 0; i < docs.length; i += PUSH_LOTE) {
    const lote = docs.slice(i, i + PUSH_LOTE).map((d) =>
      removerCamposNaoEnviar(d.toJSON())
    );

    const { error } = await supabaseClient
      .from(tabela)
      .upsert(lote, { onConflict: 'id', defaultToNull: false });

    if (error) {
      console.error(`❌ Push total ${tabela} (lote ${i / PUSH_LOTE + 1}):`, error);
      throw error;
    }

    for (const d of docs.slice(i, i + PUSH_LOTE)) {
      const ts = d.get('updated_at');
      if (ts && (!maiorAtual || Date.parse(ts) > Date.parse(maiorAtual))) {
        maiorAtual = ts;
      }
    }
  }

  return maiorAtual;
}

// ============================================================
// PULL — baixa alterações do servidor
// ============================================================

function montarConsultaPull(
  supabaseClient: any,
  tabela: string,
  userId: string,
  desde: string | null
): any {
  let query: any;
  if (tabela === 'decks') {
    // Baralhos próprios e compartilhados com o usuário.
    query = supabaseClient
      .from('decks')
      .select('*')
      .or(`user_id.eq.${userId},shared_with.cs.{${userId}}`);
  } else {
    query = supabaseClient.from(tabela).select('*').eq('user_id', userId);
  }

  if (desde) {
    const cincoMinAntes = new Date(Date.parse(desde) - PULL_JANELA_MIN * 60 * 1000)
      .toISOString();
    query = query.gte('server_updated_at', cincoMinAntes);
  }

  return query;
}

/**
 * Baixa (paginado) e aplica localmente as alterações de `tabela`.
 * Cursor = maior server_updated_at recebido.
 */
async function pullTabela(
  supabaseClient: any,
  tabela: string,
  userId: string,
  cursor: string | null
): Promise<string | null> {
  const db = await getDb();
  const collection = db.collections[tabela];
  if (!collection) return cursor;

  // Banco local vazio (ex.: dados do navegador apagados) com cursor antigo no
  // localStorage deixaria de baixar quase tudo. Nesse caso, baixa do zero.
  const temLocal = await collection.findOne({ selector: { user_id: userId } }).exec();
  const desde = temLocal ? cursor : null;

  const montar = () => montarConsultaPull(supabaseClient, tabela, userId, desde);
  const { data, error } = await buscarTudo(montar);
  if (error) {
    console.error(`❌ Pull ${tabela}:`, error);
    throw error;
  }

  const rows = data || [];
  let novoCursor = cursor;

  for (const remoto of rows) {
    await aplicarRemotoLocal(tabela, remoto);
    const su = remoto.server_updated_at || remoto.updated_at;
    if (su && (!novoCursor || Date.parse(su) > Date.parse(novoCursor))) {
      novoCursor = su;
    }
  }

  salvarCursor(tabela, userId, novoCursor);
  return novoCursor;
}

/**
 * Aplica um documento remoto localmente.
 * - Remoto excluído: aplicado mesmo se mais antigo.
 * - Local excluído: nunca é revivido.
 * - Senão: vence o updated_at maior; empate: servidor.
 */
async function aplicarRemotoLocal(tabela: string, remoto: any): Promise<void> {
  const db = await getDb();
  const collection = db.collections[tabela];
  if (!collection) return;

  const id = remoto.id;
  const existente = await collection.findOne({ selector: { id } }).exec();

  const remotoExcluido = remoto.isDeleted === true;
  const remotoTs = Date.parse(remoto.updated_at || remoto.server_updated_at || '');

  const campos = { ...remoto };
  delete campos.id;

  if (existente) {
    const local = existente.toJSON();
    const localExcluido = local.isDeleted === true;

    // Local excluído nunca é revivido.
    if (localExcluido && !remotoExcluido) return;

    const localTs = Date.parse(local.updated_at || local.server_updated_at || '');

    if (remotoExcluido) {
      // Exclusão remota vence sempre, mesmo se mais antiga.
      await existente.patch({
        ...campos,
        isDeleted: true,
        updated_at: remoto.updated_at || local.updated_at,
      });
      return;
    }

    // Vence o updated_at maior; empate: servidor.
    if (Number.isNaN(localTs) || remotoTs >= localTs) {
      await existente.patch(campos);
    }
    return;
  }

  // Não existe localmente: insere (incluindo excluído, para marcar a exclusão).
  await collection.insert({ ...remoto });
}

// ============================================================
// Reenvio completo — uma vez por aparelho e conta
// ============================================================

/**
 * Reenvio completo de flashcards e decks.
 * (a) updated_at = max(updated_at, updatedAt, lastReview, createdAt) por cartão.
 * (b) Fila: renomeia data.updatedAt -> data.updated_at (tabelas sem updatedAt no servidor)
 *     e reativa operações failed=todas essas tabelas.
 * (c) Envia todos os baralhos e cartões do usuário (inclusive excluídos).
 * (d) Marca a flag somente se tudo for aceito sem erro.
 */
async function reenvioCompleto(
  supabaseClient: any,
  userId: string
): Promise<{ ok: boolean; erro?: any }> {
  try {
    const db = await getDb();

    // (a) Carimba updated_at com a maior data existente (nunca "agora").
    for (const tabela of ['flashcards', 'decks']) {
      const collection = db.collections[tabela];
      if (!collection) continue;
      const docs = await collection.find({ selector: { user_id: userId } }).exec();
      for (const doc of docs) {
        const json = doc.toJSON();
        const m = maiorData(json);
        const atual = json.updated_at;
        if (m && (!atual || Date.parse(m) > Date.parse(atual))) {
          await doc.incrementalPatch({ updated_at: m });
        }
      }
    }

    // (b) Fila: renomeia updatedAt -> updated_at onde a coluna não existe no servidor
    //     e reativa operações com failed=true dessas tabelas.
    const opsCollection = db.collections.pending_operations;
    if (opsCollection) {
      const ops = await opsCollection
        .find({
          selector: {
            user_id: userId,
            table_name: { $in: ['flashcards', 'decks'] },
          },
        })
        .exec();
      for (const op of ops) {
        const json = op.toJSON();
        let mudou = false;
        const patches: Record<string, any> = {};

        const data = { ...(json.data || {}) };
        if (
          data.updatedAt !== undefined &&
          !COLUNA_UPDATED_AT_NO_SERVIDOR[json.table_name]
        ) {
          data.updated_at = data.updatedAt;
          delete data.updatedAt;
          patches.data = data;
          mudou = true;
        }

        if (json.failed === true) {
          patches.failed = false;
          patches.failed_at = null;
          patches.retries = 0;
          mudou = true;
        }

        if (mudou) {
          await op.patch(patches);
        }
      }
    }

    // (c) Envia todos os baralhos e cartões do usuário, inclusive excluídos.
    // Baralhos primeiro: um cartão referencia deck_id, então o baralho deve
    // existir no servidor antes.
    let maiorDeck: string | null = null;
    let maiorFlash: string | null = null;
    try {
      maiorDeck = await pushTodos(supabaseClient, 'decks', userId);
    } catch (e) {
      return { ok: false, erro: e };
    }
    try {
      maiorFlash = await pushTodos(supabaseClient, 'flashcards', userId);
    } catch (e) {
      return { ok: false, erro: e };
    }

    // Avança os cursores de push para não reenviar tudo no próximo sync normal.
    if (maiorFlash) salvarPushCursor('flashcards', userId, maiorFlash);
    if (maiorDeck) salvarPushCursor('decks', userId, maiorDeck);

    // (d) Marca a flag somente se tudo foi aceito sem erro.
    marcarReenvioFeito(userId);
    return { ok: true };
  } catch (e: any) {
    return { ok: false, erro: e };
  }
}

// ============================================================
// Orquestração: fila → reenvio → PUSH → PULL
// ============================================================

/**
 * Sincroniza flashcards e decks de um usuário.
 * Deve ser chamado por syncWithSupabase APÓS processPendingOperations() e ANTES
 * de escrever lastSyncTimestamp. Se falhar, lastSync NÃO avança.
 */
export async function sincronizarFlashcardsDecks(
  userId: string
): Promise<{ ok: boolean; erro?: any }> {
  const supabaseClient = await getSupabaseWithToken();

  // Reenvio completo, uma vez por aparelho e conta. Se já foi feito neste
  // aparelho/conta, pula direto para PUSH → PULL.
  if (!reenvioFeito(userId)) {
    const reenvio = await reenvioCompleto(supabaseClient, userId);
    if (!reenvio.ok) return reenvio;
  }

  // PUSH primeiro (servidor guarda a versão recusada antes do pull).
  // Baralhos antes de cartões: um cartão referencia deck_id, então o baralho
  // deve existir no servidor primeiro.
  const pushCursorF = lerPushCursor('flashcards', userId);
  const pushCursorD = lerPushCursor('decks', userId);
  try {
    const novoPushCursorD = await pushTabela(supabaseClient, 'decks', userId, pushCursorD);
    const novoPushCursorF = await pushTabela(supabaseClient, 'flashcards', userId, pushCursorF);
    if (novoPushCursorD) salvarPushCursor('decks', userId, novoPushCursorD);
    if (novoPushCursorF) salvarPushCursor('flashcards', userId, novoPushCursorF);
  } catch (e: any) {
    return { ok: false, erro: e };
  }

  // PULL com cursor de server_updated_at (janelas de 5 min).
  const cursorF = lerCursor('flashcards', userId);
  const cursorD = lerCursor('decks', userId);
  try {
    await pullTabela(supabaseClient, 'flashcards', userId, cursorF);
    await pullTabela(supabaseClient, 'decks', userId, cursorD);

    // Histórico por último: se falhar, cartões e baralhos já chegaram.
    const pushR = await pushTabela(
      supabaseClient, 'flashcard_reviews', userId, lerPushCursor('flashcard_reviews', userId));
    if (pushR) salvarPushCursor('flashcard_reviews', userId, pushR);
    await pullTabela(supabaseClient, 'flashcard_reviews', userId, lerCursor('flashcard_reviews', userId));
  } catch (e: any) {
    return { ok: false, erro: e };
  }

  return { ok: true };
}
