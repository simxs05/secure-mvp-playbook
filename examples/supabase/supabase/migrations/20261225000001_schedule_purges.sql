-- Schedule the clean-up instead of asking every copier to remember it (was accepted risk AR-14).
--
-- Each rate-limit hit already deletes the caller's own expired windows, but a user who never comes back
-- leaves one row behind forever. app.purge_rate_hits() is the global sweep; pg_cron now runs it daily.
-- pg_cron keeps a row for every run and never deletes them either, so a second job trims its own history.
--
-- Deliberately not wrapped in "if pg_cron is available": a database without it must fail this migration
-- loudly, not run for months without the job. On another host, replace this file with your own scheduler.
create extension if not exists pg_cron with schema pg_catalog;

-- cron.schedule with a job name replaces an existing job of that name, so re-running is safe.
select cron.schedule('purge-rate-hits', '17 3 * * *', $$select app.purge_rate_hits()$$);
select cron.schedule('purge-cron-history', '27 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
