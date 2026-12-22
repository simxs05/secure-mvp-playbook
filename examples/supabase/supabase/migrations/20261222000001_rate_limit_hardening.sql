-- Rate-limit hardening. A new migration on purpose: never rewrite one that is already applied.
--
-- The problem: app.hit_rate_limit(p_scope, p_max, p_window_s) is SECURITY DEFINER and was granted to
-- authenticated, so any signed-in user could call it through PostgREST (/rest/v1/rpc/...) with arguments
-- of their choosing:
--   * p_window_s = 0 raised division_by_zero (an error path the caller controls);
--   * every new p_scope string created new rows in public.rate_hits, so one user could grow the table
--     without bound (resource exhaustion), and nothing ever deleted old windows unless a job was scheduled.
--
-- The fix:
--   1. The generic function is owner-only (no EXECUTE for authenticated, anon or PUBLIC) and validates its
--      arguments: window 1..86400 seconds, max 1..100000, scope from a server-side allow-list table.
--   2. Callers get narrow, argument-free wrappers with the quota fixed on the server, for example
--      app.hit_documents_rate_limit() (20 inserts per 60 seconds), which the documents trigger uses.
--   3. Each hit deletes the caller's own expired windows for that scope, so the table holds at most about
--      one row per (scope, user) without a scheduled job. app.purge_rate_hits stays for a global sweep.

-- ---------- Server-side allow-list of scopes ----------
create table app.rate_limit_scopes (
  scope text primary key check (scope ~ '^[a-z][a-z0-9_]{0,39}$')
);
alter table app.rate_limit_scopes enable row level security;
alter table app.rate_limit_scopes force row level security;
create policy rate_limit_scopes_no_client on app.rate_limit_scopes
  as restrictive for all to anon, authenticated using (false) with check (false);
revoke all on app.rate_limit_scopes from public, anon, authenticated;

insert into app.rate_limit_scopes (scope) values ('documents');

-- ---------- Generic function: validated, owner-only ----------
create or replace function app.hit_rate_limit(p_scope text, p_max int, p_window_s int) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  w timestamptz;
  k text;
  c int;
begin
  if p_window_s is null or p_window_s < 1 or p_window_s > 86400 then
    raise exception 'rate limit window must be between 1 and 86400 seconds' using errcode = '22023';
  end if;
  if p_max is null or p_max < 1 or p_max > 100000 then
    raise exception 'rate limit max must be between 1 and 100000' using errcode = '22023';
  end if;
  if p_scope is null or not exists (select 1 from app.rate_limit_scopes s where s.scope = p_scope) then
    raise exception 'unknown rate limit scope' using errcode = '22023';
  end if;

  -- The key is built here from the caller's own uid, so a caller can only spend their own quota.
  w := to_timestamp(floor(extract(epoch from now()) / p_window_s) * p_window_s);
  k := p_scope || ':' || coalesce(app.uid()::text, 'none');

  -- Expired windows for this key are useless: drop them so the table cannot grow per user over time.
  delete from public.rate_hits where key = k and window_start < w;

  insert into public.rate_hits (key, window_start, count) values (k, w, 1)
  on conflict (key, window_start) do update set count = public.rate_hits.count + 1
  returning count into c;
  return c <= p_max;
end
$$;

revoke execute on function app.hit_rate_limit(text, int, int) from public, anon, authenticated;

-- ---------- Narrow wrapper: no arguments, quota fixed on the server ----------
create or replace function app.hit_documents_rate_limit() returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  return app.hit_rate_limit('documents', 20, 60);
end
$$;

revoke execute on function app.hit_documents_rate_limit() from public, anon;
grant execute on function app.hit_documents_rate_limit() to authenticated, service_role;

-- The trigger still runs as the caller (current_user is the real role), now through the wrapper.
create or replace function app.documents_rate_limit() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not app.hit_documents_rate_limit() then
    raise exception 'rate limit exceeded' using errcode = 'P0001';
  end if;
  return new;
end
$$;
