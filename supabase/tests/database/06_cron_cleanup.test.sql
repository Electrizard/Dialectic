begin;
select plan(3);

select is(
  (select count(*)::int from cron.job where jobname = 'cleanup-cron-run-details' and active),
  1, 'the daily cron log cleanup job is scheduled');

select is(
  (select schedule from cron.job where jobname = 'cleanup-cron-run-details'),
  '17 3 * * *', 'it runs once a day');

-- Run the job's own command against an old and a recent log row.
insert into cron.job_run_details (jobid, runid, job_pid, database, username, command, status, return_message, start_time, end_time)
values (0, -1, 0, 'postgres', 'postgres', 'old', 'succeeded', '', now() - interval '8 days', now() - interval '8 days'),
       (0, -2, 0, 'postgres', 'postgres', 'new', 'succeeded', '', now() - interval '1 day', now() - interval '1 day');
do $$ begin execute (select command from cron.job where jobname = 'cleanup-cron-run-details'); end $$;
select is(
  (select array_agg(command order by runid) from cron.job_run_details where runid in (-1, -2)),
  array['new']::text[], 'it deletes rows older than a week and keeps recent ones');

select * from finish();
rollback;
