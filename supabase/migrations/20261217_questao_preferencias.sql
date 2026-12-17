-- ============================================================
-- Migração: questao_favorita e questao_preferencia
-- Data: 2026-12-17
-- Problema: na tela de questões, as questões favoritas e o tamanho da letra ficavam SÓ no
--           navegador do aparelho. Em outro aparelho (ou ao limpar o navegador) sumiam.
-- O que faz: cria duas tabelas NOVAS (não altera nem apaga nada que já existe):
--   * questao_favorita    -> 1 linha por usuário + questão favoritada
--                            (item_id é do tipo "banco:123", "lista:abc", "simulado:xyz", "caderno:xyz")
--   * questao_preferencia -> 1 linha por usuário (tamanho da letra das questões)
-- Segurança (RLS): cada pessoa só enxerga e altera as suas próprias linhas, no mesmo padrão
--            das outras tabelas do app: (auth.jwt() ->> 'sub') = user_id (id do Clerk).
-- Rodar no SQL Editor do Supabase (cole o arquivo inteiro e clique em Run). Seguro repetir.
--
-- COMO DESFAZER (apaga o que foi salvo nessas tabelas; o app volta a usar só o aparelho):
--   DROP TABLE IF EXISTS public.questao_favorita;
--   DROP TABLE IF EXISTS public.questao_preferencia;
-- ============================================================

-- ---------- Favoritas ----------
CREATE TABLE IF NOT EXISTS public.questao_favorita (
  user_id      text         NOT NULL,                 -- id do Clerk (texto)
  item_id      text         NOT NULL,                 -- ex.: banco:123, lista:abc (sem chave estrangeira)
  resumo       text         NOT NULL DEFAULT '',      -- começo do enunciado, para reconhecer na lista
  area         text,
  instituicao  text,
  ano          text,
  removida     boolean      NOT NULL DEFAULT false,   -- desfavoritada (fica guardada p/ sincronizar a remoção)
  created_at   timestamptz  NOT NULL DEFAULT now(),   -- quando foi favoritada
  updated_at   timestamptz  NOT NULL DEFAULT now(),   -- última alteração (decide quem vence)
  PRIMARY KEY (user_id, item_id)
);

COMMENT ON TABLE public.questao_favorita IS
  'Questões favoritas de cada usuário. user_id = Clerk ID (text). item_id = "origem:id" da questão (sem FK). removida=true é desfavoritada.';

CREATE INDEX IF NOT EXISTS idx_questao_favorita_user_updated
  ON public.questao_favorita (user_id, updated_at);

ALTER TABLE public.questao_favorita ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "questao_favorita_select_own" ON public.questao_favorita;
CREATE POLICY "questao_favorita_select_own"
  ON public.questao_favorita FOR SELECT
  USING ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "questao_favorita_insert_own" ON public.questao_favorita;
CREATE POLICY "questao_favorita_insert_own"
  ON public.questao_favorita FOR INSERT
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "questao_favorita_update_own" ON public.questao_favorita;
CREATE POLICY "questao_favorita_update_own"
  ON public.questao_favorita FOR UPDATE
  USING ((auth.jwt() ->> 'sub') = user_id)
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "questao_favorita_delete_own" ON public.questao_favorita;
CREATE POLICY "questao_favorita_delete_own"
  ON public.questao_favorita FOR DELETE
  USING ((auth.jwt() ->> 'sub') = user_id);

-- ---------- Preferências (tamanho da letra) ----------
CREATE TABLE IF NOT EXISTS public.questao_preferencia (
  user_id      text              NOT NULL PRIMARY KEY,   -- id do Clerk (texto)
  escala_fonte double precision  NOT NULL DEFAULT 1
               CHECK (escala_fonte >= 0.5 AND escala_fonte <= 3),  -- 1 = padrão (100%)
  updated_at   timestamptz       NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.questao_preferencia IS
  'Preferências da tela de questões de cada usuário. user_id = Clerk ID (text). escala_fonte: 1 = 100%.';

ALTER TABLE public.questao_preferencia ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "questao_preferencia_select_own" ON public.questao_preferencia;
CREATE POLICY "questao_preferencia_select_own"
  ON public.questao_preferencia FOR SELECT
  USING ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "questao_preferencia_insert_own" ON public.questao_preferencia;
CREATE POLICY "questao_preferencia_insert_own"
  ON public.questao_preferencia FOR INSERT
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "questao_preferencia_update_own" ON public.questao_preferencia;
CREATE POLICY "questao_preferencia_update_own"
  ON public.questao_preferencia FOR UPDATE
  USING ((auth.jwt() ->> 'sub') = user_id)
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "questao_preferencia_delete_own" ON public.questao_preferencia;
CREATE POLICY "questao_preferencia_delete_own"
  ON public.questao_preferencia FOR DELETE
  USING ((auth.jwt() ->> 'sub') = user_id);

NOTIFY pgrst, 'reload schema';
