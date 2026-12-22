-- What the waiting page may show while a debate is judged, and where the time went (2026-12-21).
--
--   * debates.judging_stage   what the judge is really doing now. Both players can read
--     every column of their debate, so it says nothing about who is ahead:
--       reviewing   the two first judges are reading
--       resolving   they differed and a third judge is deciding
--       preparing   the verdict is settled and being checked and saved
--     Null when nobody is judging (also after a failed attempt).
--   * set_judging_stage()     only ai-judge calls it, only while it holds the debate.
--   * adjudications.timings, schema_version   measured milliseconds per step, for audits.
--   * admin_judge_report()    also says where the time goes.

alter table public.debates
  add column judging_stage text check (judging_stage in ('reviewing', 'resolving', 'preparing'));

alter table public.adjudications
  add column timings jsonb,
  add column schema_version text;

-- p_attempt: a run that lost its claim can't speak for the one that has it now.
create or replace function public.set_judging_stage(p_debate_id uuid, p_attempt integer, p_stage text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.debates set judging_stage = p_stage
   where id = p_debate_id and status = 'finished' and not coalesce(result_processed, false)
     and judging_started_at is not null and judging_attempts = p_attempt
     and judging_stage is distinct from p_stage;
  return found;
end;
$$;
revoke execute on function public.set_judging_stage(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.set_judging_stage(uuid, integer, text) to service_role;

-- The report, with the steps added: median milliseconds of each, over runs that recorded them.
alter function public.admin_judge_report(integer) rename to judge_report_base;
alter function public.judge_report_base(integer) set schema private;
create or replace function public.admin_judge_report(p_days integer default 30)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select private.judge_report_base(p_days) || jsonb_build_object('median_ms_by_step', (
    select coalesce(jsonb_object_agg(route, steps), '{}') from (
      select route, jsonb_object_agg(step, median) as steps from (
        select a.route, t.key as step, round(percentile_cont(0.5) within group (order by t.value::numeric)) as median
          from public.adjudications a, jsonb_each_text(a.timings) t
         where a.started_at > now() - make_interval(days => greatest(coalesce(p_days, 30), 1))
           and a.status <> 'running' and a.route in ('agreement', 'reviewed')
         group by a.route, t.key) m
       group by route) r));
$$;
revoke execute on function private.judge_report_base(integer) from public, anon, authenticated;
revoke execute on function public.admin_judge_report(integer) from public, anon, authenticated;
grant execute on function public.admin_judge_report(integer) to service_role;
