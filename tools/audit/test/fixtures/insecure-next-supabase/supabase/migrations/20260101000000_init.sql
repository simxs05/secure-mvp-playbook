-- Deliberately insecure audit fixture.
create table public.profiles (
  id uuid primary key references auth.users (id),
  display_name text
);
alter table public.profiles enable row level security;

create table public.notes (
  id bigint generated always as identity primary key,
  owner uuid not null,
  body text not null
);

create table public.messages (
  id bigint generated always as identity primary key,
  body text not null
);
alter table public.messages enable row level security;
alter table public.messages force row level security; -- security-guard: allow rls-open-policy -- deliberately insecure audit fixture (next line)
create policy messages_read on public.messages for select using (true); -- security-guard: allow rls-open-policy -- deliberately insecure audit fixture

grant select, insert on public.notes to anon; -- security-guard: allow grant-to-anon -- deliberately insecure audit fixture

create function public.make_admin(target uuid) returns void -- security-guard: allow security-definer-search-path -- deliberately insecure audit fixture
language sql security definer
as $$ update public.profiles set display_name = 'admin' where id = target $$;
