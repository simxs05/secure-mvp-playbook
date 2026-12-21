create table public.notes (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid() references auth.users (id),
  body text not null check (length(body) <= 10000)
);
alter table public.notes enable row level security;
alter table public.notes force row level security;

create policy notes_owner_read on public.notes for select to authenticated using (owner = (select auth.uid()));
create policy notes_owner_insert on public.notes for insert to authenticated with check (owner = (select auth.uid()));

revoke all on public.notes from anon, public;
grant select, insert on public.notes to authenticated;

create function public.note_count() returns bigint
language sql security definer set search_path = ''
as $$ select count(*) from public.notes where owner = (select auth.uid()) $$;
revoke execute on function public.note_count() from anon, public;
grant execute on function public.note_count() to authenticated;
