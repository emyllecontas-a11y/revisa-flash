-- =====================================================================
-- LIMPEZA DO CRONOGRAMA (Plano de Estudos) — usuária user_3G5PlHwTLQt7lLh7luVPsZ6yWX2
-- Rodar no SQL Editor do Supabase, UM BLOCO DE CADA VEZ, na ordem.
-- Mexe SOMENTE nas 6 tabelas study_* abaixo. NÃO toca em disciplines, topics,
-- flashcards, study_records, planos, questões etc.
--
-- ANTES: no app, confirmar no console "📭 Nenhuma operação pendente na fila".
-- DEPOIS: no navegador, DevTools → Application → Storage → "Clear site data"
--         (ou apagar o IndexedDB do app) e recarregar. Senão o app reenvia os
--         dados antigos que ainda estão guardados no navegador.
-- Só então reimportar a planilha corrigida.
-- =====================================================================


-- ---------------------------------------------------------------------
-- BLOCO 0) CONFERÊNCIA — só leitura, pode rodar quantas vezes quiser
-- Anote os números. Depois da limpeza, todos devem dar 0.
-- ---------------------------------------------------------------------
SELECT 'study_tasks' AS tabela, count(*) FROM public.study_tasks WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2'
UNION ALL SELECT 'study_weekly_blocks',   count(*) FROM public.study_weekly_blocks   WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2'
UNION ALL SELECT 'study_extra_events',    count(*) FROM public.study_extra_events    WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2'
UNION ALL SELECT 'study_occurrences',     count(*) FROM public.study_occurrences     WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2'
UNION ALL SELECT 'study_theme_timelines', count(*) FROM public.study_theme_timelines WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2'
UNION ALL SELECT 'study_plan_pauses',     count(*) FROM public.study_plan_pauses     WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';


-- ---------------------------------------------------------------------
-- BLOCO 1) BACKUP — cópia em um schema separado (não apaga nada)
-- Se rodar de novo, não sobrescreve o backup que já existe.
-- ---------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS backup_cronograma_20261210;
CREATE TABLE IF NOT EXISTS backup_cronograma_20261210.study_tasks           AS SELECT * FROM public.study_tasks           WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';
CREATE TABLE IF NOT EXISTS backup_cronograma_20261210.study_weekly_blocks   AS SELECT * FROM public.study_weekly_blocks   WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';
CREATE TABLE IF NOT EXISTS backup_cronograma_20261210.study_extra_events    AS SELECT * FROM public.study_extra_events    WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';
CREATE TABLE IF NOT EXISTS backup_cronograma_20261210.study_occurrences     AS SELECT * FROM public.study_occurrences     WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';
CREATE TABLE IF NOT EXISTS backup_cronograma_20261210.study_theme_timelines AS SELECT * FROM public.study_theme_timelines WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';
CREATE TABLE IF NOT EXISTS backup_cronograma_20261210.study_plan_pauses     AS SELECT * FROM public.study_plan_pauses     WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';

-- Conferir o backup (os números devem ser iguais aos do BLOCO 0):
SELECT 'study_tasks' AS tabela, count(*) FROM backup_cronograma_20261210.study_tasks
UNION ALL SELECT 'study_weekly_blocks',   count(*) FROM backup_cronograma_20261210.study_weekly_blocks
UNION ALL SELECT 'study_extra_events',    count(*) FROM backup_cronograma_20261210.study_extra_events
UNION ALL SELECT 'study_occurrences',     count(*) FROM backup_cronograma_20261210.study_occurrences
UNION ALL SELECT 'study_theme_timelines', count(*) FROM backup_cronograma_20261210.study_theme_timelines
UNION ALL SELECT 'study_plan_pauses',     count(*) FROM backup_cronograma_20261210.study_plan_pauses;


-- ---------------------------------------------------------------------
-- BLOCO 2) LIMPEZA — tudo ou nada (transação), filhos antes dos pais.
-- Trava de segurança: se o backup tiver MENOS linhas que a tabela atual
-- (ex.: dados novos depois do backup), a transação é cancelada sozinha
-- com uma mensagem de erro e NADA é apagado. Aí rode o BLOCO 1 de novo
-- com outro nome de schema, ou fale comigo.
-- ---------------------------------------------------------------------
BEGIN;

DO $$
DECLARE
  uid text := 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';
  t text;
  atual bigint;
  copia bigint;
BEGIN
  FOREACH t IN ARRAY ARRAY['study_tasks','study_weekly_blocks','study_extra_events',
                           'study_occurrences','study_theme_timelines','study_plan_pauses']
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE user_id = $1', t) INTO atual USING uid;
    EXECUTE format('SELECT count(*) FROM backup_cronograma_20261210.%I', t) INTO copia;
    IF copia < atual THEN
      RAISE EXCEPTION 'Backup incompleto em %: backup=% atual=%. Nada foi apagado.', t, copia, atual;
    END IF;
  END LOOP;
END $$;

DELETE FROM public.study_occurrences     WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';
DELETE FROM public.study_extra_events    WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';
DELETE FROM public.study_weekly_blocks   WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';
DELETE FROM public.study_theme_timelines WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';
DELETE FROM public.study_plan_pauses     WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';
DELETE FROM public.study_tasks           WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';

COMMIT;

-- Depois do BLOCO 2: rode o BLOCO 0 de novo. As 6 contagens devem dar 0.
-- E confira que o resto continua intacto (deve dar os mesmos números de antes):
SELECT 'flashcards' AS tabela, count(*) FROM public.flashcards WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2'
UNION ALL SELECT 'disciplines', count(*) FROM public.disciplines WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2'
UNION ALL SELECT 'topics',      count(*) FROM public.topics      WHERE user_id = 'user_3G5PlHwTLQt7lLh7luVPsZ6yWX2';


-- ---------------------------------------------------------------------
-- BLOCO 3) REVERSÃO — SÓ se precisar desfazer. Pais antes dos filhos.
-- Pode rodar de novo sem duplicar (ON CONFLICT DO NOTHING).
-- ---------------------------------------------------------------------
-- BEGIN;
-- INSERT INTO public.study_tasks           SELECT * FROM backup_cronograma_20261210.study_tasks           ON CONFLICT (id) DO NOTHING;
-- INSERT INTO public.study_theme_timelines SELECT * FROM backup_cronograma_20261210.study_theme_timelines ON CONFLICT (id) DO NOTHING;
-- INSERT INTO public.study_plan_pauses     SELECT * FROM backup_cronograma_20261210.study_plan_pauses     ON CONFLICT (id) DO NOTHING;
-- INSERT INTO public.study_weekly_blocks   SELECT * FROM backup_cronograma_20261210.study_weekly_blocks   ON CONFLICT (id) DO NOTHING;
-- INSERT INTO public.study_extra_events    SELECT * FROM backup_cronograma_20261210.study_extra_events    ON CONFLICT (id) DO NOTHING;
-- INSERT INTO public.study_occurrences     SELECT * FROM backup_cronograma_20261210.study_occurrences     ON CONFLICT (id) DO NOTHING;
-- COMMIT;
-- (Depois da reversão, também limpar os dados do site no navegador e recarregar.)
