-- Conferência da etapa C (P3) — somente SELECT.
-- Executa no SQL Editor do Supabase após aplicar a migração de regras de sync.

SELECT jsonb_pretty(jsonb_build_object(
  'colunas_flashcards', (SELECT jsonb_agg(to_jsonb(c)) FROM (
    SELECT column_name, data_type, udt_name, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'flashcards'
    ORDER BY ordinal_position
  ) c),
  'colunas_decks', (SELECT jsonb_agg(to_jsonb(c)) FROM (
    SELECT column_name, data_type, udt_name, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'decks'
    ORDER BY ordinal_position
  ) c),
  'colunas_flashcard_revisions', (SELECT jsonb_agg(to_jsonb(c)) FROM (
    SELECT column_name, data_type, udt_name, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'flashcard_revisions'
    ORDER BY ordinal_position
  ) c),
  'rls', (SELECT jsonb_object_agg(relname, relrowsecurity) FROM pg_class
    WHERE relnamespace = 'public'::regnamespace
      AND relname IN ('flashcards','decks','flashcard_revisions')),
  'policies', (SELECT jsonb_agg(to_jsonb(p)) FROM pg_policies p
    WHERE schemaname = 'public' AND tablename IN ('flashcards','decks','flashcard_revisions')),
  'triggers', (SELECT jsonb_agg(pg_get_triggerdef(oid)) FROM pg_trigger
    WHERE NOT tgisinternal
      AND tgrelid IN (to_regclass('public.flashcards'), to_regclass('public.decks'), to_regclass('public.flashcard_revisions'))),
  'funcoes', (SELECT jsonb_agg(pg_get_functiondef(p.oid)) FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.prokind = 'f'
      AND p.proname IN ('marcar_server_updated_at','sync_flashcard_conflicto','sync_deck_conflicto')),
  'contagens', jsonb_build_object(
    'flashcards', (SELECT count(*) FROM public.flashcards),
    'decks', (SELECT count(*) FROM public.decks),
    'flashcard_revisions', (SELECT count(*) FROM public.flashcard_revisions)
  ),
  'indices_server_updated_at', (SELECT jsonb_agg(to_jsonb(i)) FROM (
    SELECT indexname, indexdef FROM pg_indexes
    WHERE schemaname = 'public' AND tablename IN ('flashcards','decks')
      AND indexdef ILIKE '%server_updated_at%'
    ORDER BY indexname
  ) i)
)) AS conferencia_etapa_c;
