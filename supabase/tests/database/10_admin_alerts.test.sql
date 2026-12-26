-- Alerts to the owner: what is due, once each, and nothing personal in them.
-- One transaction, rolled back at the end. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- Only this file's rows.
delete from public.admin_alerts;
delete from public.reports;
delete from public.billing_alerts;
delete from public.account_deletions;
delete from public.adjudications;
update public.debates set result_processed = true;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('aa000000-0000-0000-0000-00000000000a', 'ona@test.local', '{"username":"ona","terms_version":"2026-12-25","privacy_version":"2026-12-25"}', 'authenticated', 'authenticated'),
  ('aa000000-0000-0000-0000-00000000000b', 'pip@test.local', '{"username":"pip","terms_version":"2026-12-25","privacy_version":"2026-12-25"}', 'authenticated', 'authenticated');

select is(has_function_privilege('authenticated', 'public.claim_alerts(integer)', 'execute'), false, 'players cannot claim alerts');
select is(has_function_privilege('anon', 'public.claim_alerts(integer)', 'execute'), false, 'nor can visitors');
select is(has_function_privilege('authenticated', 'public.mark_alerts_sent(text, text[])', 'execute'), false, 'players cannot mark alerts');
select is(has_table_privilege('authenticated', 'public.admin_alerts', 'select'), false, 'players cannot read alerts');

-- First use
select results_eq($$ select kind, ref from public.claim_alerts() $$, $$ values ('alerts_on', 'setup') $$, 'the first message says alerts are on');
select is_empty($$ select * from public.claim_alerts() $$, 'a claimed alert is not handed out twice');
update public.admin_alerts set claimed_at = now() - interval '6 minutes';
select is((select count(*)::int from public.claim_alerts()), 1, 'one that was never sent comes back after 5 minutes');
select public.mark_alerts_sent('alerts_on', '{setup}');
update public.admin_alerts set claimed_at = now() - interval '1 day';
select is_empty($$ select * from public.claim_alerts() $$, 'one that was sent never does');

-- Reports and billing
insert into public.debates (id, topic, player1_id, player2_id, status, source, ended_at, result_processed)
select ('ad000000-0000-0000-0000-00000000000' || n)::uuid, 'Secret proposition', 'aa000000-0000-0000-0000-00000000000a',
       'aa000000-0000-0000-0000-00000000000b', 'finished', 'custom', now() - interval '1 hour', true from generate_series(1, 4) n;
insert into public.reports (id, source, reporter_id, debate_id, reason, details, categories, status, created_at) values
  ('ae000000-0000-0000-0000-000000000001', 'player', 'aa000000-0000-0000-0000-00000000000a', 'ad000000-0000-0000-0000-000000000001', 'spam', 'private words', null, 'open', now() - interval '3 minutes'),
  ('ae000000-0000-0000-0000-000000000002', 'player', 'aa000000-0000-0000-0000-00000000000a', 'ad000000-0000-0000-0000-000000000001', 'threat', 'private words', null, 'open', now()),
  ('ae000000-0000-0000-0000-000000000003', 'automatic', null, 'ad000000-0000-0000-0000-000000000001', 'other', null, '["sexual/minors"]', 'open', now()),
  ('ae000000-0000-0000-0000-000000000004', 'automatic', null, 'ad000000-0000-0000-0000-000000000001', 'other', null, '["violence"]', 'open', now()),
  ('ae000000-0000-0000-0000-000000000005', 'player', 'aa000000-0000-0000-0000-00000000000a', 'ad000000-0000-0000-0000-000000000001', 'spam', null, null, 'dismissed', now());
insert into public.billing_alerts (kind, details) values ('dispute', 'private words'), ('refund_failed', null);
insert into public.billing_alerts (kind, resolved_at) values ('refund_failed', now());
insert into public.account_deletions (user_id, requested_at) values
  ('aa000000-0000-0000-0000-00000000000a', now() - interval '2 days'), ('aa000000-0000-0000-0000-00000000000b', now());

create temp table c as select * from public.claim_alerts();
select is((select count(*)::int from c where kind = 'report'), 4, 'open reports are due, handled ones are not');
select set_eq($$ select ref from c where kind = 'report' and urgent $$,
              $$ values ('ae000000-0000-0000-0000-000000000002'), ('ae000000-0000-0000-0000-000000000003') $$, 'threats and anything about minors are urgent');
select is((select info from c where ref = 'ae000000-0000-0000-0000-000000000003'), 'automatic: sexual/minors', 'an automatic flag says what for');
select set_eq($$ select info, urgent from c where kind = 'billing' $$, $$ values ('dispute', true), ('refund_failed', false) $$, 'unresolved billing alerts are due');
select results_eq($$ select ref from c where kind = 'deletion_stuck' $$, $$ values ('aa000000-0000-0000-0000-00000000000a') $$, 'a deletion is stuck after a day');
select is((select count(*)::int from c where concat_ws(' ', ref, info) ~* 'private|secret|ona|pip|@'), 0, 'nothing personal leaves the database');

-- The judge
update public.debates set result_processed = false where id::text like 'ad000000%';
update public.debates set ended_at = now() - interval '2 minutes' where id = 'ad000000-0000-0000-0000-000000000003';
update public.debates set ended_at = now() - interval '8 days' where id = 'ad000000-0000-0000-0000-000000000004';
insert into public.adjudications (debate_id, status, last_error) values ('ad000000-0000-0000-0000-000000000001', 'running', 'OpenAI 429 insufficient_quota');
select results_eq($$ select ref, info from public.claim_alerts() where kind = 'judge_delayed' order by ref $$,
                  $$ values ('ad000000-0000-0000-0000-000000000001', 'OpenAI 429 insufficient_quota'), ('ad000000-0000-0000-0000-000000000002', null) $$,
                  'a verdict is late after 10 minutes, even if the judge never started; old debates are left alone');
select public.mark_alerts_sent('judge_delayed', '{ad000000-0000-0000-0000-000000000001,ad000000-0000-0000-0000-000000000002}');
update public.debates set ended_at = now() - interval '11 minutes' where id = 'ad000000-0000-0000-0000-000000000003';
select is_empty($$ select * from public.claim_alerts() $$, 'more late debates wait: one message per half hour');
update public.adjudications set status = 'failed', finished_at = now() where debate_id = 'ad000000-0000-0000-0000-000000000001';
select results_eq($$ select kind, ref from public.claim_alerts() $$, $$ values ('judge_failed', 'ad000000-0000-0000-0000-000000000001') $$,
                  'a debate given up on is a different alert');
update public.admin_alerts set sent_at = now() - interval '31 minutes' where kind = 'judge_delayed';
select results_eq($$ select ref from public.claim_alerts() $$, $$ values ('ad000000-0000-0000-0000-000000000003') $$, 'after half an hour the rest are due');

-- Order and limit
delete from public.admin_alerts where kind = 'report';
select is((select bool_and(urgent) from public.claim_alerts(2)), true, 'urgent ones go first');
select is((select count(*)::int from public.claim_alerts(1)), 1, 'no more than asked for at a time');
select is((select count(*)::int from public.claim_alerts()), 1, 'and the rest follow');

set local role service_role;
select lives_ok($$ select * from public.claim_alerts() $$, 'the maintenance job may claim');
reset role;

select * from finish();
rollback;
