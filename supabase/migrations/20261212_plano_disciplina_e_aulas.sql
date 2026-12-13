-- Migração: tema por disciplina + aulas por dia (Plano de Estudos)
-- Data: 2026-12-12
-- Objetivo:
--   1. study_theme_timelines.entries  → temas separados por disciplina (antes só a lista misturada `themes`)
--   2. study_tasks.discipline         → disciplina de cada tarefa (para mostrar só o tema dela)
--   3. study_daily_lessons (NOVA)     → o que assistir/fazer em cada dia (aba "Aulas" do template)
-- Migração aditiva: não apaga nem altera dados existentes.
--
-- Rodar no SQL Editor do Supabase (um bloco por vez, na ordem).

-- ============================================================
-- 1. study_theme_timelines.entries
-- ============================================================
ALTER TABLE public.study_theme_timelines
  ADD COLUMN IF NOT EXISTS entries jsonb DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.study_theme_timelines.entries IS
  'Temas por disciplina: [{"discipline":"Português","topic":"Verbos","topic_id":"uuid|null"}]. themes/topic_ids continuam existindo por compatibilidade.';

-- ============================================================
-- 2. study_tasks.discipline
-- ============================================================
ALTER TABLE public.study_tasks
  ADD COLUMN IF NOT EXISTS discipline text;

COMMENT ON COLUMN public.study_tasks.discipline IS
  'Disciplina da tarefa (ex.: Português, Odontologia). NULL em tarefas antigas.';

-- ============================================================
-- 3. study_daily_lessons — Aulas/conteúdo de cada dia
-- ============================================================
-- ATENÇÃO: o app envia o JSON do RxDB direto para esta tabela (mesmo caminho do sync
-- das demais coleções), por isso a coluna de exclusão lógica se chama "isDeleted"
-- (igual ao campo do RxDB). Se as suas tabelas study_* usam is_deleted, não mexa nelas:
-- esta tabela segue o JSON do app.
CREATE TABLE IF NOT EXISTS public.study_daily_lessons (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       text        NOT NULL,
  date          date        NOT NULL,
  discipline    text        NOT NULL,
  topic         text        NOT NULL DEFAULT '',
  description   text        NOT NULL DEFAULT '',
  topic_id      uuid,
  created_at    timestamptz DEFAULT now(),
  updated_at    timestamptz DEFAULT now(),
  "isDeleted"   boolean     DEFAULT false
);

COMMENT ON TABLE public.study_daily_lessons IS
  'O que assistir/fazer em cada dia por disciplina (aba Aulas do template). user_id = Supabase user_id (auth.jwt() ->> ''sub'').';

CREATE INDEX IF NOT EXISTS idx_study_daily_lessons_user_date
  ON public.study_daily_lessons (user_id, date);
CREATE INDEX IF NOT EXISTS idx_study_daily_lessons_user_updated
  ON public.study_daily_lessons (user_id, updated_at);

ALTER TABLE public.study_daily_lessons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_daily_lessons_select_own" ON public.study_daily_lessons;
CREATE POLICY "study_daily_lessons_select_own"
  ON public.study_daily_lessons FOR SELECT
  USING ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "study_daily_lessons_insert_own" ON public.study_daily_lessons;
CREATE POLICY "study_daily_lessons_insert_own"
  ON public.study_daily_lessons FOR INSERT
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "study_daily_lessons_update_own" ON public.study_daily_lessons;
CREATE POLICY "study_daily_lessons_update_own"
  ON public.study_daily_lessons FOR UPDATE
  USING ((auth.jwt() ->> 'sub') = user_id)
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "study_daily_lessons_delete_own" ON public.study_daily_lessons;
CREATE POLICY "study_daily_lessons_delete_own"
  ON public.study_daily_lessons FOR DELETE
  USING ((auth.jwt() ->> 'sub') = user_id);

-- ============================================================
-- 4. RPC de batch da linha do tempo — passa a gravar também `entries`
--    (mesma assinatura e mesmas permissões da versão de 20261124)
-- ============================================================
CREATE OR REPLACE FUNCTION public.salvar_study_theme_timelines_batch(p_records jsonb)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
AS $$
  INSERT INTO public.study_theme_timelines (id, user_id, period_type, period_start, themes, topic_ids, entries, created_at, updated_at, is_deleted)
  SELECT
    r->>'id',
    r->>'user_id',
    r->>'period_type',
    (r->>'period_start')::date,
    (r->>'themes')::text[],
    COALESCE(ARRAY(SELECT jsonb_array_elements_text(COALESCE(r->'topic_ids','[]'::jsonb)))::uuid[], '{}'),
    COALESCE(r->'entries', '[]'::jsonb),
    r->>'created_at',
    r->>'updated_at',
    COALESCE((r->>'is_deleted')::bool, false)
  FROM jsonb_array_elements(p_records) r
  ON CONFLICT (id) DO UPDATE SET
    period_type = EXCLUDED.period_type,
    period_start = EXCLUDED.period_start,
    themes = EXCLUDED.themes,
    topic_ids = EXCLUDED.topic_ids,
    entries = EXCLUDED.entries,
    updated_at = EXCLUDED.updated_at,
    is_deleted = EXCLUDED.is_deleted;
$$;

REVOKE EXECUTE ON FUNCTION public.salvar_study_theme_timelines_batch(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.salvar_study_theme_timelines_batch(jsonb) TO authenticated;
