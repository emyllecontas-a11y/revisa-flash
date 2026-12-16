-- ============================================================
-- Migração: study_occurrences.topic_id
-- Data: 2026-12-16
-- Problema: o app grava topic_id nas atividades do plano (desde 13/12), mas a tabela
--           no Supabase não tinha essa coluna. Resultado: "Could not find the 'topic_id'
--           column of 'study_occurrences'" e NENHUMA atividade do plano subia para o servidor.
-- O que faz: só ACRESCENTA a coluna (nullable). Não apaga nem altera dados.
-- Conferido antes: a tabela já tem "isDeleted" e is_deleted (nada a fazer quanto a isso).
-- Rodar no SQL Editor do Supabase (cole o arquivo inteiro e clique em Run).
--
-- COMO DESFAZER (só se precisar; apaga o vínculo com o tópico já salvo):
--   ALTER TABLE public.study_occurrences DROP COLUMN IF EXISTS topic_id;
-- ============================================================

ALTER TABLE public.study_occurrences
  ADD COLUMN IF NOT EXISTS topic_id uuid;

COMMENT ON COLUMN public.study_occurrences.topic_id IS
  'Tópico (aba Conteúdos) ligado à atividade do plano. NULL quando não há.';

-- Pede ao Supabase para atualizar o "schema cache" (senão o erro pode durar alguns minutos).
NOTIFY pgrst, 'reload schema';
