-- Etapa D: histórico de respostas dos flashcards. Pode rodar mais de uma vez.
-- Não altera nem apaga nada que já existe.
BEGIN;

CREATE TABLE IF NOT EXISTS public.flashcard_reviews (
  id text PRIMARY KEY,
  user_id text NOT NULL,
  card_id text NOT NULL,
  deck_id text,
  rating integer NOT NULL CHECK (rating BETWEEN 0 AND 4),
  kind text NOT NULL DEFAULT 'review' CHECK (kind IN ('review','reschedule','reset')),
  reviewed_at timestamptz NOT NULL,
  study_day text,
  elapsed_days integer,
  last_scheduled_days integer,
  scheduled_days integer,
  state_before integer,
  state_after integer,
  stability double precision,
  difficulty double precision,
  retrievability double precision,
  duration_ms integer,
  session_id text,
  lapse_counted boolean NOT NULL DEFAULT false,
  undone boolean NOT NULL DEFAULT false,
  card_before jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  "isDeleted" boolean NOT NULL DEFAULT false,
  server_updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_user_server
  ON public.flashcard_reviews (user_id, server_updated_at);
CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_card
  ON public.flashcard_reviews (card_id, reviewed_at);

-- Histórico não muda: num UPDATE só valem undone (nunca volta para false) e as datas de envio.
CREATE OR REPLACE FUNCTION public.proteger_flashcard_review()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE
  r public.flashcard_reviews;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.server_updated_at := now();
    RETURN NEW;
  END IF;
  r := OLD;
  r.undone := OLD.undone OR COALESCE(NEW.undone, false);
  r.updated_at := GREATEST(OLD.updated_at, NEW.updated_at);
  r.server_updated_at := now();
  RETURN r;
END;
$$;

DROP TRIGGER IF EXISTS trg_proteger_flashcard_review ON public.flashcard_reviews;
CREATE TRIGGER trg_proteger_flashcard_review
  BEFORE INSERT OR UPDATE ON public.flashcard_reviews
  FOR EACH ROW EXECUTE FUNCTION public.proteger_flashcard_review();

ALTER TABLE public.flashcard_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS flashcard_reviews_select ON public.flashcard_reviews;
CREATE POLICY flashcard_reviews_select ON public.flashcard_reviews
  FOR SELECT USING (user_id = auth.jwt() ->> 'sub');
DROP POLICY IF EXISTS flashcard_reviews_insert ON public.flashcard_reviews;
CREATE POLICY flashcard_reviews_insert ON public.flashcard_reviews
  FOR INSERT WITH CHECK (user_id = auth.jwt() ->> 'sub');
DROP POLICY IF EXISTS flashcard_reviews_update ON public.flashcard_reviews;
CREATE POLICY flashcard_reviews_update ON public.flashcard_reviews
  FOR UPDATE USING (user_id = auth.jwt() ->> 'sub')
  WITH CHECK (user_id = auth.jwt() ->> 'sub');
-- Sem regra de DELETE: o app não apaga histórico.

COMMIT;
