-- =====================================================================
-- ETAPA 4: filtro com VÁRIAS escolhas (funções _v2)
-- =====================================================================
-- Só CRIA funções novas. Não altera nem apaga dados, tabelas, índices ou
-- as funções antigas (o app em produção continua usando as antigas).
-- Pode ser rodado mais de uma vez.
-- Desfazer: ver o bloco no fim deste arquivo.
--
-- p_caminhos: lista de tópicos marcados na árvore, por CAMINHO. Ex.:
--   [{"disciplina":"Odontologia"},                      disciplina inteira
--    {"disciplina":"SUS","assunto":"X"},                assunto inteiro
--    {"disciplina":"SUS","assunto":"X","subassunto":"Y"}]  só um subassunto
-- Os itens da lista se SOMAM. Os outros campos preenchidos RESTRINGEM.
-- Lista vazia ou null = sem filtro naquele campo.
-- =====================================================================

begin;

create or replace function public.banco_filtrado_v2(
  p_caminhos    jsonb  default null,
  p_disciplinas text[] default null,
  p_assuntos    text[] default null,
  p_subassuntos text[] default null,
  p_bancas      text[] default null,
  p_anos        text[] default null,
  p_tipo        text   default null,
  p_busca       text   default null
) returns setof public.banco_questoes
language sql stable security invoker
set search_path = public
as $$
  select q.*
  from public.banco_questoes q
  where coalesce(q.isdeleted, false) = false
    and (case when p_caminhos is null then true
              when jsonb_array_length(p_caminhos) = 0 then true
              else exists (
                select 1
                from jsonb_to_recordset(p_caminhos)
                     as c(disciplina text, assunto text, subassunto text)
                where c.disciplina = coalesce(nullif(q.disciplina, ''), 'Sem disciplina')
                  and ((c.assunto is null and c.subassunto is null)
                       or (c.assunto = coalesce(nullif(q.assunto, ''), 'Geral')
                           and (c.subassunto is null
                                or c.subassunto = coalesce(nullif(q.subassunto, ''), 'Geral'))))
              )
         end)
    and (coalesce(cardinality(p_disciplinas), 0) = 0
         or coalesce(nullif(q.disciplina, ''), 'Sem disciplina') = any(p_disciplinas))
    and (coalesce(cardinality(p_assuntos), 0) = 0
         or coalesce(nullif(q.assunto, ''), 'Geral') = any(p_assuntos))
    and (coalesce(cardinality(p_subassuntos), 0) = 0
         or coalesce(nullif(q.subassunto, ''), 'Geral') = any(p_subassuntos))
    and (coalesce(cardinality(p_bancas), 0) = 0 or q.banca = any(p_bancas))
    and (coalesce(cardinality(p_anos), 0) = 0 or q.ano::text = any(p_anos))
    and (nullif(p_tipo, '') is null or q.tipo_questao = p_tipo)
    and (nullif(btrim(p_busca), '') is null
         or position(
              lower(btrim(p_busca))
              in lower(concat_ws(' ', q.enunciado, q.assunto, q.subassunto, q.cargo, q.concurso))
            ) > 0)
$$;

-- Uma página de questões + totais (mesmo formato da função antiga).
create or replace function public.banco_filtrar_v2(
  p_caminhos    jsonb   default null,
  p_disciplinas text[]  default null,
  p_assuntos    text[]  default null,
  p_subassuntos text[]  default null,
  p_bancas      text[]  default null,
  p_anos        text[]  default null,
  p_tipo        text    default null,
  p_busca       text    default null,
  p_excluir_ids text[]  default null,
  p_limit       int     default 25,
  p_offset      int     default 0,
  p_completo    boolean default false
) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  with base as (
    select * from public.banco_filtrado_v2(
      p_caminhos, p_disciplinas, p_assuntos, p_subassuntos,
      p_bancas, p_anos, p_tipo, p_busca)
  ),
  visiveis as (
    select b.* from base b
    where not exists (
      select 1 from unnest(p_excluir_ids) as e(id) where e.id = b.id::text)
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

-- Só os ids (selecionar todas / sortear N). Volátil porque usa random().
create or replace function public.banco_ids_v2(
  p_caminhos    jsonb   default null,
  p_disciplinas text[]  default null,
  p_assuntos    text[]  default null,
  p_subassuntos text[]  default null,
  p_bancas      text[]  default null,
  p_anos        text[]  default null,
  p_tipo        text    default null,
  p_busca       text    default null,
  p_excluir_ids text[]  default null,
  p_limit       int     default 5000,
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
    from public.banco_filtrado_v2(
           p_caminhos, p_disciplinas, p_assuntos, p_subassuntos,
           p_bancas, p_anos, p_tipo, p_busca) b
    where not exists (
      select 1 from unnest(p_excluir_ids) as e(id) where e.id = b.id::text)
  ) s
  where s.rn <= greatest(coalesce(p_limit, 5000), 0)
$$;

-- Contagens do painel.
--   total      = passam em todos os filtros e na exclusão
--   total_base = passam em todos os filtros, sem a exclusão
--   por_banca  = considera todos os filtros MENOS o de banca
--   por_ano    = considera todos os filtros MENOS o de ano
create or replace function public.banco_contar_v2(
  p_caminhos    jsonb  default null,
  p_disciplinas text[] default null,
  p_assuntos    text[] default null,
  p_subassuntos text[] default null,
  p_bancas      text[] default null,
  p_anos        text[] default null,
  p_tipo        text   default null,
  p_busca       text   default null,
  p_excluir_ids text[] default null
) returns jsonb
language sql stable security invoker
set search_path = public
as $$
  with excluidas as (
    select distinct e.id from unnest(p_excluir_ids) as e(id)
  ),
  v as (
    select b.banca,
           b.ano,
           x.id is null as visivel,
           coalesce(cardinality(p_bancas), 0) = 0
             or coalesce(b.banca = any(p_bancas), false) as ok_banca,
           coalesce(cardinality(p_anos), 0) = 0
             or coalesce(b.ano::text = any(p_anos), false) as ok_ano
    from public.banco_filtrado_v2(
           p_caminhos, p_disciplinas, p_assuntos, p_subassuntos,
           null, null, p_tipo, p_busca) b
    left join excluidas x on x.id = b.id::text
  )
  select jsonb_build_object(
    'total',      (select count(*) from v where visivel and ok_banca and ok_ano),
    'total_base', (select count(*) from v where ok_banca and ok_ano),
    'por_banca', coalesce((
      select jsonb_agg(jsonb_build_object('banca', g.banca, 'qtd', g.n) order by g.banca)
      from (select banca, count(*) as n from v
            where visivel and ok_ano and banca is not null and banca::text <> ''
            group by banca) g
    ), '[]'::jsonb),
    'por_ano', coalesce((
      select jsonb_agg(jsonb_build_object('ano', g.ano, 'qtd', g.n) order by g.ano desc)
      from (select ano, count(*) as n from v
            where visivel and ok_banca and ano is not null
            group by ano) g
    ), '[]'::jsonb)
  )
$$;

commit;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- DESFAZER (copie sem os "--" e rode):
-- begin;
-- drop function if exists public.banco_contar_v2(jsonb,text[],text[],text[],text[],text[],text,text,text[]);
-- drop function if exists public.banco_ids_v2(jsonb,text[],text[],text[],text[],text[],text,text,text[],int,boolean);
-- drop function if exists public.banco_filtrar_v2(jsonb,text[],text[],text[],text[],text[],text,text,text[],int,int,boolean);
-- drop function if exists public.banco_filtrado_v2(jsonb,text[],text[],text[],text[],text[],text,text);
-- commit;
-- notify pgrst, 'reload schema';
-- ---------------------------------------------------------------------
