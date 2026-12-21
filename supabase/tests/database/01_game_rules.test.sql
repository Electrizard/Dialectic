-- Game-rule tests for the server RPCs. One transaction, rolled back at the end.
-- Run locally with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(65);

-- Act as a user: call as postgres, then `set local role authenticated`.
create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', uid::text, true);
$$;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@test.local', '{"username":"alice","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@test.local',   '{"username":"bob","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}',   'authenticated', 'authenticated'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@test.local', '{"username":"carol","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated'),
  ('e0000000-0000-0000-0000-00000000000e', 'erin@test.local',  '{"username":"erin","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}',  'authenticated', 'authenticated');

-- Start from an empty queue, so leftovers in a dev database cannot be matched
-- with the test players (rolled back with everything else).
delete from public.matchmaking_queue;

-- Topic queues only accept listed topics; add the fixture topics (rolled back).
insert into public.debate_topics (sort_order, category, question, proposition) values
  (1001, 'Test', 'Topic X?', 'Topic X'), (1002, 'Test', 'Topic Y?', 'Topic Y'), (1003, 'Test', 'Topic Z?', 'Topic Z');

-- Shared scratch space for values carried between role switches.
create temp table t (k text primary key, v text);
grant all on t to authenticated, service_role;

-- =====================================================================
-- Matchmaking
-- =====================================================================

-- Incompatible: same topic, both demand affirm.
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a'); set local role authenticated;
select is(public.join_queue('choose_topic', 'Topic X', 'affirm'), null, 'alice queues for Topic X (affirm), no match yet');
reset role;
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b'); set local role authenticated;
select is(public.join_queue('choose_topic', 'Topic X', 'affirm'), null, 'bob (also affirm on Topic X) is not matched with alice');
-- Different topic: still no match.
select is(public.join_queue('choose_topic', 'Topic Y', 'negate'), null, 'bob on a different topic is not matched with alice');
-- Compatible: same topic, opposite side.
select isnt(public.join_queue('choose_topic', 'Topic X', 'negate'), null, 'bob negating Topic X is matched with alice');
reset role;

select is((select count(*)::int from public.matchmaking_queue
             where user_id in ('a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b')),
          0, 'both players left the queue');
select results_eq(
  $$ select topic, player1_id, player1_side, player2_side, current_turn, status, source,
            turn_started_at is not null
       from public.debates
      where 'a0000000-0000-0000-0000-00000000000a' in (player1_id, player2_id) $$,
  $$ values ('Topic X', 'a0000000-0000-0000-0000-00000000000a'::uuid, 'affirm', 'negate',
             'a0000000-0000-0000-0000-00000000000a'::uuid, 'active', 'ranked', true) $$,
  'ranked debate honors both sides, affirm speaks first, clock starts at creation');
select results_eq(
  $$ select debates_today, total_debates, last_debate_played_at = current_date from public.profiles
      where user_id in ('a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b') $$,
  $$ values (1, 1, true), (1, 1, true) $$,
  'both daily counts incremented');

insert into t select 'debate1', id::text from public.debates
  where 'a0000000-0000-0000-0000-00000000000a' in (player1_id, player2_id);

-- In a debate already: cannot queue again; try_match returns the debate.
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a'); set local role authenticated;
select throws_ok($$ select public.join_queue('quick_play') $$, 'P0001', 'You are already in a debate',
  'cannot queue while in a debate');
select is(public.try_match()::text, (select v from t where k = 'debate1'), 'try_match returns the existing debate');
reset role;

-- Quick play pair and 'any' side on a topic.
select pg_temp.act_as('c0000000-0000-0000-0000-00000000000c'); set local role authenticated;
select is(public.join_queue('choose_topic', 'Topic Z', 'any'), null, 'carol queues Topic Z (any)');
reset role;
select pg_temp.act_as('e0000000-0000-0000-0000-00000000000e'); set local role authenticated;
select isnt(public.join_queue('quick_play'), null, 'quick play erin is matched with topic player carol');
reset role;
select results_eq(
  $$ select topic, source from public.debates where 'e0000000-0000-0000-0000-00000000000e' in (player1_id, player2_id) $$,
  $$ values ('Topic Z', 'ranked') $$, 'quick player takes the topic player''s topic');
select is(
  (select count(*)::int from public.debates
    where 'e0000000-0000-0000-0000-00000000000e' in (player1_id, player2_id)
      and player1_side <> player2_side and current_turn = case when player1_side = 'affirm' then player1_id else player2_id end),
  1, 'sides are opposite and affirm starts');
-- Close erin/carol's debate so they are free later.
update public.debates set status = 'finished', result_processed = true
 where 'e0000000-0000-0000-0000-00000000000e' in (player1_id, player2_id);

-- Daily limit: 5 debates today and not premium.
update public.profiles set debates_today = 5, last_debate_played_at = current_date
 where user_id = 'c0000000-0000-0000-0000-00000000000c';
select pg_temp.act_as('c0000000-0000-0000-0000-00000000000c'); set local role authenticated;
select throws_ok($$ select public.join_queue('quick_play') $$, 'P0001', 'Daily debate limit reached',
  'free player is limited to 5 debates a day');
reset role;
-- A count from yesterday no longer counts.
update public.profiles set last_debate_played_at = current_date - 1 where user_id = 'c0000000-0000-0000-0000-00000000000c';
select pg_temp.act_as('c0000000-0000-0000-0000-00000000000c'); set local role authenticated;
select is((public.get_my_profile()).debates_today, 0, 'daily count resets on a new day');
select lives_ok($$ select public.join_queue('quick_play') $$, 'new day, can queue again');
select lives_ok($$ select public.leave_queue() $$, 'leave_queue works');
reset role;
select is((select count(*)::int from public.matchmaking_queue), 0, 'queue empty after leaving');
-- Premium is unlimited.
update public.profiles set debates_today = 9, last_debate_played_at = current_date, is_premium = true
 where user_id = 'c0000000-0000-0000-0000-00000000000c';
select pg_temp.act_as('c0000000-0000-0000-0000-00000000000c'); set local role authenticated;
select lives_ok($$ select public.join_queue('quick_play') $$, 'premium player is not limited');
select lives_ok($$ select public.leave_queue() $$, 'premium player leaves the queue');
select throws_ok($$ select public.join_queue('choose_topic', null, 'affirm') $$, '22023', null,
  'topic queue needs a topic');
reset role;

-- =====================================================================
-- Turns and clocks (debate1: alice affirm vs bob negate, alice to move)
-- =====================================================================

select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b'); set local role authenticated;
select throws_ok(format($$ select public.submit_turn(%L, 'Out of turn') $$, (select v from t where k = 'debate1')),
  'P0001', 'It is not your turn', 'cannot argue out of turn');
reset role;

-- Alice has used 20 seconds.
update public.debates set turn_started_at = now() - interval '20 seconds' where id = (select v::uuid from t where k = 'debate1');
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a'); set local role authenticated;
select throws_ok(format($$ select public.submit_turn(%L, '   ') $$, (select v from t where k = 'debate1')),
  '22023', null, 'empty argument rejected');
select throws_ok(format($$ select public.submit_turn(%L, %L) $$, (select v from t where k = 'debate1'), repeat('x', 2001)),
  '22023', null, 'argument over 2000 characters rejected');
select is(public.submit_turn((select v::uuid from t where k = 'debate1'), '  Opening argument  ') ->> 'status', 'ok',
  'alice submits her opening');
select throws_ok(format($$ select public.submit_turn(%L, 'Again') $$, (select v from t where k = 'debate1')),
  'P0001', 'It is not your turn', 'cannot submit twice in a row');
reset role;

select results_eq(
  $$ select current_turn, player1_time_remaining, player2_time_remaining from public.debates
      where id = (select v::uuid from t where k = 'debate1') $$,
  $$ values ('b0000000-0000-0000-0000-00000000000b'::uuid, 280, 300) $$,
  'turn passes to bob and alice''s 20 seconds are deducted by the server clock');
select results_eq(
  $$ select message, turn_number from public.debate_messages
      where debate_id = (select v::uuid from t where k = 'debate1') $$,
  $$ values ('Opening argument', 1) $$, 'message stored trimmed as turn 1');

-- Bob cannot claim a timeout that has not happened.
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a'); set local role authenticated;
select is(public.claim_timeout((select v::uuid from t where k = 'debate1')), false, 'no timeout while time remains');
reset role;

-- Bob's clock runs out; a late submission is refused and ends the debate.
update public.debates set turn_started_at = now() - interval '310 seconds' where id = (select v::uuid from t where k = 'debate1');
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b'); set local role authenticated;
select is(public.submit_turn((select v::uuid from t where k = 'debate1'), 'Too late') ->> 'status', 'timeout',
  'submission after the clock ran out is refused');
reset role;
select results_eq(
  $$ select status, ended_reason, player2_time_remaining, result_processed from public.debates
      where id = (select v::uuid from t where k = 'debate1') $$,
  $$ values ('finished', 'timeout', 0, false) $$, 'debate finished on timeout, awaiting judgment');
select is((select count(*)::int from public.debate_messages where debate_id = (select v::uuid from pg_temp.t where k = 'debate1')), 1, 'the late argument was not stored');

-- =====================================================================
-- Judging: claim once, apply once, Elo once
-- =====================================================================

set local role service_role;
select isnt(public.claim_debate_judging((select v::uuid from t where k = 'debate1')), null, 'first judge claims the debate');
select is(public.claim_debate_judging((select v::uuid from t where k = 'debate1')), null, 'a second judge cannot claim it');
select is(public.apply_debate_result((select v::uuid from t where k = 'debate1'),
                                     'a0000000-0000-0000-0000-00000000000a', '{"winner":"Player 1"}', true),
  true, 'result applied');
select is(public.apply_debate_result((select v::uuid from t where k = 'debate1'),
                                     'b0000000-0000-0000-0000-00000000000b', '{"winner":"Player 2"}', true),
  false, 'a second result is ignored');
reset role;

select results_eq(
  $$ select elo_rating, wins, losses from public.profiles
      where user_id in ('a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b')
      order by username $$,
  $$ values (1216, 1, 0), (1184, 0, 1) $$, 'Elo and stats changed exactly once (+16 / -16)');
select is((select winner_id::text from public.debates where id = (select v::uuid from t where k = 'debate1')),
  'a0000000-0000-0000-0000-00000000000a', 'winner recorded');

-- =====================================================================
-- Forfeit, abort and early end
-- =====================================================================

-- Fixture debates created directly (as postgres).
insert into public.debates (id, topic, player1_id, player2_id, player1_side, player2_side, current_turn,
                            status, source, started_at, turn_started_at) values
  ('d1000000-0000-0000-0000-000000000001', 'Forfeit ranked', 'a0000000-0000-0000-0000-00000000000a',
   'b0000000-0000-0000-0000-00000000000b', 'affirm', 'negate', 'a0000000-0000-0000-0000-00000000000a',
   'active', 'ranked', now(), now()),
  ('d2000000-0000-0000-0000-000000000002', 'Forfeit custom', 'c0000000-0000-0000-0000-00000000000c',
   'e0000000-0000-0000-0000-00000000000e', 'affirm', 'negate', 'c0000000-0000-0000-0000-00000000000c',
   'active', 'custom', now(), now());

select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b'); set local role authenticated;
select lives_ok($$ select public.forfeit_debate('d1000000-0000-0000-0000-000000000001') $$, 'bob forfeits');
select throws_ok($$ select public.forfeit_debate('d1000000-0000-0000-0000-000000000001') $$, 'P0001', null,
  'cannot forfeit twice');
reset role;
select results_eq(
  $$ select status, winner_id, ended_reason, result_processed from public.debates where id = 'd1000000-0000-0000-0000-000000000001' $$,
  $$ values ('forfeited', 'a0000000-0000-0000-0000-00000000000a'::uuid, 'forfeit', true) $$,
  'opponent wins by forfeit');
select is((select elo_rating from public.profiles where user_id = 'a0000000-0000-0000-0000-00000000000a') > 1216, true,
  'ranked forfeit changes Elo');

select pg_temp.act_as('e0000000-0000-0000-0000-00000000000e'); set local role authenticated;
select lives_ok($$ select public.forfeit_debate('d2000000-0000-0000-0000-000000000002') $$, 'custom forfeit');
reset role;
select results_eq(
  $$ select elo_rating, wins, losses from public.profiles
      where user_id in ('c0000000-0000-0000-0000-00000000000c', 'e0000000-0000-0000-0000-00000000000e') order by username $$,
  $$ values (1200, 0, 0), (1200, 0, 0) $$, 'custom forfeit does not touch Elo or stats');

-- Abort: allowed only before your own first argument.
insert into public.debates (id, topic, player1_id, player2_id, player1_side, player2_side, current_turn,
                            status, source, started_at, turn_started_at) values
  ('d3000000-0000-0000-0000-000000000003', 'Abort', 'c0000000-0000-0000-0000-00000000000c',
   'e0000000-0000-0000-0000-00000000000e', 'affirm', 'negate', 'c0000000-0000-0000-0000-00000000000c',
   'active', 'ranked', now(), now());
-- Skip the start grace period (05_match_start.test.sql covers it).
update public.debates set turn_started_at = now() where id = 'd3000000-0000-0000-0000-000000000003';
select pg_temp.act_as('c0000000-0000-0000-0000-00000000000c'); set local role authenticated;
select is(public.submit_turn('d3000000-0000-0000-0000-000000000003', 'My point') ->> 'status', 'ok', 'carol argues');
select throws_ok($$ select public.abort_debate('d3000000-0000-0000-0000-000000000003') $$, 'P0001',
  'You can only abort before your first argument', 'carol cannot abort after arguing');
reset role;
select pg_temp.act_as('e0000000-0000-0000-0000-00000000000e'); set local role authenticated;
select lives_ok($$ select public.abort_debate('d3000000-0000-0000-0000-000000000003') $$, 'erin can abort before arguing');
reset role;
select results_eq(
  $$ select status, ended_reason, winner_id, result_processed, ai_judgment::jsonb ->> 'winner'
       from public.debates where id = 'd3000000-0000-0000-0000-000000000003' $$,
  $$ values ('finished', 'abort', null::uuid, true, 'Aborted') $$, 'abort recorded without a result');

-- Early end: requester cannot accept their own request.
insert into public.debates (id, topic, player1_id, player2_id, player1_side, player2_side, current_turn,
                            status, source, started_at, turn_started_at) values
  ('d4000000-0000-0000-0000-000000000004', 'End early', 'c0000000-0000-0000-0000-00000000000c',
   'e0000000-0000-0000-0000-00000000000e', 'affirm', 'negate', 'c0000000-0000-0000-0000-00000000000c',
   'active', 'ranked', now(), now());
select pg_temp.act_as('c0000000-0000-0000-0000-00000000000c'); set local role authenticated;
select lives_ok($$ select public.request_end('d4000000-0000-0000-0000-000000000004') $$, 'carol requests an early end');
select throws_ok($$ select public.respond_end('d4000000-0000-0000-0000-000000000004', true) $$, 'P0001', null,
  'requester cannot accept their own request');
reset role;
select pg_temp.act_as('e0000000-0000-0000-0000-00000000000e'); set local role authenticated;
select is(public.respond_end('d4000000-0000-0000-0000-000000000004', true), true, 'erin accepts');
reset role;
select results_eq(
  $$ select status, ended_reason, result_processed from public.debates where id = 'd4000000-0000-0000-0000-000000000004' $$,
  $$ values ('finished', 'agreed_end', false) $$, 'debate ends and awaits judgment');

-- Unrated result (no contest) leaves Elo alone.
select is((select elo_rating from public.profiles where user_id = 'c0000000-0000-0000-0000-00000000000c'), 1200, 'carol starts at 1200');
set local role service_role;
select is(public.apply_debate_result('d4000000-0000-0000-0000-000000000004', null, '{"winner":"No contest"}', false),
  true, 'no-contest result recorded');
reset role;
select results_eq(
  $$ select elo_rating, ties from public.profiles where user_id = 'c0000000-0000-0000-0000-00000000000c' $$,
  $$ values (1200, 0) $$, 'no contest: no Elo or tie recorded');

-- Timeout sweeper.
insert into public.debates (id, topic, player1_id, player2_id, player1_side, player2_side, current_turn,
                            status, source, started_at, turn_started_at) values
  ('d5000000-0000-0000-0000-000000000005', 'Sweep', 'c0000000-0000-0000-0000-00000000000c',
   'e0000000-0000-0000-0000-00000000000e', 'affirm', 'negate', 'c0000000-0000-0000-0000-00000000000c',
   'active', 'ranked', now() - interval '10 minutes', now() - interval '10 minutes');
set local role service_role;
-- Only this test's debate: a used local database may hold other abandoned ones.
select results_eq($$ select x from public.expire_timed_out_debates() x where x::text like 'd5000000%' $$,
  $$ values ('d5000000-0000-0000-0000-000000000005'::uuid) $$, 'sweeper finishes the timed-out debate');
reset role;

-- =====================================================================
-- Custom games
-- =====================================================================

select pg_temp.act_as('c0000000-0000-0000-0000-00000000000c'); set local role authenticated;
select throws_ok($$ select public.create_custom_game('Topic', 'affirm', 120) $$, '22023', null, 'invalid time limit rejected');
insert into t values ('invite', public.create_custom_game('  Is tea better than coffee?  ', 'negate', 180));
select is(char_length((select v from t where k = 'invite')), 32, 'server generates a 128-bit invite code');
select results_eq(format($$ select topic, creator_side, time_limit, creator_username, is_creator
                              from public.get_custom_game(%L) $$, (select v from t where k = 'invite')),
  $$ values ('Is tea better than coffee?', 'negate', 180, 'carol', true) $$, 'creator sees their invite');
select throws_ok(format($$ select public.join_custom_game(%L) $$, (select v from t where k = 'invite')),
  'P0001', 'You cannot join your own game', 'creator cannot join their own game');
reset role;

select pg_temp.act_as('e0000000-0000-0000-0000-00000000000e'); set local role authenticated;
select is((select creator_username from public.get_custom_game((select v from t where k = 'invite'))), 'carol',
  'invitee sees the creator''s name before joining');
insert into t values ('custom_debate', public.join_custom_game((select v from t where k = 'invite')));
reset role;
select results_eq(
  format($$ select topic, player1_id, player1_side, player2_side, source, player1_time_remaining, current_turn
              from public.debates where id = %L $$, (select v from t where k = 'custom_debate')),
  $$ values ('Is tea better than coffee?', 'c0000000-0000-0000-0000-00000000000c'::uuid, 'negate', 'affirm',
             'custom', 180, 'c0000000-0000-0000-0000-00000000000c'::uuid) $$,
  'custom debate honors the creator''s side and time limit');
select results_eq(
  format($$ select status, joiner_id from public.custom_games where invite_link = %L $$, (select v from t where k = 'invite')),
  $$ values ('active', 'e0000000-0000-0000-0000-00000000000e'::uuid) $$, 'invite is consumed');

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a'); set local role authenticated;
select is((select count(*)::int from public.get_custom_game((select v from t where k = 'invite'))), 0,
  'used invite no longer resolves');
select throws_ok(format($$ select public.join_custom_game(%L) $$, (select v from t where k = 'invite')),
  'P0002', null, 'used invite cannot be joined again');
reset role;

select * from finish();
rollback;
