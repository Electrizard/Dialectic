-- The grace period before a new debate's first clock starts (20261217000000_match_start_grace.sql).
-- One transaction, rolled back. now() is fixed within it, so "time passing" is simulated by moving
-- turn_started_at, as 01_game_rules does.
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', uid::text, true);
$$;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a5000000-0000-0000-0000-00000000000a', 'gina@test.local', '{"username":"gina","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated'),
  ('b5000000-0000-0000-0000-00000000000b', 'hugo@test.local', '{"username":"hugo","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated');
delete from public.matchmaking_queue;
create temp table t (k text primary key, v text);
grant all on t to authenticated, service_role;

-- A ranked match through the real RPCs.
select pg_temp.act_as('a5000000-0000-0000-0000-00000000000a'); set local role authenticated;
select is(public.join_queue('quick_play'), null, 'gina queues');
reset role;
select pg_temp.act_as('b5000000-0000-0000-0000-00000000000b'); set local role authenticated;
insert into t select 'ranked', public.join_queue('quick_play')::text;
reset role;
select isnt((select v from t where k = 'ranked'), null, 'hugo is matched with gina');

select is((select turn_started_at from public.debates where id = (select v::uuid from t where k = 'ranked')),
  now() + private.match_start_grace(), 'the first turn starts after the grace period');
select is((select started_at from public.debates where id = (select v::uuid from t where k = 'ranked')),
  now(), 'started_at stays the moment of the match');
select is(private.match_start_grace(), interval '8 seconds', 'the grace period is 8 seconds');

-- During the grace period the clock holds, and nobody has timed out.
select is(private.current_player_seconds_left(d), 300, 'no time counts before the start')
  from public.debates d where id = (select v::uuid from t where k = 'ranked');
select is((select count(*)::int from public.expire_timed_out_debates() x where x = (select v::uuid from t where k = 'ranked')), 0,
  'the sweeper leaves a debate in its grace period alone');

-- An argument before the start is refused, by whoever moves first.
insert into t select 'first', current_turn::text from public.debates where id = (select v::uuid from t where k = 'ranked');
select pg_temp.act_as((select v::uuid from t where k = 'first')); set local role authenticated;
select throws_ok(format($$ select public.submit_turn(%L, 'Too early') $$, (select v from t where k = 'ranked')),
  'P0001', 'The debate has not started yet', 'an argument before the start is refused');
select is(public.claim_timeout((select v::uuid from t where k = 'ranked')), false, 'no timeout can be claimed before the start');
reset role;

-- Within a second of the start (clock differences), it is accepted and costs nothing.
update public.debates set turn_started_at = now() + interval '1 second' where id = (select v::uuid from t where k = 'ranked');
select pg_temp.act_as((select v::uuid from t where k = 'first')); set local role authenticated;
select is(public.submit_turn((select v::uuid from t where k = 'ranked'), 'Opening') ->> 'status', 'ok',
  'an argument a second early is accepted');
reset role;
select is((select case when player1_id = (select v::uuid from t where k = 'first') then player1_time_remaining else player2_time_remaining end
             from public.debates where id = (select v::uuid from t where k = 'ranked')), 300,
  'the first speaker keeps all 300 seconds');
select is((select turn_started_at from public.debates where id = (select v::uuid from t where k = 'ranked')), now(),
  'later turns start immediately, without grace');

-- Timeouts still fire once the clock has really run.
update public.debates set turn_started_at = now() - interval '310 seconds' where id = (select v::uuid from t where k = 'ranked');
select is((select count(*)::int from public.expire_timed_out_debates() x where x = (select v::uuid from t where k = 'ranked')), 1,
  'a clock that ran out still ends the debate');

-- Anyone signed in can read the server clock; anonymous visitors cannot.
select is((select has_function_privilege('anon', 'public.server_now()', 'execute')), false, 'anon cannot call server_now');

select * from finish();
rollback;
