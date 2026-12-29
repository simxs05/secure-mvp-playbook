-- Secure multi-tenant schema for Supabase / Postgres.
-- Pattern: RLS enabled AND forced on every table, read policies per tenant, least-privilege grants,
-- SECURITY DEFINER helpers with a pinned search_path, security_invoker views,
-- a database-level rate limit and an audit trail written by triggers.

create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated;

-- ---------- Tables ----------
create table public.orgs (
  id   uuid primary key default gen_random_uuid(),  -- gen_random_uuid(): uuid-ossp is not always available on hosted platforms
  name text not null
);

create table public.memberships (
  user_id uuid not null,
  org_id  uuid not null references public.orgs (id) on delete cascade,
  role    text not null default 'member' check (role in ('member', 'admin')),
  primary key (user_id, org_id)
);
create index memberships_org_idx on public.memberships (org_id);  -- index every FK: RLS lookups use them

create table public.documents (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.orgs (id) on delete cascade,
  title      text not null check (length(title) <= 200),
  body       text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index documents_org_idx on public.documents (org_id);

-- Staff-only data: never readable by browser roles.
create table public.internal_notes (
  id     uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.orgs (id) on delete cascade,
  note   text not null
);
create index internal_notes_org_idx on public.internal_notes (org_id);

-- Append-only audit trail, written only by triggers.
create table public.audit_log (
  id     bigint generated always as identity primary key,
  at     timestamptz not null default now(),
  actor  uuid,
  action text not null,
  target uuid
);

create table public.rate_hits (
  key          text not null,
  window_start timestamptz not null,
  count        int not null,
  primary key (key, window_start)
);

-- ---------- Helpers ----------
-- Null-safe: an empty or missing JWT claims string denies instead of raising an error.
create or replace function app.uid() returns uuid
language sql stable
set search_path = ''
as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;

-- SECURITY DEFINER so policies can read memberships without recursive RLS checks.
create or replace function app.is_member(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.org_id = p_org and m.user_id = app.uid()
  )
$$;

-- The key is built INSIDE the function from the caller's own uid, so a caller can only spend
-- their own quota and can't lock someone else out by passing a victim's key.
create or replace function app.hit_rate_limit(p_scope text, p_max int, p_window_s int) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  w timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_s) * p_window_s);
  k text := left(p_scope, 40) || ':' || coalesce(app.uid()::text, 'none');
  c int;
begin
  insert into public.rate_hits (key, window_start, count) values (k, w, 1)
  on conflict (key, window_start) do update set count = public.rate_hits.count + 1
  returning count into c;
  return c <= p_max;
end
$$;

-- Runs as the caller (not SECURITY DEFINER) so current_user is the real role.
create or replace function app.documents_rate_limit() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
     and not app.hit_rate_limit('documents', 20, 60) then
    raise exception 'rate limit exceeded' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create or replace function app.audit_document() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (actor, action, target) values (app.uid(), 'document.created', new.id);
  return new;
end
$$;

-- Old windows are useless: purge them from a scheduled job (pg_cron or an external cron).
create or replace function app.purge_rate_hits(p_older_than interval default interval '1 day') returns void
language sql security definer
set search_path = ''
as $$ delete from public.rate_hits where window_start < now() - p_older_than $$;

create trigger documents_rate_limit before insert on public.documents
  for each row execute function app.documents_rate_limit();
create trigger documents_audit after insert on public.documents
  for each row execute function app.audit_document();

-- ---------- Function privileges ----------
-- Postgres grants EXECUTE to PUBLIC by default: take it away, then grant only what is needed.
revoke execute on all functions in schema app from public, anon, authenticated;
-- NEVER deploy this file without 20261222000001_rate_limit_hardening.sql. Until that one runs, a signed-in user
-- with a direct SQL path could call app.hit_rate_limit with their own limits. (The Data API does not reach it
-- unless you expose the app schema, which you should not.) `supabase db push` applies both.
grant execute on function app.uid(), app.is_member(uuid), app.hit_rate_limit(text, int, int) to authenticated;
alter default privileges in schema app revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from public;

-- ---------- Row Level Security: enabled and forced everywhere ----------
alter table public.orgs           enable row level security; alter table public.orgs           force row level security;
alter table public.memberships    enable row level security; alter table public.memberships    force row level security;
alter table public.documents      enable row level security; alter table public.documents      force row level security;
alter table public.internal_notes enable row level security; alter table public.internal_notes force row level security;
alter table public.audit_log      enable row level security; alter table public.audit_log      force row level security;
alter table public.rate_hits      enable row level security; alter table public.rate_hits      force row level security;

create policy orgs_member_read on public.orgs
  for select to authenticated using (app.is_member(id));

create policy memberships_self_read on public.memberships
  for select to authenticated using (user_id = (select app.uid()));  -- (select ...) runs once per query

create policy documents_member_read on public.documents
  for select to authenticated using (app.is_member(org_id));

create policy documents_member_insert on public.documents
  for insert to authenticated
  with check (app.is_member(org_id) and created_by = (select app.uid()));  -- no spoofed authors

-- Safety net: a restrictive deny-all on staff-only tables, so a future permissive policy can't open them.
create policy internal_notes_no_client on public.internal_notes
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy audit_log_no_client on public.audit_log
  as restrictive for all to anon, authenticated using (false) with check (false);
create policy rate_hits_no_client on public.rate_hits
  as restrictive for all to anon, authenticated using (false) with check (false);

-- ---------- Views: always security_invoker so they respect RLS ----------
create view public.v_documents with (security_invoker = true) as
  select id, org_id, title, created_at from public.documents;

-- ---------- Table privileges: least privilege ----------
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;

grant select on public.orgs, public.memberships, public.documents, public.v_documents to authenticated;
grant insert (org_id, title, body, created_by) on public.documents to authenticated;

-- Server-side role: full access, still never shipped to a browser.
grant all on all tables in schema public to service_role;
grant usage on schema app to service_role;
grant execute on all functions in schema app to service_role;
