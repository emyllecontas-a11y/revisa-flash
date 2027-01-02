-- SÓ LEITURA. Rode depois da migração 20270106 (e de novo depois de responder 3 cartões).
SELECT 'protecao (RLS) ligada' AS item, relrowsecurity::text AS resultado
FROM pg_class WHERE oid = 'public.flashcard_reviews'::regclass
UNION ALL
SELECT 'regras', string_agg(cmd, ', ' ORDER BY cmd)
FROM pg_policies WHERE schemaname = 'public' AND tablename = 'flashcard_reviews'
UNION ALL
SELECT 'gatilhos', count(*)::text
FROM pg_trigger WHERE tgrelid = 'public.flashcard_reviews'::regclass AND NOT tgisinternal
UNION ALL
SELECT 'respostas guardadas', count(*)::text FROM public.flashcard_reviews;
