-- supabase/migrations/20261229_ia_gateway.sql

create table if not exists ia_provedores (
  id text primary key,
  nome text not null,
  ativo boolean not null default true,
  chave_criptografada text,
  metadata jsonb default '{}'::jsonb,
  atualizado_em timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists ia_modelos (
  id text primary key,
  provedor_id text not null references ia_provedores(id) on delete cascade,
  nome_modelo text not null,
  custo_por_1k_tokens numeric(10, 6) default 0,
  ativo boolean not null default true,
  metadata jsonb default '{}'::jsonb
);

create table if not exists ia_rotas (
  id serial primary key,
  funcionalidade text not null,
  provedor_id text not null references ia_provedores(id) on delete cascade,
  modelo_id text not null,
  prioridade int not null default 0,
  ativo boolean not null default true,
  unique(funcionalidade, provedor_id, modelo_id)
);

create table if not exists ia_cotas (
  id text primary key, -- ex: 'global' ou user_id
  tipo text not null, -- 'global' ou 'usuario'
  limite_diario int not null default 100,
  usado_hoje int not null default 0,
  ultimo_reset date not null default current_date
);

create table if not exists ia_uso (
  id bigserial primary key,
  usuario_id text,
  funcionalidade text not null,
  provedor text not null,
  modelo text not null,
  tokens_prompt int default 0,
  tokens_resposta int default 0,
  custo numeric(10, 6) default 0,
  criado_em timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Ativar RLS
alter table ia_provedores enable row level security;
alter table ia_modelos enable row level security;
alter table ia_rotas enable row level security;
alter table ia_cotas enable row level security;
alter table ia_uso enable row level security;

-- Nenhuma política criada para anon/authenticated (apenas service_role pode acessar)

-- Funções RPC para cotas atômicas
create or replace function ia_reservar(p_id text, p_quantidade int)
returns boolean
language plpgsql
security definer
as $$
declare
  v_reg ia_cotas%rowtype;
  v_hoje date := current_date;
begin
  select * into v_reg from ia_cotas where id = p_id for update;
  if not found then
    -- Se não existir cota cadastrada, cria com limite padrão 1000
    insert into ia_cotas (id, tipo, limite_diario, usado_hoje, ultimo_reset)
    values (p_id, case when p_id = 'global' then 'global' else 'usuario' end, 1000, 0, v_hoje)
    returning * into v_reg;
  end if;

  if v_reg.ultimo_reset < v_hoje then
    update ia_cotas set usado_hoje = 0, ultimo_reset = v_hoje where id = p_id;
    v_reg.usado_hoje := 0;
  end if;

  if (v_reg.usado_hoje + p_quantidade) > v_reg.limite_diario then
    return false;
  end if;

  update ia_cotas set usado_hoje = usado_hoje + p_quantidade where id = p_id;
  return true;
end;
$$;

create or replace function ia_concluir(p_id text, p_reservado int, p_real int)
returns void
language plpgsql
security definer
as $$
declare
  v_diff int := p_real - p_reservado;
begin
  if v_diff <> 0 then
    update ia_cotas set usado_hoje = greatest(0, usado_hoje + v_diff) where id = p_id;
  end if;
end;
$$;

-- Revogar execute para anon e authenticated
revoke execute on function ia_reservar(text, int) from anon, authenticated;
revoke execute on function ia_concluir(text, int, int) from anon, authenticated;
