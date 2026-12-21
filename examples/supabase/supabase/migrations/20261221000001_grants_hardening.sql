-- Close the gaps that table-level revokes leave open (checked by the catalog tests in tests/security.test.sql).

-- Sequences are not tables: `revoke all on all tables` does not touch them, and hosted Postgres templates
-- may grant browser roles privileges on new sequences (for example audit_log's identity sequence).
revoke all on all sequences in schema public from anon, authenticated;

-- Default privileges for objects this role creates from now on: browser roles get nothing until a
-- migration grants it explicitly. Both forms are needed: a per-schema REVOKE only undoes a per-schema
-- GRANT, and a global one only undoes a global GRANT.
alter default privileges revoke all on tables from anon, authenticated;
alter default privileges revoke all on sequences from anon, authenticated;
alter default privileges revoke all on functions from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges in schema app revoke all on tables from anon, authenticated;
alter default privileges in schema app revoke all on sequences from anon, authenticated;
alter default privileges in schema app revoke all on functions from anon, authenticated;

-- One gap SQL can't close per schema: Postgres grants EXECUTE on every new function to PUBLIC through a
-- global default, and a per-schema REVOKE cannot override a global default. Revoking it globally would also
-- strip it from extension functions other roles rely on, so instead every migration that creates a function
-- must `revoke execute ... from public` itself. The test "anon can execute no function in public or app"
-- fails the build when one forgets.
