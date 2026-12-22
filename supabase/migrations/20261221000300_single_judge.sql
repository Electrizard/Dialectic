-- One judge decides each debate (2026-12-21, the owner's decision after the independent benchmark).
--
--   * adjudications.route     gains 'single': one judge decided. 'agreement' and 'reviewed' stay,
--     for debates judged by a panel (earlier ones, or with the function secret JUDGE_MODE=panel).
--   * admin_judge_report()    counts single verdicts in the draw rate, win rate and step times. The
--     escalation and disagreement figures are about panels only, and null when there were none.
--     New: cost_usd_by_route, so the two ways of judging can be compared.
-- Rows already saved keep their route and stay in the report.

alter table public.adjudications drop constraint adjudications_route_check;
alter table public.adjudications add constraint adjudications_route_check
  check (route in ('single', 'agreement', 'reviewed', 'insufficient_material', 'technical_failure'));

create or replace function private.judge_report_base(p_days integer default 30)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with span as (select greatest(coalesce(p_days, 30), 1) as days),
  a as (
    select x.* from public.adjudications x, span
     where x.started_at > now() - make_interval(days => span.days) and x.status <> 'running'
  ),
  c as (select k.* from public.adjudication_calls k join a using (debate_id)),
  per_debate as (
    select a.debate_id, a.route, coalesce(sum(c.cost_usd), 0) as cost,
           extract(epoch from a.finished_at - a.started_at) as seconds
      from a left join c using (debate_id) group by a.debate_id, a.route, a.finished_at, a.started_at
  ),
  judged as (select * from a where route in ('single', 'agreement', 'reviewed')),
  panel as (select * from judged where route <> 'single')
  select jsonb_build_object(
    'days', (select days from span),
    'debates', (select count(*) from a),
    'by_route', (select coalesce(jsonb_object_agg(route, n), '{}') from (select route, count(*) n from a group by route) r),
    'escalation_rate', (select round(avg((route = 'reviewed')::int), 4) from panel),
    'escalation_reasons', (select coalesce(jsonb_object_agg(reason, n), '{}')
                             from (select reason, count(*) n from a, unnest(a.escalation_reasons) reason group by reason) r),
    'winner_disagreement_rate', (select round(avg((trace #>> '{primary,winner}' is distinct from trace #>> '{independent,winner}')::int), 4)
                                   from panel where trace -> 'primary' <> 'null' and trace -> 'independent' <> 'null'),
    -- of the disputes, how often the chief kept the primary's winner
    'chief_kept_primary_rate', (select round(avg((trace #>> '{primary,winner}' is not distinct from trace #>> '{chief,winner}')::int), 4)
                                  from panel where route = 'reviewed' and trace -> 'primary' <> 'null'),
    'draw_rate', (select round(avg((winner = 'draw')::int), 4) from judged),
    'player1_win_rate', (select round(avg((winner = 'A')::int), 4) from judged where winner <> 'draw'),
    'cost_usd', jsonb_build_object(
      'total', (select sum(cost) from per_debate),
      'average', (select round(avg(cost), 6) from per_debate),
      'highest', (select max(cost) from per_debate),
      'projected_month', (select round(sum(cost) / (select days from span) * 30, 4) from per_debate)),
    'cost_usd_by_route', (select coalesce(jsonb_object_agg(route, s), '{}') from (
        select route, jsonb_build_object('debates', count(*), 'average', round(avg(cost), 6), 'total', sum(cost)) s
          from per_debate where route is not null group by route) r),
    'seconds', (select jsonb_build_object(
        'median', percentile_cont(0.5) within group (order by seconds),
        'p95', percentile_cont(0.95) within group (order by seconds)) from per_debate),
    'calls', (select coalesce(jsonb_object_agg(role || ' ' || model, s), '{}') from (
        select role, model, jsonb_build_object(
          'calls', count(*), 'invalid', count(*) filter (where not valid and error is null), 'errors', count(*) filter (where error is not null),
          'cost_unknown', count(*) filter (where cost_usd is null),
          'input', sum(input_tokens), 'cached', sum(cached_tokens), 'output', sum(output_tokens), 'reasoning', sum(reasoning_tokens),
          'cost_usd', sum(cost_usd), 'average_ms', round(avg(latency_ms))) s
          from c group by role, model) r)
  );
$$;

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
           and a.status <> 'running' and a.route in ('single', 'agreement', 'reviewed')
         group by a.route, t.key) m
       group by route) r));
$$;
