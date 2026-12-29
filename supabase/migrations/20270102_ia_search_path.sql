-- supabase/migrations/20270102_ia_search_path.sql
-- Fixa onde as funções de cota de IA procuram as tabelas (são SECURITY DEFINER).
-- Pode ser executada mais de uma vez. Não altera dados nem a lógica.
-- Se uma migração futura recriar essas funções, repetir o search_path nela.

begin;

alter function public.ia_reservar(text, integer)
  set search_path = public, pg_temp;
alter function public.ia_concluir(text, integer, integer)
  set search_path = public, pg_temp;

commit;
