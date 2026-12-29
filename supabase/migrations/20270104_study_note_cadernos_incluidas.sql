-- Guarda quais anotações já entraram no caderno. Só acrescenta uma coluna.
alter table public.study_note_cadernos add column if not exists incluidas jsonb;
