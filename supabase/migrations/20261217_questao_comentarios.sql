-- ============================================================
-- Comentários das questões, compartilhados entre TODAS as usuárias
-- Data: 2026-12-17
--
-- O que faz: cria a tabela public.questao_comentarios. Qualquer usuária logada
--            lê os comentários de qualquer questão e pode publicar, editar e apagar
--            os SEUS próprios comentários.
--
-- Como a questão é identificada (coluna questao_chave):
--   "banco:<id da questão>"  → questões do Banco, de cadernos e da prática livre
--   "txt:<carimbo do texto>" → questões de listas e simulados (o carimbo é calculado
--                              pelo app a partir do enunciado e das alternativas, então
--                              quem importou a mesma questão vê os mesmos comentários)
--
-- Segurança (RLS), no mesmo padrão do resto do app: (auth.jwt() ->> 'sub') = user_id
--   - ler: só quem está logada (token válido) e só comentários não apagados;
--   - publicar: só em nome de si mesma;
--   - editar / apagar (apagar = isdeleted = true): só os próprios comentários.
--   Não existe política de DELETE de propósito: nada é apagado de verdade.
--
-- É idempotente (pode rodar mais de uma vez) e NÃO mexe em nenhuma tabela existente.
-- Rodar no SQL Editor do Supabase: cole o arquivo inteiro e clique em Run.
--
-- COMO DESFAZER: DROP TABLE public.questao_comentarios;
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.questao_comentarios (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  questao_chave text        NOT NULL,
  user_id       text        NOT NULL,
  autor_nome    text,
  texto         text        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  isdeleted     boolean     NOT NULL DEFAULT false,
  CONSTRAINT questao_comentarios_texto_tamanho
    CHECK (char_length(btrim(texto)) BETWEEN 1 AND 2000)
);

COMMENT ON TABLE public.questao_comentarios IS
  'Comentários das questões, visíveis para todas as usuárias. questao_chave = "banco:<id>" ou "txt:<carimbo do texto>". user_id = id do Clerk (auth.jwt() ->> ''sub'').';

CREATE INDEX IF NOT EXISTS idx_questao_comentarios_chave
  ON public.questao_comentarios (questao_chave, created_at)
  WHERE isdeleted = false;

CREATE INDEX IF NOT EXISTS idx_questao_comentarios_user
  ON public.questao_comentarios (user_id);

ALTER TABLE public.questao_comentarios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "questao_comentarios_select_todas" ON public.questao_comentarios;
CREATE POLICY "questao_comentarios_select_todas"
  ON public.questao_comentarios FOR SELECT
  USING (isdeleted = false AND (auth.jwt() ->> 'sub') IS NOT NULL);

DROP POLICY IF EXISTS "questao_comentarios_insert_own" ON public.questao_comentarios;
CREATE POLICY "questao_comentarios_insert_own"
  ON public.questao_comentarios FOR INSERT
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "questao_comentarios_update_own" ON public.questao_comentarios;
CREATE POLICY "questao_comentarios_update_own"
  ON public.questao_comentarios FOR UPDATE
  USING ((auth.jwt() ->> 'sub') = user_id)
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

-- Garante o acesso básico (no Supabase isso já costuma vir por padrão; é inofensivo repetir)
GRANT SELECT, INSERT, UPDATE ON public.questao_comentarios TO anon, authenticated;

COMMIT;

-- Avisa a API do Supabase que existe tabela nova (sem isso ela pode demorar a aparecer)
NOTIFY pgrst, 'reload schema';
