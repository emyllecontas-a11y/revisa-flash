-- Regras para os baralhos compartilhados. Só ACRESCENTA regras novas:
-- não altera as atuais nem mexe em dados. Pode rodar mais de uma vez.
BEGIN;

-- 1. Membro vê o baralho em que está incluído.
DROP POLICY IF EXISTS decks_select_membro ON public.decks;
CREATE POLICY decks_select_membro ON public.decks
  FOR SELECT USING (public.get_user_id() = ANY (shared_with));

-- 2. Dona vê, cria e edita os cartões dos baralhos dela (inclusive cópias dos membros).
DROP POLICY IF EXISTS flashcards_select_dona ON public.flashcards;
CREATE POLICY flashcards_select_dona ON public.flashcards
  FOR SELECT USING (EXISTS (
    SELECT 1 FROM public.decks d
    WHERE d.id = flashcards.deck_id AND d.user_id = public.get_user_id()));

DROP POLICY IF EXISTS flashcards_insert_dona ON public.flashcards;
CREATE POLICY flashcards_insert_dona ON public.flashcards
  FOR INSERT WITH CHECK (EXISTS (
    SELECT 1 FROM public.decks d
    WHERE d.id = flashcards.deck_id AND d.user_id = public.get_user_id()));

DROP POLICY IF EXISTS flashcards_update_dona ON public.flashcards;
CREATE POLICY flashcards_update_dona ON public.flashcards
  FOR UPDATE USING (EXISTS (
    SELECT 1 FROM public.decks d
    WHERE d.id = flashcards.deck_id AND d.user_id = public.get_user_id()))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.decks d
    WHERE d.id = flashcards.deck_id AND d.user_id = public.get_user_id()));

-- 3. Membro cria cartão para o grupo (só para quem faz parte do baralho).
--    Ele não ganha permissão para ver nem editar as cópias dos outros.
DROP POLICY IF EXISTS flashcards_insert_membro ON public.flashcards;
CREATE POLICY flashcards_insert_membro ON public.flashcards
  FOR INSERT WITH CHECK (EXISTS (
    SELECT 1 FROM public.decks d
    WHERE d.id = flashcards.deck_id
      AND d.is_shared
      AND public.get_user_id() = ANY (d.shared_with)
      AND (flashcards.user_id = d.user_id OR flashcards.user_id = ANY (d.shared_with))));

COMMIT;
