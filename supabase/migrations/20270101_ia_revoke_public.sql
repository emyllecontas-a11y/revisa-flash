-- supabase/migrations/20270101_ia_revoke_public.sql
-- As funções de cota de IA só podem ser chamadas pelo servidor (service_role).
-- A migração 20261229_ia_gateway.sql não tirava o acesso de PUBLIC.
-- Pode ser executada mais de uma vez. Não altera dados.

begin;

revoke execute on function public.ia_reservar(text, integer)
  from public, anon, authenticated;
revoke execute on function public.ia_concluir(text, integer, integer)
  from public, anon, authenticated;

grant execute on function public.ia_reservar(text, integer) to service_role;
grant execute on function public.ia_concluir(text, integer, integer) to service_role;

commit;
