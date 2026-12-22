-- Several verdicts can be recorded at the same moment for the same player: debates that ended
-- close together, or a backlog after an outage. Setting winner_id takes a shared key lock on the
-- winner's profile (the foreign key), and rate_debate then asked for FOR UPDATE, which conflicts
-- with the other transaction's shared lock: both waited, and Postgres cancelled one with
-- "deadlock detected". The verdict was retried later, but five in a row would have closed a
-- judged debate as a no contest.
--
-- FOR NO KEY UPDATE still lets one rating change through at a time, and doesn't conflict with
-- foreign keys. Everything else is unchanged.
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
   order by user_id for no key update;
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
