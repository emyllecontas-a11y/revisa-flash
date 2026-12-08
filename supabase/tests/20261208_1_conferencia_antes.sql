-- SÓ LÊ. Rode ANTES da migração. Deve dar bem menos de 100 linhas.
select '1 disciplina' as item, coalesce(disciplina, '(vazia)') as nome, count(*)::text as valor
from public.banco_questoes where coalesce(isdeleted, false) = false
group by disciplina
union all
select '2 assunto do SUS', coalesce(assunto, '(vazio)'), count(*)::text
from public.banco_questoes where coalesce(isdeleted, false) = false and disciplina = 'SUS'
group by assunto
union all
select '3 índice', indexname, indexdef
from pg_indexes where schemaname = 'public' and tablename = 'banco_questoes'
union all
select '4 função', proname, pg_get_function_identity_arguments(oid)
from pg_proc where pronamespace = 'public'::regnamespace and proname like 'banco\_%'
order by 1, 2;
