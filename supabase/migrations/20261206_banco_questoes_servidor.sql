-- =====================================================================
-- FASE 2 — Banco de questões consultado no servidor
-- =====================================================================
-- O app deixa de baixar o banco inteiro para o aparelho. Estas funções
-- fazem o filtro, a paginação, a contagem e o sorteio DENTRO do Postgres.
--
-- • Todas rodam como SECURITY INVOKER: respeitam exatamente a mesma RLS
--   (regras de acesso) que a tabela já tem hoje. Nada de acesso novo.
-- • Devolvem JSON, então não dependem do tipo exato das colunas.
-- • Este script NÃO apaga nem altera dados; só cria índices e funções.
-- • Pode ser executado mais de uma vez sem problema.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0) Verificação de pré-requisitos (aborta com mensagem clara se faltar)
-- ---------------------------------------------------------------------
do $$
declare
  col text;
  tipo text;
begin
  foreach col in array array[
    'id','banca','ano','concurso','cargo','disciplina','assunto','subassunto',
    'tipo_questao','enunciado','alternativas','hash_dedup','importado_em','isdeleted'
  ] loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'banco_questoes' and column_name = col
    ) then
      raise exception 'Coluna public.banco_questoes.% não existe. Abortando sem alterar nada.', col;
    end if;
  end loop;

  select data_type into tipo from information_schema.columns
  where table_schema = 'public' and table_name = 'banco_questoes' and column_name = 'isdeleted';
  if tipo is distinct from 'boolean' then
    raise exception 'banco_questoes.isdeleted deveria ser boolean, mas é %. Abortando sem alterar nada.', tipo;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 1) Índices (parciais: só questões não excluídas)
-- ---------------------------------------------------------------------
create index if not exists banco_questoes_hierarquia_idx
  on public.banco_questoes (disciplina, assunto, subassunto)
  where isdeleted = false;

create index if not exists banco_questoes_banca_ano_idx
  on public.banco_questoes (banca, ano)
  where isdeleted = false;

create index if not exists banco_questoes_importado_idx
  on public.banco_questoes (importado_em desc)
  where isdeleted = false;

-- Para checar duplicatas na importação (NÃO é único de propósito: um índice
-- único faria um envio simultâneo falhar e ficar reaparecendo na fila).
create index if not exists banco_questoes_hash_idx
  on public.banco_questoes (hash_dedup);

-- ---------------------------------------------------------------------
-- 2) Filtro base (sem exclusão por ids). Mesmas regras que o app aplicava
--    no navegador: "Sem disciplina" / "Geral" para campos vazios, busca
--    no enunciado + assunto + subassunto + cargo + concurso.
-- ---------------------------------------------------------------------
create or replace function public.banco_filtrado(
  p_disciplina text default null,
  p_materia    text default null,
  p_assunto    text default null,
  p_banca      text default null,
  p_ano        text default null,
  p_tipo       text default null,
  p_busca      text default null
) returns setof public.banco_questoes
language sql stable security invoker
set search_path = public
as $$
  select q.*
  from public.banco_questoes q
  where coalesce(q.isdeleted, false) = false
    and (nullif(p_disciplina, '') is null
         or coalesce(nullif(q.disciplina, ''), 'Sem disciplina') = p_disciplina)
    and (nullif(p_materia, '') is null
         or coalesce(nullif(q.assunto, ''), 'Geral') = p_materia)
    and (nullif(p_assunto, '') is null
         or coalesce(nullif(q.subassunto, ''), 'Geral') = p_assunto)
    and (nullif(p_banca, '') is null or q.banca = p_banca)
    and (nullif(p_ano, '') is null or q.ano::text = p_ano)
    and (nullif(p_tipo, '') is null or q.tipo_questao = p_tipo)
    and (nullif(btrim(p_busca), '') is null
         or position(
              lower(btrim(p_busca))
              in lower(concat_ws(' ', q.enunciado, q.assunto, q.subassunto, q.cargo, q.concurso))
            ) > 0)
$$;

-- ---------------------------------------------------------------------
-- 3) Uma página de questões (+ totais).
--    total      = questões que passam em TODOS os filtros (incl. exclusão)
--    total_base = questões que passam nos filtros, sem a exclusão
--                 (a diferença é o "N ocultas" de "Ocultar já feitas")
--    p_completo = false → sem alternativas (a lista só mostra o enunciado)
--    Nunca devolve o campo "comentario" (é grande; o app busca sob demanda).
-- ---------------------------------------------------------------------
create or replace function public.banco_filtrar(
  p_disciplina  text default null,
  p_materia     text default null,
  p_assunto     text default null,
  p_banca       text default null,
  p_ano         text default null,
  p_tipo        text default null,
  p_busca       text default null,
  p_excluir_ids text[] default null,
  p_limit       int  default 25,
  p_offset      int  default 0,
  p_completo    boolean default false
) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  with base as (
    select * from public.banco_filtrado(
      p_disciplina, p_materia, p_assunto, p_banca, p_ano, p_tipo, p_busca)
  ),
  visiveis as (
    select b.* from base b
    where p_excluir_ids is null or not (b.id::text = any(p_excluir_ids))
  ),
  pagina as (
    select v.* from visiveis v
    order by v.importado_em desc nulls last, v.id
    limit greatest(coalesce(p_limit, 25), 0)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total',      (select count(*) from visiveis),
    'total_base', (select count(*) from base),
    'rows', coalesce((
      select jsonb_agg(
        case when p_completo
             then to_jsonb(p) - 'comentario'
             else to_jsonb(p) - 'comentario' - 'alternativas'
        end
        order by p.importado_em desc nulls last, p.id)
      from pagina p
    ), '[]'::jsonb)
  )
$$;

-- ---------------------------------------------------------------------
-- 4) Só os ids (selecionar todas / sortear N). Limitado por p_limit.
--    Volátil porque usa random().
-- ---------------------------------------------------------------------
create or replace function public.banco_ids(
  p_disciplina  text default null,
  p_materia     text default null,
  p_assunto     text default null,
  p_banca       text default null,
  p_ano         text default null,
  p_tipo        text default null,
  p_busca       text default null,
  p_excluir_ids text[] default null,
  p_limit       int  default 5000,
  p_aleatorio   boolean default false
) returns jsonb
language sql volatile security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(s.id order by s.rn), '[]'::jsonb)
  from (
    select b.id::text as id,
           row_number() over (
             order by case when p_aleatorio then random() end,
                      b.importado_em desc nulls last, b.id
           ) as rn
    from public.banco_filtrado(
           p_disciplina, p_materia, p_assunto, p_banca, p_ano, p_tipo, p_busca) b
    where p_excluir_ids is null or not (b.id::text = any(p_excluir_ids))
  ) s
  where s.rn <= greatest(coalesce(p_limit, 5000), 0)
$$;

-- ---------------------------------------------------------------------
-- 5) Opções dos filtros (hierarquia, bancas, anos) com contagens.
-- ---------------------------------------------------------------------
create or replace function public.banco_facetas()
returns jsonb
language sql stable security invoker
set search_path = public
as $$
  with v as (
    select coalesce(nullif(q.disciplina, ''), 'Sem disciplina') as d,
           coalesce(nullif(q.assunto, ''), 'Geral')             as m,
           coalesce(nullif(q.subassunto, ''), 'Geral')          as a,
           q.banca, q.ano
    from public.banco_questoes q
    where coalesce(q.isdeleted, false) = false
  )
  select jsonb_build_object(
    'total', (select count(*) from v),
    'hierarquia', coalesce((
      select jsonb_agg(jsonb_build_object(
               'disciplina', h.d, 'materia', h.m, 'assunto', h.a, 'qtd', h.n))
      from (select d, m, a, count(*) as n from v group by 1, 2, 3) h
    ), '[]'::jsonb),
    'bancas', coalesce((
      select jsonb_agg(b.banca order by b.banca)
      from (select distinct banca from v where banca is not null and banca::text <> '') b
    ), '[]'::jsonb),
    'anos', coalesce((
      select jsonb_agg(y.ano order by y.ano desc)
      from (select distinct ano from v where ano is not null) y
    ), '[]'::jsonb)
  )
$$;

-- ---------------------------------------------------------------------
-- 6) Questões por id (para guardar no aparelho as que a usuária usa).
--    Sem "comentario". Só devolve as não excluídas.
-- ---------------------------------------------------------------------
create or replace function public.banco_por_ids(p_ids text[])
returns jsonb
language sql stable security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(to_jsonb(q) - 'comentario'), '[]'::jsonb)
  from public.banco_questoes q
  where coalesce(q.isdeleted, false) = false
    and q.id::text = any(p_ids)
$$;

-- ---------------------------------------------------------------------
-- 7) Quais destes hashes já existem (dedup da importação).
-- ---------------------------------------------------------------------
create or replace function public.banco_hashes_existentes(p_hashes text[])
returns text[]
language sql stable security invoker
set search_path = public
as $$
  select coalesce(array_agg(distinct q.hash_dedup::text), '{}'::text[])
  from public.banco_questoes q
  where q.hash_dedup::text = any(p_hashes)
    and coalesce(q.isdeleted, false) = false
$$;

-- Faz o PostgREST (API do Supabase) enxergar as funções novas imediatamente.
notify pgrst, 'reload schema';
