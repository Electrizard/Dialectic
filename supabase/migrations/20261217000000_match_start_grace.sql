-- A grace period before a new debate's first clock starts (2026-12-16).
--
-- The app shows a short "opponent found" sequence before the debate room opens.
-- Until now a new debate's turn_started_at was its creation time, so the first
-- speaker's clock ran during that sequence (and during the second player's
-- matchmaking latency). New debates now start their first turn a few seconds
-- after creation; until then the clocks hold and arguments are refused.
--
-- * private.match_start_grace(): the one constant.
-- * A BEFORE INSERT trigger on debates sets turn_started_at = now() + grace for
--   every new active debate starting now (ranked from try_match/join_queue, custom from
--   join_custom_game), so those functions stay unchanged.
-- * private.current_player_seconds_left() counts no time before turn_started_at.
-- * submit_turn refuses an argument sent before the start (1 s of tolerance for
--   clock differences).
-- * public.server_now() lets the app estimate its offset from the server clock,
--   so both players' screens follow the same start.

create or replace function private.match_start_grace()
returns interval
language sql immutable
set search_path = ''
as $$ select interval '8 seconds' $$;

create or replace function private.debates_start_after_grace()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Only a debate starting now (as every RPC inserts it); an explicit earlier time is kept.
  if new.status = 'active' and (new.turn_started_at is null or new.turn_started_at >= now()) then
    new.turn_started_at := now() + private.match_start_grace();
  end if;
  return new;
end;
$$;

drop trigger if exists debates_start_after_grace on public.debates;
create trigger debates_start_after_grace
  before insert on public.debates
  for each row execute function private.debates_start_after_grace();

-- Seconds left on the clock of whoever's turn it is, by the server clock.
-- Time before turn_started_at (the grace period) is not counted.
create or replace function private.current_player_seconds_left(d public.debates)
returns integer
language sql stable
set search_path = ''
as $$
  select (case when d.current_turn = d.player1_id then d.player1_time_remaining
               else d.player2_time_remaining end)
         - greatest(0, floor(extract(epoch from now() - coalesce(d.turn_started_at, d.started_at, now())))::integer);
$$;

-- Same as 20261215000100_secure_game_actions.sql, plus the start check.
create or replace function public.submit_turn(p_debate_id uuid, p_message text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  d public.debates;
  msg text := btrim(p_message);
  left_s integer;
  turn integer;
begin
  if msg is null or msg = '' then
    raise exception 'Your argument is empty' using errcode = '22023';
  end if;
  if char_length(msg) > 2000 then
    raise exception 'Your argument is too long (2000 characters maximum)' using errcode = '22023';
  end if;

  d := private.lock_debate_for_player(p_debate_id, uid);
  if d.status <> 'active' then
    raise exception 'This debate has ended' using errcode = 'P0001';
  end if;
  if d.current_turn is distinct from uid then
    raise exception 'It is not your turn' using errcode = 'P0001';
  end if;
  if d.turn_started_at > now() + interval '1 second' then
    raise exception 'The debate has not started yet' using errcode = 'P0001';
  end if;

  left_s := private.current_player_seconds_left(d);
  -- 3 seconds of grace for network latency.
  if left_s < -3 then
    perform private.finish_on_timeout(d.id);
    return jsonb_build_object('status', 'timeout');
  end if;

  select coalesce(max(turn_number), 0) + 1 into turn
    from public.debate_messages where debate_id = d.id;

  insert into public.debate_messages (debate_id, user_id, message, turn_number)
  values (d.id, uid, msg, turn);

  update public.debates
     set current_turn = case when uid = player1_id then player2_id else player1_id end,
         turn_started_at = now(),
         end_requested_by = null,
         player1_time_remaining = case when uid = player1_id then greatest(left_s, 0) else player1_time_remaining end,
         player2_time_remaining = case when uid = player2_id then greatest(left_s, 0) else player2_time_remaining end
   where id = d.id;

  return jsonb_build_object('status', 'ok', 'turn_number', turn);
end;
$$;

-- The server's clock, for the app to line up the start of a debate.
create or replace function public.server_now()
returns timestamptz
language sql stable
set search_path = ''
as $$ select now() $$;

revoke execute on function private.match_start_grace(), private.debates_start_after_grace(),
  private.current_player_seconds_left(public.debates) from public, anon, authenticated;
revoke execute on function public.server_now() from public, anon;
grant execute on function public.server_now() to authenticated;
revoke execute on function public.submit_turn(uuid, text) from public, anon;
grant execute on function public.submit_turn(uuid, text) to authenticated;
