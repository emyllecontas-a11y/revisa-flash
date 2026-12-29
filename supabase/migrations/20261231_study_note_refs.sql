-- Liga uma anotação a um card, erro ou questão. Aplicada à mão no SQL Editor, depois do backup.
begin;

create table if not exists public.study_note_refs (
  id text primary key,
  user_id text not null,
  nota_id text not null,
  ref_tipo text not null check (ref_tipo in ('card','erro','questao')),
  ref_id text not null,
  registro text not null check (registro in ('sugestao','decisao')),
  estado text not null check (estado in ('sugerida','aceita','recusada')),
  origem text not null default 'manual',
  hash_nota text,
  created_at text not null,
  updated_at text not null,
  server_updated_at timestamptz not null default now(),
  is_deleted boolean not null default false
);

create index if not exists study_note_refs_sync_idx
  on public.study_note_refs (user_id, server_updated_at, id);

drop trigger if exists study_note_refs_ts on public.study_note_refs;
create trigger study_note_refs_ts before insert or update on public.study_note_refs
  for each row execute function public.marcar_server_updated_at();

alter table public.study_note_refs enable row level security;

drop policy if exists study_note_refs_sel on public.study_note_refs;
create policy study_note_refs_sel on public.study_note_refs
  for select using ((auth.jwt()->>'sub') = user_id);

drop policy if exists study_note_refs_ins on public.study_note_refs;
create policy study_note_refs_ins on public.study_note_refs
  for insert with check ((auth.jwt()->>'sub') = user_id);

drop policy if exists study_note_refs_upd on public.study_note_refs;
create policy study_note_refs_upd on public.study_note_refs
  for update using ((auth.jwt()->>'sub') = user_id)
  with check ((auth.jwt()->>'sub') = user_id);

drop policy if exists study_note_refs_del on public.study_note_refs;
create policy study_note_refs_del on public.study_note_refs
  for delete using ((auth.jwt()->>'sub') = user_id);

commit;
