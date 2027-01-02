-- Base das tabelas flashcards e decks (registro da estrutura do banco em 02/01/2027).
-- Só cria o que NÃO existir: em um banco que já tem tudo, não muda nada.
-- A data no nome é anterior para rodar antes das migrações que alteram essas tabelas.
-- Gatilhos e regras de compartilhado: 20270102 e 20270105.
-- Requer public.profiles(id text), que ainda não está registrada nas migrações.

CREATE TABLE IF NOT EXISTS public.decks (
  id text NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id text NOT NULL REFERENCES public.profiles(id),
  name text NOT NULL,
  "createdAt" timestamptz DEFAULT now(),
  description text,
  "deletedAt" timestamptz,
  cor text,
  color text,
  updated_at timestamptz DEFAULT now(),
  is_shared boolean DEFAULT false,
  owner_id text,
  shared_with text[] DEFAULT '{}'::text[],
  "isDeleted" boolean DEFAULT false,
  isdeleted boolean DEFAULT false,
  server_updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.flashcards (
  id text NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  deck_id text REFERENCES public.decks(id),
  user_id text NOT NULL REFERENCES public.profiles(id),
  front text NOT NULL,
  back text NOT NULL,
  reps integer DEFAULT 0,
  "lastReview" timestamptz,
  "createdAt" timestamptz DEFAULT now(),
  "updatedAt" timestamptz DEFAULT now(),
  difficulty double precision,
  stability double precision,
  retrievability double precision,
  "dueDate" timestamp,
  lapses integer,
  state integer DEFAULT 0,
  elapsed_days integer DEFAULT 0,
  scheduled_days integer DEFAULT 1,
  updated_at timestamptz DEFAULT now(),
  shared_card_id text,
  "isDeleted" boolean DEFAULT false,
  isdeleted boolean DEFAULT false,
  topico text,
  front_image_url text,
  back_image_url text,
  server_updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_decks_user_id ON public.decks (user_id);
CREATE INDEX IF NOT EXISTS idx_flashcards_user_id ON public.flashcards (user_id);

DO $base$
BEGIN
  IF to_regprocedure('public.get_user_id()') IS NULL THEN
    CREATE FUNCTION public.get_user_id() RETURNS text LANGUAGE plpgsql STABLE AS $function$
    DECLARE
      jwt_payload JSON;
      user_id TEXT;
    BEGIN
      BEGIN
        jwt_payload := current_setting('request.jwt.claims', true)::JSON;
      EXCEPTION WHEN OTHERS THEN
        RETURN NULL;
      END;
      user_id := jwt_payload->>'sub';
      IF user_id IS NULL THEN
        user_id := jwt_payload->>'user_id';
      END IF;
      RETURN user_id;
    END;
    $function$;
  END IF;
END
$base$;

ALTER TABLE public.decks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcards ENABLE ROW LEVEL SECURITY;

-- Cada um vê e altera o que é seu.
DO $base$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['decks','flashcards'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = t || '_select') THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT USING (public.get_user_id() = user_id)', t || '_select', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = t || '_insert') THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (public.get_user_id() = user_id)', t || '_insert', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = t || '_update') THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE USING (public.get_user_id() = user_id)', t || '_update', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = t || '_delete') THEN
      EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE USING (public.get_user_id() = user_id)', t || '_delete', t);
    END IF;
  END LOOP;
END
$base$;
