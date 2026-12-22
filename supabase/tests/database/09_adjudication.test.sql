-- The adjudication engine's records: private, resumable, forgotten on time, counted.
-- One transaction, rolled back at the end. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(47);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', uid::text, true);
$$;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a9000000-0000-0000-0000-00000000000a', 'ira9@test.local', '{"username":"ira9"}', 'authenticated', 'authenticated'),
  ('b9000000-0000-0000-0000-00000000000b', 'joe9@test.local', '{"username":"joe9"}', 'authenticated', 'authenticated');
insert into public.debates (id, topic, player1_id, player2_id, player1_side, player2_side, status, source, ended_reason, ended_at) values
  ('d9000000-0000-0000-0000-000000000001', 'T1', 'a9000000-0000-0000-0000-00000000000a', 'b9000000-0000-0000-0000-00000000000b', 'affirm', 'negate', 'finished', 'ranked', 'timeout', now()),
  ('d9000000-0000-0000-0000-000000000002', 'T2', 'a9000000-0000-0000-0000-00000000000a', 'b9000000-0000-0000-0000-00000000000b', 'affirm', 'negate', 'finished', 'ranked', 'timeout', now()),
  ('d9000000-0000-0000-0000-000000000003', 'T3', 'a9000000-0000-0000-0000-00000000000a', 'b9000000-0000-0000-0000-00000000000b', 'affirm', 'negate', 'finished', 'ranked', 'timeout', now());
insert into public.debate_messages (id, debate_id, user_id, message, turn_number) values
  ('e9000000-0000-0000-0000-000000000001', 'd9000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-00000000000a', 'One', 1);

-- ---------------------------------------------------------------- private
select ok(not has_table_privilege('authenticated', 'public.adjudications', 'select'), 'players can''t read how a debate was routed');
select ok(not has_table_privilege('authenticated', 'public.adjudication_calls', 'select'), 'players can''t read the judges'' records');
select ok(not has_table_privilege('anon', 'public.adjudications', 'select'), 'nor can visitors');
select ok(not has_table_privilege('anon', 'public.adjudication_calls', 'select'), 'nor can visitors (calls)');
select ok((select relrowsecurity from pg_class where oid = 'public.adjudications'::regclass), 'row-level security is on');
select ok((select relrowsecurity from pg_class where oid = 'public.adjudication_calls'::regclass), 'row-level security is on (calls)');
select pg_temp.act_as('a9000000-0000-0000-0000-00000000000a'); set local role authenticated;
select throws_ok($$ select public.release_debate_judging('d9000000-0000-0000-0000-000000000001') $$, '42501', null, 'players can''t release a debate');
select throws_ok($$ select public.admin_judge_report(30) $$, '42501', null, 'players can''t read the cost report');
reset role;

-- ---------------------------------------------------------------- continuing a run
set local role service_role;
insert into public.adjudications (debate_id) values ('d9000000-0000-0000-0000-000000000001');
select isnt(public.claim_debate_judging('d9000000-0000-0000-0000-000000000001'), null, 'claimed');
select is(public.claim_debate_judging('d9000000-0000-0000-0000-000000000001'), null, 'one judge at a time');
select ok(public.release_debate_judging('d9000000-0000-0000-0000-000000000001'), 'released for a fresh run');
select is((select judging_attempts from public.debates where id = 'd9000000-0000-0000-0000-000000000001'), 0, 'a continuation isn''t an attempt');
select isnt(public.claim_debate_judging('d9000000-0000-0000-0000-000000000001'), null, 'the fresh run claims it at once');
select ok(public.release_debate_judging('d9000000-0000-0000-0000-000000000001'), 'second continuation');
select ok(public.release_debate_judging('d9000000-0000-0000-0000-000000000001'), 'third continuation');
select is(public.release_debate_judging('d9000000-0000-0000-0000-000000000001'), false, 'no fourth: nothing can loop');

-- ---------------------------------------------------------------- progress players can see
reset role;
select ok(not has_function_privilege('authenticated', 'public.set_judging_stage(uuid, integer, text)', 'execute'), 'players can''t set the stage');
select ok(not has_function_privilege('anon', 'public.set_judging_stage(uuid, integer, text)', 'execute'), 'nor can visitors (stage)');
set local role service_role;
select is(public.set_judging_stage('d9000000-0000-0000-0000-000000000001', 1, 'reviewing'), false, 'nobody holds the debate: nothing to show');
-- ---------------------------------------------------------------- one result, one rating change
select isnt(public.claim_debate_judging('d9000000-0000-0000-0000-000000000001'), null, 'claimed again');
select ok(public.set_judging_stage('d9000000-0000-0000-0000-000000000001', 1, 'reviewing'), 'the run that holds it shows its stage');
select is(public.set_judging_stage('d9000000-0000-0000-0000-000000000001', 0, 'preparing'), false, 'an older run can''t');
select is((select judging_stage from public.debates where id = 'd9000000-0000-0000-0000-000000000001'), 'reviewing', 'and the stage is unchanged');
select throws_ok($$ select public.set_judging_stage('d9000000-0000-0000-0000-000000000001', 1, 'Player 1 is ahead') $$, '23514', null, 'only the three stages exist');
select ok(public.apply_debate_result('d9000000-0000-0000-0000-000000000001', null, '{"winner":"No clear winner","schema_version":"1.0"}', true), 'the draw is recorded');
select is(public.apply_debate_result('d9000000-0000-0000-0000-000000000001', 'a9000000-0000-0000-0000-00000000000a', '{"winner":"Player 1"}', true), false, 'a late second result is ignored');
select results_eq($$ select ties, wins, losses from public.profiles where user_id in ('a9000000-0000-0000-0000-00000000000a', 'b9000000-0000-0000-0000-00000000000b') $$,
                  $$ values (1, 0, 0), (1, 0, 0) $$, 'one tie each');
select is(public.release_debate_judging('d9000000-0000-0000-0000-000000000001'), false, 'a decided debate can''t be released');
select is(public.set_judging_stage('d9000000-0000-0000-0000-000000000001', 1, 'resolving'), false, 'nor get a new stage');

-- ---------------------------------------------------------------- forgetting
insert into public.adjudication_calls (debate_id, role, model, effort, prompt_version, valid, output, problems, input_tokens, cached_tokens, output_tokens, reasoning_tokens, cost_usd, latency_ms, created_at) values
  ('d9000000-0000-0000-0000-000000000001', 'primary', 'gpt-6-luna', 'medium', 'v', true, '{"a":1}', null, 100, 10, 50, 20, 0.002, 1000, now()),
  ('d9000000-0000-0000-0000-000000000002', 'primary', 'gpt-6-luna', 'medium', 'v', true, '{"a":1}', '["x"]', 100, 10, 50, 20, 0.004, 3000, now() - interval '91 days');
reset role;
select public.admin_redact_message('e9000000-0000-0000-0000-000000000001');
select is((select output from public.adjudication_calls where debate_id = 'd9000000-0000-0000-0000-000000000001'), null, 'redacting an argument clears the judges'' text');
select is((select output_tokens from public.adjudication_calls where debate_id = 'd9000000-0000-0000-0000-000000000001'), 50, 'and keeps the numbers');
update public.adjudication_calls set output = '{"a":1}' where debate_id = 'd9000000-0000-0000-0000-000000000001';
select public.admin_redact_topic('d9000000-0000-0000-0000-000000000001');
select is((select output from public.adjudication_calls where debate_id = 'd9000000-0000-0000-0000-000000000001'), null, 'so does redacting the proposition');
update public.adjudication_calls set output = '{"a":1}' where debate_id = 'd9000000-0000-0000-0000-000000000001';
select public.admin_replace_in_judgment('d9000000-0000-0000-0000-000000000001', 'nothing');
select is((select output from public.adjudication_calls where debate_id = 'd9000000-0000-0000-0000-000000000001'), null, 'and editing the verdict');
update public.adjudication_calls set output = '{"a":1}' where debate_id = 'd9000000-0000-0000-0000-000000000001';
do $$ begin execute (select command from cron.job where jobname = 'forget-old-adjudication-text'); end $$;
select results_eq($$ select debate_id::text, output is null from public.adjudication_calls where debate_id::text like 'd9000000%' order by 1 $$,
                  $$ values ('d9000000-0000-0000-0000-000000000001', false), ('d9000000-0000-0000-0000-000000000002', true) $$,
                  'text older than 90 days goes, newer stays');

-- ---------------------------------------------------------------- the report
delete from public.adjudications where debate_id <> 'd9000000-0000-0000-0000-000000000001';
update public.adjudications set status = 'final', route = 'agreement', winner = 'draw', margin = 0, finished_at = started_at + interval '20 seconds',
       trace = '{"primary":{"winner":"draw","margin":0},"independent":{"winner":"draw","margin":0},"chief":null}'
 where debate_id = 'd9000000-0000-0000-0000-000000000001';
insert into public.adjudications (debate_id, status, route, winner, margin, escalation_reasons, trace, finished_at) values
  ('d9000000-0000-0000-0000-000000000002', 'final', 'reviewed', 'A', 2, '{opposite_winners}',
   '{"primary":{"winner":"A","margin":2},"independent":{"winner":"B","margin":1},"chief":{"winner":"A","margin":2}}', now() + interval '40 seconds');
update public.adjudications set timings = '{"first_judges": 9000, "whole_run": 9500}' where debate_id = 'd9000000-0000-0000-0000-000000000001';
create temp table r as select public.admin_judge_report(30) as j;
select is((select (j ->> 'escalation_rate')::numeric from r), 0.5, 'escalation rate');
select is((select (j #>> '{escalation_reasons,opposite_winners}')::int from r), 1, 'escalation reasons');
select is((select (j ->> 'winner_disagreement_rate')::numeric from r), 0.5, 'disagreement rate');
select is((select (j #>> '{cost_usd,average}')::numeric from r), 0.003, 'average cost per debate');
select is((select (j #>> '{calls,primary gpt-6-luna,output}')::int from r), 100, 'tokens by judge');
select is((select (j #>> '{median_ms_by_step,agreement,first_judges}')::int from r), 9000, 'where the time goes');

-- One judge deciding is counted beside the panel's verdicts, and never as an agreement or a dispute.
insert into public.adjudications (debate_id, status, route, winner, margin, trace, timings, finished_at) values
  ('d9000000-0000-0000-0000-000000000003', 'final', 'single', 'B', 1,
   '{"primary":{"winner":"B","margin":1},"independent":null,"chief":null}', '{"first_judges": 27000}', now() + interval '30 seconds');
insert into public.adjudication_calls (debate_id, role, model, effort, prompt_version, valid, cost_usd, latency_ms) values
  ('d9000000-0000-0000-0000-000000000003', 'primary', 'gpt-6-luna', 'medium', 'v', true, 0.0021, 27000);
create temp table one as select public.admin_judge_report(30) as j;
select is((select (j #>> '{by_route,single}')::int from one), 1, 'one judge has a route of its own');
select is((select (j ->> 'escalation_rate')::numeric from one), 0.5, 'and leaves the escalation rate alone');
select is((select (j ->> 'winner_disagreement_rate')::numeric from one), 0.5, 'and the disagreement rate');
select is((select (j ->> 'player1_win_rate')::numeric from one), 0.5, 'but counts among the wins');
select is((select (j #>> '{cost_usd_by_route,single,average}')::numeric from one), 0.0021, 'its cost is shown apart');
select is((select (j #>> '{median_ms_by_step,single,first_judges}')::int from one), 27000, 'and its time');
delete from public.adjudications where debate_id <> 'd9000000-0000-0000-0000-000000000003';
select is((select public.admin_judge_report(30) -> 'escalation_rate'), 'null'::jsonb, 'with no panel there is no escalation rate, not a zero');

select * from finish();
rollback;
