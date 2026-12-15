-- Leaderboard and debate history.
--
-- 1. Each ranked result now records both players' rating change on the debate
--    (debates before this migration have none).
-- 2. get_leaderboard(): rank, username, rating and record of players with at
--    least 3 rated games. Profiles stay private; only these fields are returned.
-- 3. get_my_debate_history(): the caller's finished debates with opponent,
--    side, result and rating change, newest first, a page at a time.

alter table public.debates
  add column if not exists player1_elo_change integer,
  add column if not exists player2_elo_change integer;

-- Rate a ranked debate: apply Elo and record each player's change. Locks both
-- profiles first (in a fixed order), so two results landing at once cannot
-- overwrite each other's ratings.
create or replace function private.rate_debate(d public.debates, p_winner_id uuid, p_is_tie boolean)
returns void
language plpgsql
set search_path = ''
as $$
declare
  before1 integer;
  before2 integer;
  winner uuid := case when p_is_tie then d.player1_id else p_winner_id end;
  loser uuid;
begin
  perform 1 from public.profiles where user_id in (d.player1_id, d.player2_id)
   order by user_id for update;
  select elo_rating into before1 from public.profiles where user_id = d.player1_id;
  select elo_rating into before2 from public.profiles where user_id = d.player2_id;

  loser := case when winner = d.player1_id then d.player2_id else d.player1_id end;
  perform public.update_elo_ratings(winner, loser, p_is_tie);

  update public.debates
     set player1_elo_change = (select elo_rating from public.profiles where user_id = d.player1_id) - before1,
         player2_elo_change = (select elo_rating from public.profiles where user_id = d.player2_id) - before2
   where id = d.id;
end;
$$;

create or replace function public.forfeit_debate(p_debate_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  d public.debates;
  winner uuid;
begin
  d := private.lock_debate_for_player(p_debate_id, uid);
  if d.status not in ('waiting', 'active') then
    raise exception 'This debate has ended' using errcode = 'P0001';
  end if;
  winner := case when uid = d.player1_id then d.player2_id else d.player1_id end;

  update public.debates
     set status = 'forfeited', winner_id = winner, ended_reason = 'forfeit',
         ended_at = now(), result_processed = true, end_requested_by = null
   where id = d.id;

  if d.source = 'ranked' then
    perform private.rate_debate(d, winner, false);
  end if;
end;
$$;

create or replace function public.apply_debate_result(p_debate_id uuid, p_winner_id uuid,
                                                      p_judgment text, p_rated boolean default true)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  d public.debates;
begin
  select * into d from public.debates where id = p_debate_id for update;
  if not found or d.status <> 'finished' or coalesce(d.result_processed, false) then
    return false;
  end if;
  if p_winner_id is not null and p_winner_id not in (d.player1_id, d.player2_id) then
    raise exception 'Winner must be one of the players' using errcode = '22023';
  end if;

  update public.debates
     set winner_id = p_winner_id,
         ai_judgment = p_judgment,
         result_processed = true,
         ended_at = coalesce(ended_at, now()),
         ended_reason = case when p_rated then ended_reason else 'no_contest' end
   where id = d.id;

  if d.source = 'ranked' and p_rated then
    perform private.rate_debate(d, p_winner_id, p_winner_id is null);
  end if;
  return true;
end;
$$;

-- Minimum rated games (wins + losses + ties) to appear on the leaderboard.
create or replace function private.leaderboard_min_games()
returns integer
language sql immutable
set search_path = ''
as $$ select 3 $$;

-- The top players, plus the caller's own row when they qualify but rank lower.
-- Ties in rating share a rank.
create or replace function public.get_leaderboard(p_limit integer default 50)
returns table (
  rank bigint, username text, elo_rating integer,
  wins integer, losses integer, ties integer, games integer, is_me boolean
)
language sql stable
security definer
set search_path = ''
as $$
  with ranked as (
    select rank() over (order by p.elo_rating desc) as rank,
           p.username, p.elo_rating, p.wins, p.losses, p.ties,
           p.wins + p.losses + p.ties as games,
           p.user_id = (select private.require_user()) as is_me,
           p.created_at
      from public.profiles p
     where p.wins + p.losses + p.ties >= private.leaderboard_min_games()
  )
  select rank, username, elo_rating, wins, losses, ties, games, is_me
    from ranked
   where rank <= least(greatest(coalesce(p_limit, 50), 1), 100) or is_me
   order by rank, created_at;
$$;

-- The caller's finished debates, newest first. result is one of: win, loss,
-- tie, aborted, no_contest, pending (still being judged).
create or replace function public.get_my_debate_history(p_limit integer default 20, p_offset integer default 0)
returns table (
  id uuid, topic text, source text, my_side text, opponent_username text,
  result text, ended_reason text, my_elo_change integer, has_judgment boolean, ended_at timestamptz
)
language sql stable
security definer
set search_path = ''
as $$
  with me as (select private.require_user() as uid)
  select d.id, d.topic, d.source,
         case when d.player1_id = me.uid then d.player1_side else d.player2_side end,
         opp.username,
         case
           when d.ended_reason = 'abort' then 'aborted'
           when d.ended_reason = 'no_contest' then 'no_contest'
           when d.status = 'finished' and not coalesce(d.result_processed, false) then 'pending'
           when d.winner_id = me.uid then 'win'
           when d.winner_id is not null then 'loss'
           else 'tie'
         end,
         d.ended_reason,
         case when d.player1_id = me.uid then d.player1_elo_change else d.player2_elo_change end,
         d.ai_judgment is not null,
         coalesce(d.ended_at, d.updated_at, d.created_at)
    from me
    join public.debates d on me.uid in (d.player1_id, d.player2_id)
    left join public.profiles opp
      on opp.user_id = case when d.player1_id = me.uid then d.player2_id else d.player1_id end
   where d.status in ('finished', 'forfeited')
   order by coalesce(d.ended_at, d.updated_at, d.created_at) desc, d.id
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke execute on function public.get_leaderboard(integer), public.get_my_debate_history(integer, integer)
  from public, anon;
grant execute on function public.get_leaderboard(integer), public.get_my_debate_history(integer, integer)
  to authenticated;
