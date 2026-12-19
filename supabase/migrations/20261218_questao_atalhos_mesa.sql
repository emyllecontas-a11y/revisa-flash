-- ============================================================
-- Migração: questao_atalhos_mesa
-- Data: 2026-12-18
-- Problema: as teclas que a pessoa gravou para os botões da mesa digitalizadora (lápis,
--           marca-texto e borracha) ficavam SÓ no navegador do aparelho.
-- O que faz: cria uma tabela NOVA (não altera nem apaga nada que já existe):
--   * questao_atalhos_mesa -> 1 linha por usuário (tecla do botão 1, do botão 2 e o
--                             tempo do duplo toque), para valer em todos os aparelhos.
-- Segurança (RLS): cada pessoa só enxerga e altera a sua própria linha, no mesmo padrão
--            das outras tabelas do app: (auth.jwt() ->> 'sub') = user_id (id do Clerk).
-- Rodar no SQL Editor do Supabase (cole o arquivo inteiro e clique em Run). Seguro repetir.
--
-- COMO DESFAZER (apaga o que foi salvo nessa tabela; o app volta a usar só o aparelho):
--   DROP TABLE IF EXISTS public.questao_atalhos_mesa;
-- ============================================================

CREATE TABLE IF NOT EXISTS public.questao_atalhos_mesa (
  user_id     text         NOT NULL PRIMARY KEY,          -- id do Clerk (texto)
  botao1      text         NOT NULL DEFAULT 'c'           -- ex.: c, ctrl+shift+p, f13
              CHECK (char_length(botao1) BETWEEN 1 AND 60),
  botao2      text         NOT NULL DEFAULT 'e'
              CHECK (char_length(botao2) BETWEEN 1 AND 60),
  janela_ms   integer      NOT NULL DEFAULT 400           -- tempo máximo do duplo toque
              CHECK (janela_ms BETWEEN 250 AND 800),
  updated_at  timestamptz  NOT NULL DEFAULT now()         -- última alteração (decide quem vence)
);

COMMENT ON TABLE public.questao_atalhos_mesa IS
  'Teclas dos botões da mesa digitalizadora de cada usuário. user_id = Clerk ID (text). botao1: 1 toque = lápis, 2 toques = marca-texto; botao2 = borracha.';

ALTER TABLE public.questao_atalhos_mesa ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "questao_atalhos_mesa_select_own" ON public.questao_atalhos_mesa;
CREATE POLICY "questao_atalhos_mesa_select_own"
  ON public.questao_atalhos_mesa FOR SELECT
  USING ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "questao_atalhos_mesa_insert_own" ON public.questao_atalhos_mesa;
CREATE POLICY "questao_atalhos_mesa_insert_own"
  ON public.questao_atalhos_mesa FOR INSERT
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "questao_atalhos_mesa_update_own" ON public.questao_atalhos_mesa;
CREATE POLICY "questao_atalhos_mesa_update_own"
  ON public.questao_atalhos_mesa FOR UPDATE
  USING ((auth.jwt() ->> 'sub') = user_id)
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

DROP POLICY IF EXISTS "questao_atalhos_mesa_delete_own" ON public.questao_atalhos_mesa;
CREATE POLICY "questao_atalhos_mesa_delete_own"
  ON public.questao_atalhos_mesa FOR DELETE
  USING ((auth.jwt() ->> 'sub') = user_id);

NOTIFY pgrst, 'reload schema';
