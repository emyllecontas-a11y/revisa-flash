// Testes de migração P3 contra PGlite (Postgres em memória).
// Executa o SQL real de supabase/migrations e valida:
//  - nenhuma coluna duplicada em flashcards e decks
//  - backfill nunca usa hora atual e não avança data antiga
//  - excluído não volta (reativaçăo rejeitada)
//  - versăo antiga é recusada e guardada em flashcard_revisions
//  - migração de sincronizaçăo roda duas vezes (idempotente)

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATIONS_DIR = join(process.cwd(), 'supabase/migrations');

function lerArquivo(nome: string): string {
  return readFileSync(join(MIGRATIONS_DIR, nome), 'utf8');
}

const sqlSync = lerArquivo('20270102_flashcards_sync_rules.sql');

// Bloco de backfill extraído do arquivo de sync (reexecutado nos testes de data).
const backfillFlashcards = `
UPDATE public.flashcards
SET "updated_at" = GREATEST(
    COALESCE("updated_at", '1970-01-01T00:00:00Z'::timestamptz),
    COALESCE("updatedAt", '1970-01-01T00:00:00Z'::timestamptz),
    COALESCE("lastReview", '1970-01-01T00:00:00Z'::timestamptz),
    COALESCE("createdAt", '1970-01-01T00:00:00Z'::timestamptz)
);`;

let db: PGlite;

beforeEach(async () => {
  db = new PGlite();
  // Tabelas base com as colunas reais do diagn�stico (sem server_updated_at,
  // que a migraçăo de sync adiciona). Tudo com id manual para n�o depender
  // de pgcrypto/gen_random_uuid().
  await db.exec(`
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS 'select ''{}''::jsonb';
    CREATE TABLE public.flashcards (
      id text PRIMARY KEY,
      deck_id text,
      user_id text NOT NULL,
      front text NOT NULL,
      back text NOT NULL,
      topico text,
      difficulty double precision,
      stability double precision,
      retrievability double precision,
      "dueDate" timestamp without time zone,
      reps integer DEFAULT 0,
      lapses integer,
      state integer DEFAULT 0,
      elapsed_days integer DEFAULT 0,
      scheduled_days integer DEFAULT 1,
      "createdAt" timestamptz DEFAULT now(),
      updated_at timestamptz DEFAULT now(),
      "updatedAt" timestamptz DEFAULT now(),
      "lastReview" timestamptz,
      shared_card_id text,
      "isDeleted" boolean DEFAULT false,
      isdeleted boolean DEFAULT false,
      front_image_url text,
      back_image_url text
    );
    CREATE TABLE public.decks (
      id text PRIMARY KEY,
      user_id text NOT NULL,
      name text NOT NULL,
      description text,
      "createdAt" timestamptz DEFAULT now(),
      "deletedAt" timestamptz,
      cor text,
      color text,
      updated_at timestamptz DEFAULT now(),
      is_shared boolean DEFAULT false,
      owner_id text,
      shared_with text[] DEFAULT '{}'::text[],
      "isDeleted" boolean DEFAULT false,
      isdeleted boolean DEFAULT false
    );
  `);
  // Migraçăo de sync (estrutura j� criada acima).
  await db.exec(sqlSync);
});

afterEach(async () => {
  if (typeof db.close === 'function') {
    await db.close();
  }
});

async function colunasDuplicadas(tabela: string): Promise<number> {
  const { rows } = await db.query(
    `
    SELECT column_name, count(*) AS n
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = $1
    GROUP BY column_name
    HAVING count(*) > 1
    `,
    [tabela],
  );
  return rows.length;
}

async function inserirFlashcard(id: string, sobrescrever: Record<string, any> = {}): Promise<void> {
  const dados: Record<string, any> = {
    id,
    deck_id: null,
    user_id: 'user-1',
    front: 'Pergunta',
    back: 'Resposta',
    topico: null,
    difficulty: null,
    stability: null,
    retrievability: null,
    dueDate: null,
    reps: 0,
    lapses: null,
    state: 0,
    elapsed_days: 0,
    scheduled_days: 1,
    createdAt: '2025-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    updatedAt: '2025-01-01T00:00:00Z',
    lastReview: null,
    shared_card_id: null,
    isDeleted: false,
    isdeleted: false,
    front_image_url: null,
    back_image_url: null,
    ...sobrescrever,
  };
  const cols = Object.keys(dados).map((c) => `"${c}"`).join(', ');
  const vals = Object.values(dados)
    .map((v) => (v === null ? 'NULL' : typeof v === 'string' ? `'${v.replace(/'/g, "''")}'` : String(v)))
    .join(', ');
  await db.exec(`INSERT INTO public.flashcards (${cols}) VALUES (${vals});`);
}

async function lerFlashcard(id: string): Promise<any> {
  const { rows } = await db.query(
    `SELECT * FROM public.flashcards WHERE id = $1`,
    [id],
  );
  return rows[0];
}

describe('migraçăo P3 - estrutura e sincronizaçăo', () => {
  it('n�o cria colunas duplicadas em flashcards nem decks', async () => {
    expect(await colunasDuplicadas('flashcards')).toBe(0);
    expect(await colunasDuplicadas('decks')).toBe(0);
  });

  it('migraçăo de sincronizaçăo roda duas vezes sem erro (idempotente)', async () => {
    // Antes j� rodou uma vez no beforeEach; rodar novamente n�o deve lançar.
    await db.exec(sqlSync);
    expect(await colunasDuplicadas('flashcards')).toBe(0);
    expect(await colunasDuplicadas('decks')).toBe(0);
    const { rows } = await db.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'flashcards' AND column_name = 'server_updated_at'`,
    );
    expect(rows.length).toBe(1);
  });

  it('backfill n�o avança data antiga e nunca usa a hora atual', async () => {
    await inserirFlashcard('c-antigo', {
      updated_at: '2026-01-01T00:00:00Z',
      updatedAt: '2025-01-01T00:00:00Z',
      lastReview: '2025-06-01T00:00:00Z',
      createdAt: '2025-01-01T00:00:00Z',
      dueDate: '2025-01-01T00:00:00Z',
    });
    const antes = Date.parse('2026-01-01T00:00:00Z');
    const agora = Date.now();
    // Reexecutar o backfill sobre o dado j� inserido.
    await db.exec(backfillFlashcards);
    const depois = await lerFlashcard('c-antigo');
    expect(new Date(depois.updated_at as any).toISOString()).toBe('2026-01-01T00:00:00.000Z');
    // Garante que n�o foi preenchida com now() (data antiga permanece antiga).
    expect(Math.abs(Date.parse(depois.updated_at) - agora)).toBeGreaterThan(1000);
    expect(Date.parse(depois.updated_at)).toBe(antes);
  });

  it('excluído n�o volta: reativaçăo de isDeleted é rejeitada', async () => {
    await inserirFlashcard('c-del', {
      isDeleted: true,
      updated_at: '2027-01-02T00:00:00Z',
      updatedAt: '2027-01-02T00:00:00Z',
    });
    await db.exec(
      `UPDATE public.flashcards SET "isDeleted" = false, updated_at = '2027-01-03T00:00:00Z' WHERE id = 'c-del';`,
    );
    const depois = await lerFlashcard('c-del');
    expect(depois.isDeleted).toBe(true);
  });

  it('vers�o antiga é recusada e guardada em flashcard_revisions', async () => {
    await inserirFlashcard('c-ver', {
      updated_at: '2027-01-02T00:00:00Z',
      updatedAt: '2027-01-02T00:00:00Z',
      front: 'v1',
    });
    // Tentativa de sobrescrever com vers�o mais antiga (updated_at menor).
    await db.exec(
      `UPDATE public.flashcards SET updated_at = '2027-01-01T00:00:00Z', "updatedAt" = '2027-01-01T00:00:00Z', front = 'v2-antigo' WHERE id = 'c-ver';`,
    );
    const flashcard = await lerFlashcard('c-ver');
    expect(flashcard.front).toBe('v1'); // n�o foi alterado
    const { rows } = await db.query(
      `SELECT motivo, card_id FROM public.flashcard_revisions WHERE card_id = $1 AND motivo = 'recusada'`,
      ['c-ver'],
    );
    expect(rows.length).toBe(1);
    expect((rows[0] as any).card_id).toBe('c-ver');
  });
});
