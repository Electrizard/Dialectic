-- pg_cron logs every run of every job in cron.job_run_details and never clears it.
-- The every-minute auto-abort-check job had filled it to ~667k rows (~476 MB, 92% of
-- the database) by 2026-12-17. Keep one week of history, cleared once a day.

create extension if not exists pg_cron with schema pg_catalog;

-- cron.schedule with a job name replaces an existing job of that name, so this is safe to rerun.
select cron.schedule(
  'cleanup-cron-run-details',
  '17 3 * * *',  -- daily at 03:17 UTC, off the hour
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
