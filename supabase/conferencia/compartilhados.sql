-- Somente leitura.
select tablename as tabela, policyname as regra, cmd,
       coalesce(qual, '-') as ver_ou_alterar, coalesce(with_check, '-') as gravar
from pg_policies
where schemaname = 'public' and tablename in ('decks','flashcards')
order by tablename, cmd, policyname;
