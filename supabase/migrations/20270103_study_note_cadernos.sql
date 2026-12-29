-- Caderno de revisão de cada assunto. Cópia organizada: não altera as anotações.
-- Rodar à mão no SQL Editor do Supabase, depois do backup.
begin;

create table if not exists public.study_note_cadernos (
  id text primary key,
  user_id text not null,
  tipo text not null check (tipo in ('disciplina','topico','subtopico')),
  assunto_id text not null,
  conteudo text not null,
  assinatura text not null,
  updated_at timestamptz not null default now()
);

alter table public.study_note_cadernos enable row level security;

drop policy if exists study_note_cadernos_sel on public.study_note_cadernos;
create policy study_note_cadernos_sel on public.study_note_cadernos
  for select using ((auth.jwt()->>'sub') = user_id);

drop policy if exists study_note_cadernos_ins on public.study_note_cadernos;
create policy study_note_cadernos_ins on public.study_note_cadernos
  for insert with check ((auth.jwt()->>'sub') = user_id);

drop policy if exists study_note_cadernos_upd on public.study_note_cadernos;
create policy study_note_cadernos_upd on public.study_note_cadernos
  for update using ((auth.jwt()->>'sub') = user_id)
  with check ((auth.jwt()->>'sub') = user_id);

drop policy if exists study_note_cadernos_del on public.study_note_cadernos;
create policy study_note_cadernos_del on public.study_note_cadernos
  for delete using ((auth.jwt()->>'sub') = user_id);

grant select, insert, update, delete on public.study_note_cadernos to authenticated;

commit;
