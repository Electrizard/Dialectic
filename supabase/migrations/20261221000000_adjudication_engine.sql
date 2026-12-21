-- The adjudication engine's records (2026-12-21).
--
-- A verdict players can read still goes in debates.ai_judgment, through
-- apply_debate_result (exactly once, with Elo). This migration adds what they
-- can't read, because every column of a debate is visible to both players:
--   * adjudications       one row per judged debate: how it was routed and why;
--   * adjudication_calls  one row per AI request: model, tokens, cost, latency;
--   * release_debate_judging()  hands a debate over to a fresh run when a
--     function runs short of time, without using up a judging attempt;
--   * admin_judge_report()      cost, escalation, disagreement and latency.
-- The debate-related text in these records is deleted after 90 days, or at once
-- when an argument, proposition or verdict is redacted; the numbers stay.

create table public.adjudications (
  -- no foreign keys to players: the engine only knows A (player 1) and B (player 2)
  debate_id uuid primary key references public.debates (id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'final', 'failed')),
  route text check (route in ('agreement', 'reviewed', 'insufficient_material', 'technical_failure')),
  escalation_reasons text[] not null default '{}',
  winner text check (winner in ('A', 'B', 'draw')),
  margin smallint check (margin between 0 and 4),
  -- what each judge concluded: winner and margin only
  trace jsonb,
  prompt_version text,
  rubric_version text,
  policy_version text,
  motion_version text,
  continuations smallint not null default 0,
  last_error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table public.adjudication_calls (
  id bigint generated always as identity primary key,
  debate_id uuid not null references public.debates (id) on delete cascade,
  role text not null check (role in ('primary', 'independent', 'chief')),
  model text not null,
  effort text not null,
  prompt_version text not null,
  valid boolean not null,
  output jsonb,
  problems jsonb,
  input_tokens integer,
  cached_tokens integer,
  output_tokens integer,
  reasoning_tokens integer,
  -- null when unknown (a timeout, or a model without a listed price)
  cost_usd numeric(12, 8),
  latency_ms integer not null,
  error text,
  created_at timestamptz not null default now()
);
create index adjudication_calls_debate_idx on public.adjudication_calls (debate_id, id);
create index adjudication_calls_created_idx on public.adjudication_calls (created_at);

alter table public.adjudications enable row level security;
alter table public.adjudication_calls enable row level security;
revoke all on table public.adjudications, public.adjudication_calls from public, anon, authenticated;
grant select, insert, update, delete on table public.adjudications, public.adjudication_calls to service_role;

-- ------------------------------------------------------------ continuing a run

-- Give up the claim so another run can start now, and don't count this one as an
-- attempt. At most 3 times per debate: after that it returns false and the run
-- must be treated as failed, so nothing can loop.
create or replace function public.release_debate_judging(p_debate_id uuid)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.adjudications set continuations = continuations + 1
   where debate_id = p_debate_id and status = 'running' and continuations < 3;
  if not found then
    return false;
  end if;
  update public.debates
     set judging_started_at = null, judging_attempts = greatest(judging_attempts - 1, 0)
   where id = p_debate_id and status = 'finished' and not coalesce(result_processed, false);
  return found;
end;
$$;

-- ------------------------------------------------------------ keeping less

create or replace function private.forget_adjudication_text(p_debate_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.adjudication_calls set output = null, problems = null
   where debate_id = p_debate_id and (output is not null or problems is not null);
$$;

create or replace function private.on_debate_text_redacted()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'debate_messages' then
    perform private.forget_adjudication_text(new.debate_id);
  else
    perform private.forget_adjudication_text(new.id);
  end if;
  return null;
end;
$$;

create trigger debate_messages_forget_adjudication
  after update of message on public.debate_messages
  for each row when (new.message is distinct from old.message)
  execute function private.on_debate_text_redacted();
create trigger debates_forget_adjudication
  after update of topic on public.debates
  for each row when (new.topic is distinct from old.topic)
  execute function private.on_debate_text_redacted();

-- As before, plus the internal copy.
create or replace function public.admin_replace_in_judgment(p_debate_id uuid, p_find text, p_replace text default '[Removed]')
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  n integer;
begin
  update public.debates set ai_judgment = replace(ai_judgment, p_find, coalesce(p_replace, '[Removed]'))
   where id = p_debate_id and ai_judgment like '%' || p_find || '%';
  get diagnostics n = row_count;
  perform private.forget_adjudication_text(p_debate_id);
  return n;
end;
$$;

select cron.schedule(
  'forget-old-adjudication-text',
  '41 3 * * *',  -- daily at 03:41 UTC
  $$update public.adjudication_calls set output = null, problems = null
     where created_at < now() - interval '90 days' and (output is not null or problems is not null)$$
);

-- ------------------------------------------------------------ the report

-- What judging costs and how often the chief is needed, over the last p_days.
create or replace function public.admin_judge_report(p_days integer default 30)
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
    select a.debate_id, coalesce(sum(c.cost_usd), 0) as cost,
           extract(epoch from a.finished_at - a.started_at) as seconds
      from a left join c using (debate_id) group by a.debate_id, a.finished_at, a.started_at
  ),
  judged as (select * from a where route in ('agreement', 'reviewed'))
  select jsonb_build_object(
    'days', (select days from span),
    'debates', (select count(*) from a),
    'by_route', (select coalesce(jsonb_object_agg(route, n), '{}') from (select route, count(*) n from a group by route) r),
    'escalation_rate', (select round(avg((route = 'reviewed')::int), 4) from judged),
    'escalation_reasons', (select coalesce(jsonb_object_agg(reason, n), '{}')
                             from (select reason, count(*) n from a, unnest(a.escalation_reasons) reason group by reason) r),
    'winner_disagreement_rate', (select round(avg((trace #>> '{primary,winner}' is distinct from trace #>> '{independent,winner}')::int), 4)
                                   from judged where trace -> 'primary' <> 'null' and trace -> 'independent' <> 'null'),
    -- of the disputes, how often the chief kept the primary's winner
    'chief_kept_primary_rate', (select round(avg((trace #>> '{primary,winner}' is not distinct from trace #>> '{chief,winner}')::int), 4)
                                  from judged where route = 'reviewed' and trace -> 'primary' <> 'null'),
    'draw_rate', (select round(avg((winner = 'draw')::int), 4) from judged),
    'player1_win_rate', (select round(avg((winner = 'A')::int), 4) from judged where winner <> 'draw'),
    'cost_usd', jsonb_build_object(
      'total', (select sum(cost) from per_debate),
      'average', (select round(avg(cost), 6) from per_debate),
      'highest', (select max(cost) from per_debate),
      'projected_month', (select round(sum(cost) / (select days from span) * 30, 4) from per_debate)),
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

revoke execute on function private.forget_adjudication_text(uuid), private.on_debate_text_redacted() from public, anon, authenticated;
revoke execute on function public.release_debate_judging(uuid), public.admin_judge_report(integer) from public, anon, authenticated;
grant execute on function public.release_debate_judging(uuid), public.admin_judge_report(integer) to service_role;
