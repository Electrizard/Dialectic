-- Messages to the owner when something needs a person (2026-12-23).
--
-- The every-minute job (auto-abort-check, _shared/alerts.ts) calls claim_alerts(), posts what it
-- returns to a private Discord channel, then calls mark_alerts_sent().
--
--   * admin_alerts   what has been sent, so nothing is sent twice. It holds IDs only.
--   * A claim that is never marked as sent (Discord was down) comes back after 5 minutes.
--   * What leaves the database is a kind, an ID and a short reason. Never usernames, emails,
--     arguments, propositions or what a player wrote in a report.

create table public.admin_alerts (
  kind text not null check (kind in ('alerts_on', 'report', 'billing', 'deletion_stuck', 'judge_failed', 'judge_delayed')),
  ref text not null,
  claimed_at timestamptz not null default now(),
  sent_at timestamptz,
  primary key (kind, ref)
);
comment on table public.admin_alerts is 'Alerts already sent to the owner (IDs only). Written by claim_alerts() and mark_alerts_sent().';

alter table public.admin_alerts enable row level security;
revoke all on table public.admin_alerts from public, anon, authenticated;
grant select, insert, update, delete on table public.admin_alerts to service_role;

create or replace function public.claim_alerts(p_limit integer default 50)
returns table (kind text, ref text, urgent boolean, info text)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  -- Two runs of the job may overlap: one claims at a time.
  perform pg_advisory_xact_lock(hashtext('claim_alerts'));

  return query
  with problems as (
    -- Sent once, when alerts are first switched on: proof that the channel works.
    select 'alerts_on' as kind, 'setup' as ref, false as urgent, null::text as info, '-infinity'::timestamptz as since

    union all
    select 'report', r.id::text,
           r.reason in ('minor_safety', 'threat', 'self_harm', 'sexual')
             or coalesce(r.categories::text ~ '(minors|self-harm|threatening)', false),
           case when r.source = 'automatic' then 'automatic: ' || coalesce(
                  (select string_agg(c, ', ') from jsonb_array_elements_text(
                     case when jsonb_typeof(r.categories) = 'array' then r.categories else '[]'::jsonb end) c), 'flagged')
                else r.reason end,
           r.created_at
      from public.reports r
     where r.status = 'open' and r.created_at > now() - interval '7 days'

    union all
    select 'billing', b.id::text, b.kind = 'dispute', b.kind, b.created_at
      from public.billing_alerts b
     where b.resolved_at is null and b.created_at > now() - interval '7 days'

    union all
    select 'deletion_stuck', d.user_id::text, false, null, d.requested_at
      from public.account_deletions d
     where d.completed_at is null and d.requested_at < now() - interval '1 day'

    union all
    -- Closed as a no contest because nobody could judge it.
    select 'judge_failed', a.debate_id::text, false, a.last_error, a.finished_at
      from public.adjudications a
     where a.status = 'failed' and a.finished_at > now() - interval '7 days'

    union all
    -- Still no verdict after 10 minutes (normally under one), whatever the cause.
    select 'judge_delayed', d.id::text, false, a.last_error, d.ended_at
      from public.debates d
      left join public.adjudications a on a.debate_id = d.id
     where d.status = 'finished' and not coalesce(d.result_processed, false)
       and d.ended_at between now() - interval '7 days' and now() - interval '10 minutes'
  ), due as (
    select p.* from problems p
      left join public.admin_alerts s on s.kind = p.kind and s.ref = p.ref
     where (s.ref is null or (s.sent_at is null and s.claimed_at < now() - interval '5 minutes'))
       -- An outage touches every debate: one message per half hour, not one a minute.
       and (p.kind not in ('judge_failed', 'judge_delayed') or not exists (
             select 1 from public.admin_alerts x where x.kind = p.kind and x.sent_at > now() - interval '30 minutes'))
     order by p.urgent desc, p.since
     limit greatest(p_limit, 0)
  ), claimed as (
    insert into public.admin_alerts as t (kind, ref)
    select due.kind, due.ref from due
    on conflict (kind, ref) do update set claimed_at = now()
    returning t.kind, t.ref
  )
  select due.kind, due.ref, due.urgent, due.info
    from due join claimed c on c.kind = due.kind and c.ref = due.ref
   order by due.urgent desc, due.since;
end;
$$;

create or replace function public.mark_alerts_sent(p_kind text, p_refs text[])
returns void
language sql security definer
set search_path = ''
as $$
  update public.admin_alerts set sent_at = now() where kind = p_kind and ref = any (p_refs);
$$;

revoke execute on function public.claim_alerts(integer), public.mark_alerts_sent(text, text[]) from public, anon, authenticated;
grant execute on function public.claim_alerts(integer), public.mark_alerts_sent(text, text[]) to service_role;
