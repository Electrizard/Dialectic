-- Rating changes recorded per debate, the leaderboard and debate history.
-- Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(26);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', uid::text, true);
$$;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@test.local', '{"username":"alice","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@test.local',   '{"username":"bob","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}',   'authenticated', 'authenticated'),
  ('c0000000-0000-0000-0000-00000000000c', 'carol@test.local', '{"username":"carol","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated');

-- Only these test players count for the leaderboard (others in a dev database
-- are hidden for the duration of the test; rolled back).
update public.profiles set wins = 0, losses = 0, ties = 0
 where user_id not in ('a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b',
                       'c0000000-0000-0000-0000-00000000000c');

-- Debates: d1 ranked alice vs bob (to be forfeited by bob), d2 ranked judged win
-- for alice, d3 ranked judged tie, d4 custom judged win for bob, d5 aborted,
-- d6 awaiting judgment, d7 carol vs bob (alice not in it).
insert into public.debates (id, topic, player1_id, player2_id, player1_side, player2_side, current_turn,
                            status, source, started_at, turn_started_at, ended_at, result_processed, ended_reason)
values
  ('d1000000-0000-0000-0000-000000000001', 'T1', 'a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b',
   'affirm', 'negate', 'a0000000-0000-0000-0000-00000000000a', 'active', 'ranked', now(), now(), null, false, null),
  ('d2000000-0000-0000-0000-000000000002', 'T2', 'a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b',
   'affirm', 'negate', null, 'finished', 'ranked', now(), now(), now() - interval '5 minutes', false, 'timeout'),
  ('d3000000-0000-0000-0000-000000000003', 'T3', 'b0000000-0000-0000-0000-00000000000b', 'a0000000-0000-0000-0000-00000000000a',
   'affirm', 'negate', null, 'finished', 'ranked', now(), now(), now() - interval '4 minutes', false, 'agreed_end'),
  ('d4000000-0000-0000-0000-000000000004', 'T4', 'a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b',
   'affirm', 'negate', null, 'finished', 'custom', now(), now(), now() - interval '3 minutes', false, 'agreed_end'),
  ('d5000000-0000-0000-0000-000000000005', 'T5', 'a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b',
   'affirm', 'negate', null, 'finished', 'ranked', now(), now(), now() - interval '2 minutes', true, 'abort'),
  ('d6000000-0000-0000-0000-000000000006', 'T6', 'a0000000-0000-0000-0000-00000000000a', 'b0000000-0000-0000-0000-00000000000b',
   'affirm', 'negate', null, 'finished', 'ranked', now(), now(), now() - interval '1 minute', false, 'timeout'),
  ('d7000000-0000-0000-0000-000000000007', 'T7', 'c0000000-0000-0000-0000-00000000000c', 'b0000000-0000-0000-0000-00000000000b',
   'affirm', 'negate', null, 'finished', 'ranked', now(), now(), now() - interval '10 minutes', true, 'timeout');

-- ------------------------------------------------------------ rating changes
-- Forfeit: equal 1200 ratings -> +16 / -16, recorded on the debate.
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b'); set local role authenticated;
select lives_ok($$ select public.forfeit_debate('d1000000-0000-0000-0000-000000000001') $$, 'bob forfeits d1');
reset role;
select results_eq($$ select player1_elo_change, player2_elo_change from public.debates where id = 'd1000000-0000-0000-0000-000000000001' $$,
  $$ values (16, -16) $$, 'forfeit records +16 for the winner and -16 for the forfeiter');
select results_eq($$ select elo_rating from public.profiles where user_id in ('a0000000-0000-0000-0000-00000000000a','b0000000-0000-0000-0000-00000000000b') order by user_id $$,
  $$ values (1216), (1184) $$, 'and the ratings match the recorded changes');

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select ok(public.apply_debate_result('d2000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-00000000000a', '{"winner":"Player 1"}'),
  'judged win for alice');
select ok(public.apply_debate_result('d3000000-0000-0000-0000-000000000003', null, '{"winner":"No clear winner"}'),
  'judged tie');
select ok(public.apply_debate_result('d4000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-00000000000b', '{"winner":"Player 2"}'),
  'judged custom win for bob');
reset role;

select results_eq($$ select player1_elo_change, player2_elo_change from public.debates where id = 'd2000000-0000-0000-0000-000000000002' $$,
  $$ values (15, -15) $$, 'judged win records the changes (1216 beats 1184: +15 / -15)');
select results_eq($$ select player1_elo_change + player2_elo_change, player1_elo_change > 0 from public.debates where id = 'd3000000-0000-0000-0000-000000000003' $$,
  $$ values (0, true) $$, 'tie records equal and opposite changes; lower-rated bob (player 1) gains');
select results_eq($$ select player1_elo_change, player2_elo_change from public.debates where id = 'd4000000-0000-0000-0000-000000000004' $$,
  $$ values (null::int, null::int) $$, 'custom games record no rating change');
select is((select wins + losses + ties from public.profiles where user_id = 'a0000000-0000-0000-0000-00000000000a'),
  3, 'alice has 3 rated games (custom games do not count)');

-- ------------------------------------------------------------ leaderboard
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select * from public.get_leaderboard() $$, '42501', null, 'anon cannot see the leaderboard');
select throws_ok($$ select * from public.get_my_debate_history() $$, '42501', null, 'anon has no history');
reset role;

-- Carol has 2 rated games: below the minimum of 3.
update public.profiles set wins = 2 where user_id = 'c0000000-0000-0000-0000-00000000000c';

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a'); set local role authenticated;
select results_eq($$ select rank, username, is_me from public.get_leaderboard() $$,
  $$ values (1::bigint, 'alice', true), (2::bigint, 'bob', false) $$,
  'ranked by rating; carol (2 games) is not listed; alice is marked as me');
select is((select count(*)::int from public.get_leaderboard(1)), 1, 'the limit applies');
reset role;

select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b'); set local role authenticated;
select results_eq($$ select rank, username, is_me from public.get_leaderboard(1) $$,
  $$ values (1::bigint, 'alice', false), (2::bigint, 'bob', true) $$,
  'a player below the limit still sees their own row');
reset role;

select is(
  (select string_agg(a, ',' order by n) from unnest(
     (select proargnames from pg_proc where proname = 'get_leaderboard' and pronamespace = 'public'::regnamespace)
   ) with ordinality as x(a, n) where n > 1),
  'rank,username,elo_rating,wins,losses,ties,games,is_me',
  'the leaderboard returns only public fields (no user id, premium or email)');

-- ------------------------------------------------------------ history
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a'); set local role authenticated;
select results_eq(
  $$ select id::text, result, my_side, opponent_username, source from public.get_my_debate_history() $$,
  $$ values
       ('d1000000-0000-0000-0000-000000000001', 'win', 'affirm', 'bob', 'ranked'),
       ('d6000000-0000-0000-0000-000000000006', 'pending', 'affirm', 'bob', 'ranked'),
       ('d5000000-0000-0000-0000-000000000005', 'aborted', 'affirm', 'bob', 'ranked'),
       ('d4000000-0000-0000-0000-000000000004', 'loss', 'affirm', 'bob', 'custom'),
       ('d3000000-0000-0000-0000-000000000003', 'tie', 'negate', 'bob', 'ranked'),
       ('d2000000-0000-0000-0000-000000000002', 'win', 'affirm', 'bob', 'ranked') $$,
  'alice sees her finished debates, newest first, with result, side and opponent; not carol''s');
select is((select my_elo_change from public.get_my_debate_history() where id = 'd1000000-0000-0000-0000-000000000001'),
  16, 'history shows alice''s rating change');
select is((select ended_reason from public.get_my_debate_history() where id = 'd1000000-0000-0000-0000-000000000001'),
  'forfeit', 'and how it ended');
select is((select my_elo_change from public.get_my_debate_history() where id = 'd4000000-0000-0000-0000-000000000004'),
  null, 'custom games show no rating change');
select ok((select has_judgment from public.get_my_debate_history() where id = 'd2000000-0000-0000-0000-000000000002'),
  'judged debates link to their judgment');
select ok(not (select has_judgment from public.get_my_debate_history() where id = 'd6000000-0000-0000-0000-000000000006'),
  'debates still being judged do not');
select results_eq($$ select id::text from public.get_my_debate_history(2, 2) $$,
  $$ values ('d5000000-0000-0000-0000-000000000005'), ('d4000000-0000-0000-0000-000000000004') $$,
  'pages by limit and offset');
reset role;

select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b'); set local role authenticated;
select is((select result from public.get_my_debate_history() where id = 'd1000000-0000-0000-0000-000000000001'),
  'loss', 'the forfeiter sees a loss');
select is((select my_elo_change from public.get_my_debate_history() where id = 'd1000000-0000-0000-0000-000000000001'),
  -16, 'with their own rating change');
select is((select count(*)::int from public.get_my_debate_history()), 7, 'bob sees all 7 of his debates');
reset role;

select * from finish();
rollback;
