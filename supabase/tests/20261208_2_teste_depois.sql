-- SÓ LÊ. Rode DEPOIS da migração. Compara as funções antigas com as _v2.
-- Escolhe os exemplos sozinho, com os nomes reais do seu banco.
with q as (
  select coalesce(nullif(disciplina,''),'Sem disciplina') d,
         coalesce(nullif(assunto,''),'Geral') m,
         coalesce(nullif(subassunto,''),'Geral') s,
         banca, ano::text ano
  from public.banco_questoes where coalesce(isdeleted,false) = false
),
lei as (select m from q where d='SUS' and m like '%8.142%' group by m order by count(*) desc limit 1),
b as (select banca, row_number() over (order by count(*) desc, banca) r
      from q where d='SUS' and banca <> '' group by banca),
a as (select ano, row_number() over (order by count(*) desc, ano) r
      from q where d='SUS' and ano is not null group by ano),
-- um subassunto cujo nome se repete em assuntos diferentes
rep as (select d, s from q group by d, s having count(distinct m) > 1 order by count(*) desc limit 1),
cam as (select q.d, q.m, q.s from q join rep using (d, s) group by q.d, q.m, q.s order by count(*) desc limit 1),
dez as (select public.banco_ids_v2(p_disciplinas => array['SUS'], p_limit => 10, p_aleatorio => true) j),
outros as (select public.banco_ids_v2(
             p_disciplinas => array['SUS'], p_limit => 10, p_aleatorio => true,
             p_excluir_ids => array(select jsonb_array_elements_text(j) from dez)) j from dez),
t(teste, esperado, novo) as (
  select '1 disciplina SUS',
    (public.banco_filtrar(p_disciplina => 'SUS', p_limit => 0)->>'total')::bigint,
    (public.banco_contar_v2(p_caminhos => '[{"disciplina":"SUS"}]')->>'total')::bigint
  union all
  select '2 SUS + Lei 8.142',
    (public.banco_filtrar(p_disciplina => 'SUS', p_materia => lei.m, p_limit => 0)->>'total')::bigint,
    (public.banco_contar_v2(p_caminhos => jsonb_build_array(
        jsonb_build_object('disciplina','SUS','assunto',lei.m)))->>'total')::bigint
  from lei
  union all
  select '3 duas bancas (antiga = soma das duas)',
    (public.banco_filtrar(p_disciplina => 'SUS', p_banca => x.banca, p_limit => 0)->>'total')::bigint
    + (public.banco_filtrar(p_disciplina => 'SUS', p_banca => y.banca, p_limit => 0)->>'total')::bigint,
    (public.banco_contar_v2(p_disciplinas => array['SUS'],
        p_bancas => array[x.banca::text, y.banca::text])->>'total')::bigint
  from b x, b y where x.r = 1 and y.r = 2
  union all
  select '4 dois anos (antiga = soma dos dois)',
    (public.banco_filtrar(p_disciplina => 'SUS', p_ano => x.ano, p_limit => 0)->>'total')::bigint
    + (public.banco_filtrar(p_disciplina => 'SUS', p_ano => y.ano, p_limit => 0)->>'total')::bigint,
    (public.banco_contar_v2(p_disciplinas => array['SUS'], p_anos => array[x.ano, y.ano])->>'total')::bigint
  from a x, a y where x.r = 1 and y.r = 2
  union all
  select '5 subassunto de nome repetido não se mistura',
    (public.banco_filtrar(p_disciplina => cam.d, p_materia => cam.m, p_assunto => cam.s, p_limit => 0)->>'total')::bigint,
    (public.banco_contar_v2(p_caminhos => jsonb_build_array(
        jsonb_build_object('disciplina',cam.d,'assunto',cam.m,'subassunto',cam.s)))->>'total')::bigint
  from cam
  union all
  select '6 busca "saúde"',
    (public.banco_filtrar(p_busca => 'saúde', p_limit => 0)->>'total')::bigint,
    (public.banco_filtrar_v2(p_busca => 'saúde', p_limit => 0)->>'total')::bigint
  union all
  select '7 sem filtro, listas vazias',
    (public.banco_filtrar(p_limit => 0)->>'total')::bigint,
    (public.banco_contar_v2(p_caminhos => '[]', p_bancas => '{}')->>'total')::bigint
  union all
  select '8 sorteio devolve 10', least(10, (select count(*) from q where d='SUS')),
    jsonb_array_length(j)::bigint from dez
  union all
  select '9 série: repetidas entre 1º e 2º sorteio', 0,
    (select count(*) from jsonb_array_elements_text(dez.j) i
      where outros.j ? i)
  from dez, outros
)
select n.teste, t.esperado, t.novo,
       case when t.teste is null then 'SEM DADOS PARA TESTAR'
            when t.esperado = t.novo then 'OK' else 'DIFERENTE' end as resultado
from (values ('1 disciplina SUS'),('2 SUS + Lei 8.142'),('3 duas bancas (antiga = soma das duas)'),
             ('4 dois anos (antiga = soma dos dois)'),('5 subassunto de nome repetido não se mistura'),
             ('6 busca "saúde"'),('7 sem filtro, listas vazias'),('8 sorteio devolve 10'),
             ('9 série: repetidas entre 1º e 2º sorteio')) n(teste)
left join t using (teste)
order by 1;
