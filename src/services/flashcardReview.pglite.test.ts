// Migração do histórico no PGlite (Postgres em memória): RLS e gatilho.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20270106_flashcard_reviews.sql'), 'utf8');
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS
      'select jsonb_build_object(''sub'', current_setting(''teste.sub'', true))';
    CREATE ROLE app;
    GRANT USAGE ON SCHEMA public, auth TO app;
  `);
  await db.exec(sql);
  await db.exec(sql); // roda duas vezes sem erro
  await db.exec(`GRANT SELECT, INSERT, UPDATE, DELETE ON public.flashcard_reviews TO app; SET ROLE app;`);
});
afterAll(async () => { await db.close(); });

const como = (u: string) => db.exec(`SET teste.sub = '${u}'`);
const inserir = (id: string, u: string) =>
  db.query(
    `INSERT INTO flashcard_reviews (id, user_id, card_id, rating, reviewed_at)
     VALUES ($1, $2, 'c1', 3, now())`, [id, u]);
const linhas = async () => (await db.query<any>('SELECT * FROM flashcard_reviews')).rows;

describe('flashcard_reviews', () => {
  it('cada um só grava e vê o próprio histórico', async () => {
    await como('ana');
    await inserir('r1', 'ana');
    await expect(inserir('r2', 'bia')).rejects.toThrow();
    await como('bia');
    expect(await linhas()).toHaveLength(0);
  });

  it('UPDATE não muda a resposta, undone não volta e não há exclusão', async () => {
    await como('ana');
    await db.exec(`UPDATE flashcard_reviews SET rating = 1, undone = true WHERE id = 'r1'`);
    await db.exec(`UPDATE flashcard_reviews SET undone = false WHERE id = 'r1'`);
    await db.exec(`DELETE FROM flashcard_reviews`);
    const [l] = await linhas();
    expect(l.rating).toBe(3);
    expect(l.undone).toBe(true);
  });
});
