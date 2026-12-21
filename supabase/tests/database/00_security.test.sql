-- Security regression tests: what anonymous and signed-in clients must NOT be able
-- to do through the public API. Runs inside one transaction and rolls back, so no
-- fixture data is left behind. Run locally with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(25);

-- Fixtures: two players with a ranked debate between them.
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@test.local', '{"username":"alice","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@test.local',   '{"username":"bob","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}',   'authenticated', 'authenticated'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@test.local', '{"username":"carol","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated');

insert into public.debates (id, topic, player1_id, player2_id, player1_side, player2_side,
                            current_turn, status, source, started_at, turn_started_at)
values ('d0000000-0000-0000-0000-00000000000d', 'Fixture topic',
        'a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b',
        'affirm', 'negate', 'a0000000-0000-0000-0000-00000000000a', 'active', 'ranked', now(), now());

insert into public.custom_games (creator_id, topic, creator_side, time_limit, invite_link)
values ('c0000000-0000-0000-0000-00000000000c', 'Carol''s private topic', 'any', 300, 'carol-secret-invite');

-- Every SECURITY DEFINER function in public must pin its search_path.
select is(
  (select count(*)::int from pg_proc
    where pronamespace = 'public'::regnamespace and prosecdef
      and not coalesce('search_path=""' = any(proconfig), false)),
  0, 'all SECURITY DEFINER functions in public pin an empty search_path');

-- ---------------------------------------------------------------- anonymous
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;

select throws_ok($$ select public.update_elo_ratings('a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b', false) $$,
  '42501', null, 'anon cannot call update_elo_ratings');
select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon cannot read profiles');
select throws_ok($$ select * from public.debates $$, '42501', null, 'anon cannot read debates');
select throws_ok($$ select * from public.custom_games $$, '42501', null, 'anon cannot list custom games');
select throws_ok($$ insert into public.matchmaking_queue (user_id, elo_rating) values ('a0000000-0000-0000-0000-00000000000a', 9999) $$,
  '42501', null, 'anon cannot write to the queue');

reset role;

-- ---------------------------------------------------------------- signed in as alice
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-00000000000a', true);
set local role authenticated;

select throws_ok($$ select public.update_elo_ratings('a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b', false) $$,
  '42501', null, 'user cannot call update_elo_ratings');
select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('increment_debate_counts', 'reset_daily_debates', 'check_and_reset_daily_debates')
      and has_function_privilege('authenticated', p.oid, 'execute')),
  0, 'user cannot call the daily-count functions');

-- Profile: no direct writes (premium, Elo and stats are server-managed).
select throws_ok($$ update public.profiles set is_premium = true where user_id = auth.uid() $$,
  '42501', null, 'user cannot grant themselves premium');
select throws_ok($$ update public.profiles set elo_rating = 3000 where user_id = auth.uid() $$,
  '42501', null, 'user cannot set their own Elo');
select throws_ok($$ insert into public.profiles (user_id, username) values (auth.uid(), 'dupe') $$,
  '42501', null, 'user cannot insert profiles');

-- Debates: no direct writes; only the server RPCs change game state.
select throws_ok($$ update public.debates set winner_id = auth.uid(), status = 'finished'
                    where id = 'd0000000-0000-0000-0000-00000000000d' $$,
  '42501', null, 'player cannot declare themselves the winner');
select throws_ok($$ insert into public.debates (topic, player1_id, player2_id, status, winner_id)
                    values ('fake', auth.uid(), 'c0000000-0000-0000-0000-00000000000c', 'finished', auth.uid()) $$,
  '42501', null, 'user cannot fabricate a debate');
select throws_ok($$ insert into public.debate_messages (debate_id, user_id, message, turn_number)
                    values ('d0000000-0000-0000-0000-00000000000d', auth.uid(), 'sneaky', 99) $$,
  '42501', null, 'player cannot insert messages directly');

-- Queue: no direct writes (join through join_queue, which enforces limits).
select throws_ok($$ insert into public.matchmaking_queue (user_id, elo_rating) values (auth.uid(), 9999) $$,
  '42501', null, 'user cannot write to the queue directly');

-- Custom games: other people's invites are not listable.
select is((select count(*)::int from public.custom_games), 0, 'user cannot list other people''s custom games');
select throws_ok($$ update public.custom_games set status = 'cancelled' $$,
  '42501', null, 'user cannot update custom games directly');

-- Server-only RPCs are not callable by users.
select throws_ok($$ select public.apply_debate_result('d0000000-0000-0000-0000-00000000000d', auth.uid(), '{}', true) $$,
  '42501', null, 'user cannot apply a debate result');
select throws_ok($$ select public.claim_debate_judging('d0000000-0000-0000-0000-00000000000d') $$,
  '42501', null, 'user cannot claim judging');
select throws_ok($$ select public.expire_timed_out_debates() $$,
  '42501', null, 'user cannot run the timeout sweeper');

-- Reads still work where intended.
select is((select count(*)::int from public.debates), 1, 'player can read their own debate');
select is((select count(*)::int from public.profiles), 2, 'player can read own and opponent profile');

reset role;

-- carol is not in the debate
select set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-00000000000c","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-00000000000c', true);
set local role authenticated;

select is((select count(*)::int from public.debates), 0, 'non-participant cannot read the debate');
select is((select count(*)::int from public.debate_messages), 0, 'non-participant cannot read messages');
select throws_ok($$ select public.forfeit_debate('d0000000-0000-0000-0000-00000000000d') $$,
  'P0002', null, 'non-participant cannot forfeit someone else''s debate');

reset role;
select * from finish();
rollback;
