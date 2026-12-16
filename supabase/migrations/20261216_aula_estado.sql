-- ============================================================
-- Migração: aula_estado — "Estudei", favorita e ponto do vídeo de cada aula
-- Data: 2026-12-16
-- Problema: na aba Aulas, o "Estudei" (concluída), as favoritas e o ponto onde você parou
--           no vídeo eram guardados SÓ no localStorage do navegador. Ao limpar o navegador
--           (ou abrir em outro aparelho) tudo sumia.
-- O que faz: cria a tabela aula_estado (1 linha por usuário + aula) para guardar isso no
--            Supabase. É uma tabela NOVA: não altera nem apaga nada que já existe.
-- Segurança (RLS): cada pessoa só enxerga e altera as suas próprias linhas, usando o mesmo
--            padrão das outras tabelas do app: (auth.jwt() ->> 'sub') = user_id (id do Clerk).
-- Rodar no SQL Editor do Supabase (cole o arquivo inteiro e clique em Run). Seguro repetir.
--
-- COMO DESFAZER (apaga o que foi salvo nessa tabela; o app volta a usar só o navegador):
--   DROP TABLE IF EXISTS public.aula_estado;
-- ============================================================

CREATE TABLE IF NOT EXISTS public.aula_estado (
  user_id      text             NOT NULL,                 -- id do Clerk (texto)
  aula_id      uuid             NOT NULL,                 -- id da aula (sem chave estrangeira)
  concluida    boolean          NOT NULL DEFAULT false,   -- botão "Estudei"
  favorita     boolean          NOT NULL DEFAULT false,
  tempo_atual  double precision NOT NULL DEFAULT 0,       -- segundos em que parou no vídeo
  tempo_total  double precision NOT NULL DEFAULT 0,       -- duração do vídeo em segundos
  created_at   timestamptz      NOT NULL DEFAULT now(),
  updated_at   timestamptz      NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, aula_id)
);

COMMENT ON TABLE public.aula_estado IS
  'Estado de cada aula para cada usuário: concluída ("Estudei"), favorita e progresso do vídeo. user_id = Clerk ID (text). aula_id = id da aula (sem FK).';

CREATE INDEX IF NOT EXISTS idx_aula_estado_user_updated
  ON public.aula_estado (user_id, updated_at);

ALTER TABLE public.aula_estado ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "aula_estado_select_own" ON public.aula_estado;
CREATE POLICY "aula_estado_select_own"
  ON public.aula_estado FOR SELECT
  USING ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "aula_estado_insert_own" ON public.aula_estado;
CREATE POLICY "aula_estado_insert_own"
  ON public.aula_estado FOR INSERT
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "aula_estado_update_own" ON public.aula_estado;
CREATE POLICY "aula_estado_update_own"
  ON public.aula_estado FOR UPDATE
  USING ((auth.jwt() ->> 'sub') = user_id)
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "aula_estado_delete_own" ON public.aula_estado;
CREATE POLICY "aula_estado_delete_own"
  ON public.aula_estado FOR DELETE
  USING ((auth.jwt() ->> 'sub') = user_id);

NOTIFY pgrst, 'reload schema';
