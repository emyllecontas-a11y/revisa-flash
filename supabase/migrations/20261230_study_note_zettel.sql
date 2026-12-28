begin;

create table if not exists public.study_note_analises (
  id text primary key,
  user_id text not null,
  nota_id text not null,
  hash_texto text not null,
  conceitos jsonb not null default '[]',
  versao integer not null default 1,
  created_at text not null,
  updated_at text not null,
  server_updated_at timestamptz not null default now(),
  is_deleted boolean not null default false
);

create table if not exists public.study_note_links (
  id text primary key,
  user_id text not null,
  nota_a text not null,
  nota_b text not null default '',
  conceito text not null default '',
  tipo text not null,
  registro text not null check (registro in ('sugestao','decisao')),
  estado text not null check (estado in ('sugerida','aceita','recusada')),
  confianca double precision,
  justificativa text,
  hash_a text,
  hash_b text,
  created_at text not null,
  updated_at text not null,
  server_updated_at timestamptz not null default now(),
  is_deleted boolean not null default false
);

do $$
declare t text;
begin
  foreach t in array array['study_note_analises','study_note_links'] loop
    execute format('create index if not exists %I on public.%I (user_id, server_updated_at, id)', t||'_sync_idx', t);
    execute format('drop trigger if exists %I on public.%I', t||'_ts', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.marcar_server_updated_at()', t||'_ts', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t||'_sel', t);
    execute format('create policy %I on public.%I for select using ((auth.jwt()->>''sub'') = user_id)', t||'_sel', t);
    execute format('drop policy if exists %I on public.%I', t||'_ins', t);
    execute format('create policy %I on public.%I for insert with check ((auth.jwt()->>''sub'') = user_id)', t||'_ins', t);
    execute format('drop policy if exists %I on public.%I', t||'_upd', t);
    execute format('create policy %I on public.%I for update using ((auth.jwt()->>''sub'') = user_id) with check ((auth.jwt()->>''sub'') = user_id)', t||'_upd', t);
    execute format('drop policy if exists %I on public.%I', t||'_del', t);
    execute format('create policy %I on public.%I for delete using ((auth.jwt()->>''sub'') = user_id)', t||'_del', t);
  end loop;
end $$;

commit;
