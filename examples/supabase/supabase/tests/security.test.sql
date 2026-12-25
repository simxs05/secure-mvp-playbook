-- pgTAP: run with `supabase test db`. Everything happens in one transaction and is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

-- Seed as the owner: two tenants, one user each.
insert into public.orgs (id, name) values
  ('00000000-0000-0000-0000-00000000000a', 'Tenant A'),
  ('00000000-0000-0000-0000-00000000000b', 'Tenant B');
insert into public.memberships (user_id, org_id) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000b');
insert into public.documents (org_id, title, created_by) values
  ('00000000-0000-0000-0000-00000000000a', 'A plan', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-00000000000b', 'B plan', '00000000-0000-0000-0000-0000000000b1');
insert into public.internal_notes (org_id, note) values ('00000000-0000-0000-0000-00000000000a', 'staff only');
-- An expired rate-limit window for user a1: the first hit in a new window must delete it.
insert into public.rate_hits (key, window_start, count)
  values ('documents:00000000-0000-0000-0000-0000000000a1', now() - interval '1 hour', 5);

-- ---------- As a signed-in user of tenant A ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';

select is((select count(*)::int from public.documents where org_id = '00000000-0000-0000-0000-00000000000b'), 0,
  'tenant A cannot read tenant B documents');
select is((select count(*)::int from public.documents), 1, 'tenant A sees only its own documents');
select is((select count(*)::int from public.v_documents), 1, 'security_invoker view still applies RLS');
select is((select count(*)::int from public.orgs), 1, 'tenant A sees only its own org');
select is((select count(*)::int from public.memberships), 1, 'a user sees only their own memberships');
select throws_ok($$ select * from public.internal_notes $$, '42501', null, 'staff-only table is not readable');
select throws_ok(
  $$ insert into public.documents (org_id, title, created_by)
     values ('00000000-0000-0000-0000-00000000000b', 'x', '00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'cannot write into another tenant');
select lives_ok(
  $$ insert into public.documents (org_id, title, created_by)
     values ('00000000-0000-0000-0000-00000000000a', 'mine', '00000000-0000-0000-0000-0000000000a1') $$,
  'can write into own tenant');
select throws_ok(
  $$ insert into public.documents (org_id, title, created_by)
     values ('00000000-0000-0000-0000-00000000000a', 'spoof', '00000000-0000-0000-0000-0000000000b1') $$,
  '42501', null, 'cannot spoof another author');

-- Database-level rate limit: 20 inserts per minute per user (1 already used above).
select lives_ok(
  $$ insert into public.documents (org_id, title, created_by)
     select '00000000-0000-0000-0000-00000000000a', 'bulk', '00000000-0000-0000-0000-0000000000a1'
     from generate_series(1, 19) $$,
  'inserts up to the limit succeed');
select throws_ok(
  $$ insert into public.documents (org_id, title, created_by)
     values ('00000000-0000-0000-0000-00000000000a', 'one too many', '00000000-0000-0000-0000-0000000000a1') $$,
  'P0001', 'rate limit exceeded', 'database-level rate limit holds even if the API is bypassed');

-- The generic rate-limit function takes caller-chosen arguments: browser roles must not reach it.
select throws_ok($$ select app.hit_rate_limit('documents', 1000000, 0) $$, '42501', null,
  'authenticated cannot call the generic rate-limit function');
select throws_ok($$ select app.hit_rate_limit('attacker_scope_' || g, 1, 60) from generate_series(1, 3) g $$, '42501', null,
  'authenticated cannot mint rate-limit rows under arbitrary scopes');

-- An empty claims string must deny, not error.
set local request.jwt.claims = '';
select is((select count(*)::int from public.documents), 0, 'empty JWT claims see nothing and do not error');

-- ---------- Structural guarantees, checked from the catalog ----------
reset role;

select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname in ('public', 'app') and c.relkind in ('r', 'p') and not c.relrowsecurity), 0,
  'RLS is enabled on every table in public and app');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname in ('public', 'app') and c.relkind in ('r', 'p') and not c.relforcerowsecurity), 0,
  'RLS is forced on every table in public and app');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'v'
             and not coalesce(c.reloptions @> array['security_invoker=true'], false)), 0,
  'every public view is security_invoker');
select is((select array_agg(t order by t) from unnest(array['app.rate_limit_scopes', 'public.audit_log', 'public.internal_notes', 'public.rate_hits']) t
           where not exists (select 1 from pg_policy p where p.polrelid = t::regclass and not p.polpermissive and p.polcmd = '*'
             and pg_get_expr(p.polqual, p.polrelid) = 'false' and pg_get_expr(p.polwithcheck, p.polrelid) = 'false'
             and p.polroles @> array['anon'::regrole::oid, 'authenticated'::regrole::oid])), null,
  'staff-only tables keep their restrictive deny-all policy');
select ok(not has_table_privilege('anon', 'public.documents', 'select'), 'anon cannot read documents');
select ok(not has_table_privilege('authenticated', 'public.documents', 'truncate'), 'authenticated cannot TRUNCATE (it bypasses RLS)');
select ok(not has_function_privilege('anon', 'app.is_member(uuid)', 'execute'), 'anon cannot execute helper functions');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'app') and p.prosecdef
             and not exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) cfg where cfg like 'search_path=%')), 0,
  'every SECURITY DEFINER function pins search_path');
select ok((select count(*) from public.audit_log where action = 'document.created') >= 20, 'every insert is audited');
select ok(not exists (select 1 from public.rate_hits where key like '%00000000-0000-0000-0000-0000000000b1%'),
  'a user can only consume their own rate-limit quota');
select ok(not has_function_privilege('authenticated', 'app.purge_rate_hits(interval)', 'execute'), 'only the server can purge rate-limit data');
select ok(not has_function_privilege('authenticated', 'app.hit_rate_limit(text,int,int)', 'execute')
  and not has_function_privilege('anon', 'app.hit_rate_limit(text,int,int)', 'execute'),
  'only the owner can execute the generic rate-limit function');
select ok(has_function_privilege('authenticated', 'app.hit_documents_rate_limit()', 'execute')
  and not has_function_privilege('anon', 'app.hit_documents_rate_limit()', 'execute'),
  'authenticated reaches the rate limit only through the argument-free documents wrapper');

-- Argument validation (as the owner, who can still call the generic function).
select throws_ok($$ select app.hit_rate_limit('documents', 20, 0) $$, '22023', null, 'rate limit rejects a zero window');
select throws_ok($$ select app.hit_rate_limit('documents', 20, -60) $$, '22023', null, 'rate limit rejects a negative window');
select throws_ok($$ select app.hit_rate_limit('documents', 20, 86401) $$, '22023', null, 'rate limit rejects a window longer than a day');
select throws_ok($$ select app.hit_rate_limit('documents', 0, 60) $$, '22023', null, 'rate limit rejects a non-positive max');
select throws_ok($$ select app.hit_rate_limit('documents', 100001, 60) $$, '22023', null, 'rate limit rejects an oversized max');
select throws_ok($$ select app.hit_rate_limit('not_a_scope', 20, 60) $$, '22023', 'unknown rate limit scope', 'rate limit rejects a scope outside the server allow-list');
select throws_ok($$ select app.hit_rate_limit(null, 20, 60) $$, '22023', null, 'rate limit rejects a null scope');
select ok(not exists (select 1 from public.rate_hits where key not like 'documents:%'), 'rejected rate-limit calls create no rows');
select ok(not exists (select 1 from public.rate_hits
                      where key = 'documents:00000000-0000-0000-0000-0000000000a1' and window_start < now() - interval '30 minutes')
  and exists (select 1 from public.rate_hits where key = 'documents:00000000-0000-0000-0000-0000000000a1'),
  'a new rate-limit window deletes the caller''s expired windows');


-- ---------- Grants audit: data-driven, so a future table, column, sequence or function is covered too ----------
-- Each check returns the list of offenders, so a failure names exactly what to fix.

-- anon (and PUBLIC, which every role inherits) gets nothing on any relation.
select is((
  select coalesce(array_agg(x order by x), '{}') from (
    select format('%I.%I:%s', n.nspname, c.relname, a.privilege_type) x
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(c.relacl) a
    where n.nspname in ('public', 'app') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
      and a.grantee = any (array['anon'::regrole::oid, 0::oid])) s),
  '{}'::text[], 'anon and PUBLIC hold no privileges on any table, view or sequence');

select is((
  select coalesce(array_agg(x order by x), '{}') from (
    select format('%I.%I.%I:%s', n.nspname, c.relname, att.attname, a.privilege_type) x
    from pg_attribute att join pg_class c on c.oid = att.attrelid join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(att.attacl) a
    where n.nspname in ('public', 'app') and att.attnum > 0 and not att.attisdropped
      and a.grantee = any (array['anon'::regrole::oid, 0::oid])) s),
  '{}'::text[], 'anon and PUBLIC hold no column privileges');

-- authenticated gets exactly the allow-list from the migration, nothing more.
select is((
  select coalesce(array_agg(x order by x), '{}') from (
    select format('%I.%I:%s', n.nspname, c.relname, a.privilege_type) x
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(c.relacl) a
    where n.nspname in ('public', 'app') and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
      and a.grantee = 'authenticated'::regrole) s
  where x <> all (array['public.orgs:SELECT', 'public.memberships:SELECT', 'public.documents:SELECT', 'public.v_documents:SELECT'])),
  '{}'::text[], 'authenticated holds only the intended table privileges');

select is((
  select coalesce(array_agg(x order by x), '{}') from (
    select format('%I.%I.%I:%s', n.nspname, c.relname, att.attname, a.privilege_type) x
    from pg_attribute att join pg_class c on c.oid = att.attrelid join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(att.attacl) a
    where n.nspname in ('public', 'app') and att.attnum > 0 and not att.attisdropped
      and a.grantee = 'authenticated'::regrole) s
  where x <> all (array['public.documents.org_id:INSERT', 'public.documents.title:INSERT',
                        'public.documents.body:INSERT', 'public.documents.created_by:INSERT'])),
  '{}'::text[], 'authenticated holds only the intended column privileges');

select ok(not has_schema_privilege('anon', 'app', 'usage'), 'anon cannot even see the app schema');

-- EXECUTE: anon may call nothing (empty allow-list); authenticated only the helpers policies and triggers need.
select is((
  select coalesce(array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text), '{}')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'app') and has_function_privilege('anon', p.oid, 'execute')),
  '{}'::text[], 'anon can execute no function in public or app');

select is((
  select coalesce(array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text), '{}')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'app') and has_function_privilege('authenticated', p.oid, 'execute')
    and p.oid <> all (array['app.uid()'::regprocedure::oid, 'app.is_member(uuid)'::regprocedure::oid,
                            'app.hit_documents_rate_limit()'::regprocedure::oid])),
  '{}'::text[], 'authenticated can execute only the allow-listed functions');

-- A pinned search_path must also be a safe one: never a schema a caller can create objects in.
select is((
  select coalesce(array_agg(p.oid::regprocedure::text order by p.oid::regprocedure::text), '{}')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'app') and p.prosecdef
    and exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) cfg
                where cfg like 'search_path=%' and (cfg like '%public%' or cfg like '%$user%' or cfg like '%pg_temp%'))),
  '{}'::text[], 'no SECURITY DEFINER function puts public, $user or pg_temp on its search_path');

-- Objects created by later migrations start with no browser access: default privileges grant nothing.
select is((
  select coalesce(array_agg(x order by x), '{}') from (
    select distinct format('%s:%s:%s', coalesce(n.nspname, '(all schemas)'), d.defaclobjtype, a.grantee::regrole) x
    from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
    cross join lateral aclexplode(d.defaclacl) a
    where d.defaclrole = (select relowner from pg_class where oid = 'public.documents'::regclass)
      and (n.nspname is null or n.nspname in ('public', 'app'))
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole)) s),
  '{}'::text[], 'default privileges give anon and authenticated nothing on future objects');

-- ---------- Scheduled clean-up ----------
select is((select count(*)::int from cron.job where jobname = 'purge-rate-hits' and active and command = 'select app.purge_rate_hits()'), 1,
  'the global rate-limit purge is scheduled');
select is((select count(*)::int from cron.job where jobname = 'purge-cron-history' and active
             and command like 'delete from cron.job_run_details where end_time < now() - interval%'), 1,
  'the scheduler''s own run history is trimmed');
insert into public.rate_hits (key, window_start, count) values
  ('documents:gone-user', now() - interval '2 days', 1), ('documents:active-user', now(), 1);
select app.purge_rate_hits();
select ok(not exists (select 1 from public.rate_hits where key = 'documents:gone-user'), 'the purge deletes windows of users who never came back');
select ok(exists (select 1 from public.rate_hits where key = 'documents:active-user'), 'the purge keeps current windows');
select ok(not has_table_privilege('authenticated', 'cron.job', 'insert') and not has_table_privilege('anon', 'cron.job', 'insert'),
  'browser roles cannot add scheduled jobs directly');
select ok(not has_schema_privilege('authenticated', 'cron', 'usage') and not has_schema_privilege('anon', 'cron', 'usage'),
  'browser roles cannot reach the scheduler schema');
select * from finish();
rollback;
