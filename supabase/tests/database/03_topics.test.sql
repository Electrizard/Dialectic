-- One topic source: debate_topics feeds the topic list, Quick Play and
-- join_queue validation. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', uid::text, true);
$$;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@test.local', '{"username":"alice","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@test.local',   '{"username":"bob","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}',   'authenticated', 'authenticated');
delete from public.matchmaking_queue;

select is((select count(*)::int from public.debate_topics where active), 30, 'the 30 curated topics are seeded');
select is((select count(distinct category)::int from public.debate_topics), 6, 'in 6 categories');

insert into public.debate_topics (sort_order, category, question, proposition, active)
values (999, 'Test', 'Retired?', 'A retired topic', false);

-- ------------------------------------------------------------ reading
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select * from public.debate_topics $$, '42501', null, 'anon cannot read topics');
reset role;

select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a'); set local role authenticated;
select is((select count(*)::int from public.debate_topics), 30, 'signed-in users see only active topics');
select throws_ok($$ insert into public.debate_topics (sort_order, category, question, proposition)
                    values (1, 'x', 'y?', 'z') $$, '42501', null, 'users cannot add topics');
select throws_ok($$ update public.debate_topics set active = false $$, '42501', null, 'users cannot change topics');

-- ------------------------------------------------------------ queueing
select throws_ok($$ select public.join_queue('choose_topic', 'Pineapple belongs on pizza', 'affirm') $$,
  '22023', 'Choose a topic from the list', 'a made-up topic is refused');
select throws_ok($$ select public.join_queue('choose_topic', 'A retired topic', 'affirm') $$,
  '22023', 'Choose a topic from the list', 'an inactive topic is refused');
select is(public.join_queue('choose_topic', '  Morality can exist without God.  ', 'affirm'), null,
  'a listed topic is accepted (surrounding spaces trimmed)');
select is((select topic from public.matchmaking_queue where user_id = 'a0000000-0000-0000-0000-00000000000a'),
  'Morality can exist without God.', 'the queue stores the trimmed proposition');
select lives_ok($$ select public.leave_queue() $$, 'alice leaves the queue');
reset role;

-- Two Quick Play players get a random active topic from the table.
select pg_temp.act_as('a0000000-0000-0000-0000-00000000000a'); set local role authenticated;
select public.join_queue('quick_play');
reset role;
select pg_temp.act_as('b0000000-0000-0000-0000-00000000000b'); set local role authenticated;
select public.join_queue('quick_play');
reset role;
select ok(
  (select topic from public.debates where 'b0000000-0000-0000-0000-00000000000b' in (player1_id, player2_id))
    in (select proposition from public.debate_topics where active),
  'quick play draws an active listed topic');

select * from finish();
rollback;
