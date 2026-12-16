-- ============================================================
-- Migração: ranking_conquistas / ranking_snapshots com user_id em TEXTO
-- Data: 2026-12-16 (v2: apaga as políticas antigas QUALQUER que seja o nome)
-- Problema: user_id estava como uuid (ligado a auth.users), mas o app usa o id do Clerk
--           ("user_3G5P..."), que é texto. Todo salvamento dava
--           'invalid input syntax for type uuid' (HTTP 400).
-- Conferido antes: as duas tabelas estão VAZIAS (0 linhas), então nada é perdido.
-- Por que a v1 falhou: no seu Supabase as políticas têm nomes em português
--   ("Usuários podem ver suas próprias conquistas"), diferentes dos do arquivo antigo,
--   e o banco não deixa trocar o tipo de uma coluna usada por uma política.
-- O que faz: apaga as políticas existentes dessas 2 tabelas (qualquer nome), tira a
--            ligação com auth.users, troca user_id para texto e cria as políticas novas
--            no mesmo padrão do plano de estudos: (auth.jwt() ->> 'sub') = user_id.
-- Tudo roda em uma transação: se algo der erro, NADA é alterado.
-- Rodar no SQL Editor do Supabase (cole o arquivo inteiro e clique em Run).
--
-- COMO DESFAZER (só funciona se as tabelas continuarem vazias):
--   1) apague as políticas novas (nomes ranking_*_select_own / ranking_*_insert_own);
--   2) ALTER TABLE public.ranking_conquistas ALTER COLUMN user_id TYPE uuid USING user_id::uuid;
--      (idem para ranking_snapshots);
--   3) recrie as políticas antigas com auth.uid() = user_id.
-- ============================================================

BEGIN;

-- 0) Segurança extra: só continua se as tabelas estiverem vazias.
DO $$
DECLARE n_conq bigint; n_snap bigint;
BEGIN
  SELECT count(*) INTO n_conq FROM public.ranking_conquistas;
  SELECT count(*) INTO n_snap FROM public.ranking_snapshots;
  IF n_conq > 0 OR n_snap > 0 THEN
    RAISE EXCEPTION 'As tabelas de ranking já têm dados (conquistas=%, snapshots=%). Abortado sem alterar nada.', n_conq, n_snap;
  END IF;
END $$;

-- 1) Apaga TODAS as políticas dessas duas tabelas (qualquer nome)
DO $$
DECLARE pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('ranking_conquistas', 'ranking_snapshots')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

-- 2) Remove qualquer ligação (chave estrangeira) que use a coluna user_id (ex.: com auth.users)
DO $$
DECLARE fk record;
BEGIN
  FOR fk IN
    SELECT c.conname, c.conrelid::regclass AS tabela
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f'
      AND c.conrelid IN ('public.ranking_conquistas'::regclass, 'public.ranking_snapshots'::regclass)
      AND a.attname = 'user_id'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', fk.tabela, fk.conname);
  END LOOP;
END $$;

-- 3) user_id vira texto
ALTER TABLE public.ranking_conquistas ALTER COLUMN user_id TYPE text USING user_id::text;
ALTER TABLE public.ranking_snapshots  ALTER COLUMN user_id TYPE text USING user_id::text;

-- 4) Políticas novas (mesmo padrão do plano de estudos)
ALTER TABLE public.ranking_conquistas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ranking_snapshots  ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ranking_conquistas_select_own"
  ON public.ranking_conquistas FOR SELECT
  USING ((auth.jwt() ->> 'sub') = user_id);
CREATE POLICY "ranking_conquistas_insert_own"
  ON public.ranking_conquistas FOR INSERT
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

CREATE POLICY "ranking_snapshots_select_own"
  ON public.ranking_snapshots FOR SELECT
  USING ((auth.jwt() ->> 'sub') = user_id);
CREATE POLICY "ranking_snapshots_insert_own"
  ON public.ranking_snapshots FOR INSERT
  WITH CHECK ((auth.jwt() ->> 'sub') = user_id);

COMMIT;

NOTIFY pgrst, 'reload schema';
