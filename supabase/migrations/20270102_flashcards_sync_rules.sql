-- Migração: regras de sincronização de flashcards e decks (etapa C / P3)
-- Revisa Flash — idempotente, sem DROP COLUMN / DROP TABLE, sem alterar policies existentes.
-- Ordem de aplicação: 1) backup do banco; 2) este SQL no Supabase; 3) conferência; 4) publicar o app.

-- ============================================================
-- 1. Coluna server_updated_at em flashcards e decks (+ índice)
-- ============================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'flashcards' AND column_name = 'server_updated_at'
    ) THEN
        ALTER TABLE public.flashcards
            ADD COLUMN server_updated_at timestamptz NOT NULL DEFAULT now();
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'decks' AND column_name = 'server_updated_at'
    ) THEN
        ALTER TABLE public.decks
            ADD COLUMN server_updated_at timestamptz NOT NULL DEFAULT now();
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_flashcards_user_server_updated_at
    ON public.flashcards (user_id, server_updated_at);

CREATE INDEX IF NOT EXISTS idx_decks_user_server_updated_at
    ON public.decks (user_id, server_updated_at);

-- ============================================================
-- 2. Tabela flashcard_revisions (cópia das versões substituídas/recusadas)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.flashcard_revisions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    card_id text NOT NULL,
    user_id text NOT NULL,
    snapshot jsonb NOT NULL,
    motivo text NOT NULL CHECK (motivo in ('substituida','recusada')),
    source_updated_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.flashcard_revisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS flashcard_revisions_select_own ON public.flashcard_revisions;
CREATE POLICY flashcard_revisions_select_own ON public.flashcard_revisions
    FOR SELECT
    USING (user_id = auth.jwt() ->> 'sub');

-- Nenhum INSERT/UPDATE/DELETE para o cliente: gravada só pela função do gatilho (security definer).

-- ============================================================
-- 3. (servidor) server_updated_at é mantido pelos gatilhos de conflito abaixo.
--    A função compartilhada marcar_server_updated_at() já existe na migração
--    20261227_study_notes.sql e não é recriada aqui (decisao-versao-banco).
-- ============================================================
-- 4. Backfill: updated_at = maior valor entre updated_at, updatedAt,
--    lastReview e createdAt (flashcards). Decks: greatest(updated_at, createdAt).
--    Nada é apagado; só preenche/avança datas existentes.
-- ============================================================

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'flashcards' AND column_name = 'updated_at'
    ) AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'flashcards' AND column_name = 'createdAt'
    ) THEN
        EXECUTE '
            UPDATE public.flashcards
            SET "updated_at" = GREATEST(
                COALESCE("updated_at", ''1970-01-01T00:00:00Z''::timestamptz),
                COALESCE("updatedAt", ''1970-01-01T00:00:00Z''::timestamptz),
                COALESCE("lastReview", ''1970-01-01T00:00:00Z''::timestamptz),
                COALESCE("createdAt", ''1970-01-01T00:00:00Z''::timestamptz)
            )
            WHERE "updated_at" IS DISTINCT FROM GREATEST(
                COALESCE("updated_at", ''1970-01-01T00:00:00Z''::timestamptz),
                COALESCE("updatedAt", ''1970-01-01T00:00:00Z''::timestamptz),
                COALESCE("lastReview", ''1970-01-01T00:00:00Z''::timestamptz),
                COALESCE("createdAt", ''1970-01-01T00:00:00Z''::timestamptz)
            )';
    END IF;
END $$;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'decks' AND column_name = 'updated_at'
    ) AND EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'decks' AND column_name = 'createdAt'
    ) THEN
        EXECUTE '
            UPDATE public.decks
            SET "updated_at" = GREATEST(
                COALESCE("updated_at", ''1970-01-01T00:00:00Z''::timestamptz),
                COALESCE("createdAt", ''1970-01-01T00:00:00Z''::timestamptz)
            )
            WHERE "updated_at" IS DISTINCT FROM GREATEST(
                COALESCE("updated_at", ''1970-01-01T00:00:00Z''::timestamptz),
                COALESCE("createdAt", ''1970-01-01T00:00:00Z''::timestamptz)
            )';
    END IF;
END $$;

-- ============================================================
-- 5. Função do gatilho de conflito em flashcards
-- ============================================================

CREATE OR REPLACE FUNCTION public.sync_flashcard_conflicto()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    eh_exclusao boolean := NEW."isDeleted" AND NOT OLD."isDeleted";
    conteudo_mudou boolean :=
        (OLD.front IS DISTINCT FROM NEW.front) OR
        (OLD.back IS DISTINCT FROM NEW.back) OR
        (OLD.topico IS DISTINCT FROM NEW.topico) OR
        (OLD.front_image_url IS DISTINCT FROM NEW.front_image_url) OR
        (OLD.back_image_url IS DISTINCT FROM NEW.back_image_url) OR
        (OLD."isDeleted" IS DISTINCT FROM NEW."isDeleted");
BEGIN
    NEW.server_updated_at := now();

    IF TG_OP = 'INSERT' THEN
        RETURN NEW;
    END IF;

    -- TG_OP = 'UPDATE'

    -- 1) Versão mais antiga que a do servidor, sem ser exclusão: recusa e guarda.
    IF NEW.updated_at < OLD.updated_at AND NOT eh_exclusao THEN
        INSERT INTO public.flashcard_revisions (card_id, user_id, snapshot, motivo, source_updated_at)
        VALUES (NEW.id, NEW.user_id, to_jsonb(NEW), 'recusada', NEW.updated_at);
        RETURN NULL;
    END IF;

    -- 2) Tenta reativar um excluído: recusa e guarda.
    IF OLD."isDeleted" AND NOT NEW."isDeleted" THEN
        INSERT INTO public.flashcard_revisions (card_id, user_id, snapshot, motivo, source_updated_at)
        VALUES (NEW.id, NEW.user_id, to_jsonb(NEW), 'recusada', NEW.updated_at);
        RETURN NULL;
    END IF;

    -- 3) Exclusão vence sempre, mesmo mais antiga.
    IF NEW."isDeleted" AND NOT OLD."isDeleted" THEN
        NEW.updated_at := GREATEST(NEW.updated_at, OLD.updated_at);
        RETURN NEW;
    END IF;

    -- 4) Conteúdo alterado (ou isDeleted): guarda a versão antiga como 'substituida'.
    IF conteudo_mudou THEN
        INSERT INTO public.flashcard_revisions (card_id, user_id, snapshot, motivo, source_updated_at)
        VALUES (OLD.id, OLD.user_id, to_jsonb(OLD), 'substituida', OLD.updated_at);
    END IF;

    RETURN NEW;
END;
$$;

-- ============================================================
-- 6. Gatilho BEFORE INSERT OR UPDATE em flashcards
-- ============================================================

DROP TRIGGER IF EXISTS trg_sync_flashcard_conflicto ON public.flashcards;
CREATE TRIGGER trg_sync_flashcard_conflicto
    BEFORE INSERT OR UPDATE ON public.flashcards
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_flashcard_conflicto();

-- ============================================================
-- 7. Gatilho BEFORE INSERT OR UPDATE em decks
--    Mesmas regras de data e exclusão, SEM tabela de revisões.
-- ============================================================

CREATE OR REPLACE FUNCTION public.sync_deck_conflicto()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    eh_exclusao boolean := NEW."isDeleted" AND NOT OLD."isDeleted";
BEGIN
    NEW.server_updated_at := now();

    IF TG_OP = 'INSERT' THEN
        RETURN NEW;
    END IF;

    -- TG_OP = 'UPDATE'

    -- 1) Versão mais antiga que a do servidor, sem ser exclusão: recusa.
    IF NEW.updated_at < OLD.updated_at AND NOT eh_exclusao THEN
        RETURN NULL;
    END IF;

    -- 2) Tenta reativar um excluído: recusa.
    IF OLD."isDeleted" AND NOT NEW."isDeleted" THEN
        RETURN NULL;
    END IF;

    -- 3) Exclusão vence sempre, mesmo mais antiga.
    IF NEW."isDeleted" AND NOT OLD."isDeleted" THEN
        NEW.updated_at := GREATEST(NEW.updated_at, OLD.updated_at);
        RETURN NEW;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_deck_conflicto ON public.decks;
CREATE TRIGGER trg_sync_deck_conflicto
    BEFORE INSERT OR UPDATE ON public.decks
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_deck_conflicto();

-- ============================================================
-- Pendência (relatório, não corrigir aqui):
-- O diagnóstico mostra RLS DESLIGADO em flashcards e decks.
-- As políticas existentes usam get_user_id() = user_id e NÃO foram alteradas.
-- ============================================================
