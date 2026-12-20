-- pgTAP: run with `supabase test db`. Everything happens in one transaction and is rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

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

-- ---------- As a signed-in user of tenant A ----------
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000000a1"}';

select is((select count(*)::int from public.documents where org_id = '00000000-0000-0000-0000-00000000000b'), 0,
  'tenant A cannot read tenant B documents');
select is((select count(*)::int from public.documents), 1, 'tenant A sees only its own documents');
select is((select count(*)::int from public.v_documents), 1, 'security_invoker view still applies RLS');
select is((select count(*)::int from public.orgs), 1, 'tenant A sees only its own org');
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

-- An empty claims string must deny, not error.
set local request.jwt.claims = '';
select is((select count(*)::int from public.documents), 0, 'empty JWT claims see nothing and do not error');

-- ---------- Structural guarantees, checked from the catalog ----------
reset role;

select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity), 0,
  'RLS is enabled on every public table');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and not c.relforcerowsecurity), 0,
  'RLS is forced on every public table');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'v'
             and not coalesce(c.reloptions @> array['security_invoker=true'], false)), 0,
  'every public view is security_invoker');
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

select * from finish();
rollback;
