create table if not exists public.study_notes (
  id text primary key,
  user_id text not null,
  dia text not null,
  ordem double precision not null default 0,
  texto text not null default '',
  texto_ditado text,
  origem text not null default 'digitado',
  marcadores jsonb not null default '[]',
  duvida_resolvida_em text,
  tarefa_prazo text,
  tarefa_feita_em text,
  erro_id text,
  vinculos jsonb not null default '[]',
  vinculos_rejeitados jsonb not null default '[]',
  conflito_de text,
  created_at text not null,
  updated_at text not null,
  server_updated_at timestamptz not null default now(),
  is_deleted boolean not null default false
);
create table if not exists public.study_note_aliases (
  id text primary key,
  user_id text not null,
  tipo text not null,
  alvo_id text not null,
  apelido text not null,
  created_at text not null,
  updated_at text not null,
  server_updated_at timestamptz not null default now(),
  is_deleted boolean not null default false
);
create or replace function public.marcar_server_updated_at()
returns trigger language plpgsql as $$
begin new.server_updated_at := clock_timestamp(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['study_notes','study_note_aliases'] loop
    execute format('create index if not exists %I on public.%I (user_id, server_updated_at, id)', t||'_sync_idx', t);
    execute format('drop trigger if exists %I on public.%I', t||'_ts', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.marcar_server_updated_at()', t||'_ts', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select using ((auth.jwt()->>''sub'') = user_id)', t||'_sel', t);
    execute format('create policy %I on public.%I for insert with check ((auth.jwt()->>''sub'') = user_id)', t||'_ins', t);
    execute format('create policy %I on public.%I for update using ((auth.jwt()->>''sub'') = user_id) with check ((auth.jwt()->>''sub'') = user_id)', t||'_upd', t);
    execute format('create policy %I on public.%I for delete using ((auth.jwt()->>''sub'') = user_id)', t||'_del', t);
  end loop;
end $$;
