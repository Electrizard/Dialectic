-- Legal acceptance, account status, safety and account deletion.
-- One transaction, rolled back at the end. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(60);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', uid::text, true);
$$;

-- kim and lee accepted at sign-up; max signed up without the versions.
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a7000000-0000-0000-0000-00000000000a', 'kim@test.local', '{"username":"kim","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated'),
  ('b7000000-0000-0000-0000-00000000000b', 'lee@test.local', '{"username":"lee","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated'),
  ('c7000000-0000-0000-0000-00000000000c', 'max@test.local', '{"username":"max"}', 'authenticated', 'authenticated'),
  ('d7000000-0000-0000-0000-00000000000d', 'ned@test.local', '{"username":"ned","terms_version":"old-version","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated');
delete from public.matchmaking_queue;

create temp table t (k text primary key, v text);
grant all on t to authenticated, service_role;

-- =====================================================================
-- Legal acceptance
-- =====================================================================

select is((select count(*)::int from public.legal_acceptances
            where user_id = 'a7000000-0000-0000-0000-00000000000a' and source = 'signup'),
          1, 'sign-up with the current versions records an acceptance');
select is((select count(*)::int from public.legal_acceptances
            where user_id in ('c7000000-0000-0000-0000-00000000000c', 'd7000000-0000-0000-0000-00000000000d')),
          0, 'sign-up without (or with outdated) versions records none');

select pg_temp.act_as('c7000000-0000-0000-0000-00000000000c'); set local role authenticated;
select is((public.get_my_account_state() ->> 'needs_acceptance')::boolean, true, 'max needs to accept');
select throws_ok($$ select public.join_queue('quick_play') $$, 'P0001',
                 'Accept the updated Terms of Service and Privacy Policy to keep playing',
                 'without acceptance, max cannot queue');
select throws_ok($$ select public.create_custom_game('Is tea better than coffee?', 'any', 180) $$, 'P0001',
                 'Accept the updated Terms of Service and Privacy Policy to keep playing',
                 'without acceptance, max cannot create a private debate');
select throws_ok($$ select public.accept_legal_documents('old-version', 'draft-2026-12-20') $$, 'P0001', null,
                 'accepting a version that is not current is refused');
select ok(public.accept_legal_documents('draft-2026-12-20', 'draft-2026-12-20'), 'max accepts the current versions');
select is((public.get_my_account_state() ->> 'needs_acceptance')::boolean, false, 'max no longer needs to accept');
select throws_ok($$ insert into public.legal_acceptances (user_id, terms_version, privacy_version) values (auth.uid(), 'x', 'x') $$,
                 '42501', null, 'players cannot write acceptance records directly');
reset role;

-- A new terms version that requires acceptance; then a minor one that doesn't.
insert into public.legal_documents (kind, version, effective_at) values ('terms', 'test-v2', now() - interval '1 second');
select pg_temp.act_as('a7000000-0000-0000-0000-00000000000a'); set local role authenticated;
select is((public.get_my_account_state() ->> 'needs_acceptance')::boolean, true, 'a new terms version requires kim to accept again');
select is(public.get_my_account_state() ->> 'terms_version', 'test-v2', 'the current terms version is the new one');
select ok(public.accept_legal_documents('test-v2', 'draft-2026-12-20'), 'kim accepts the new version');
reset role;
insert into public.legal_documents (kind, version, effective_at, requires_acceptance) values ('terms', 'test-v2-1', now(), false);
select pg_temp.act_as('a7000000-0000-0000-0000-00000000000a'); set local role authenticated;
select is((public.get_my_account_state() ->> 'needs_acceptance')::boolean, false, 'a minor version does not require acceptance');
reset role;
-- Back to the drafts for the rest of the test.
delete from public.legal_documents where version like 'test-v2%';

-- =====================================================================
-- Profiles: public columns only
-- =====================================================================

select pg_temp.act_as('a7000000-0000-0000-0000-00000000000a'); set local role authenticated;
select lives_ok($$ select username, elo_rating, wins from public.profiles where user_id = auth.uid() $$,
                'players can read public profile columns');
select throws_ok($$ select is_premium from public.profiles $$, '42501', null, 'players cannot read is_premium');
select throws_ok($$ select debates_today from public.profiles $$, '42501', null, 'players cannot read debates_today');
select throws_ok($$ select created_at from public.profiles $$, '42501', null, 'players cannot read created_at');
select is((public.get_my_profile()).username, 'kim', 'get_my_profile still returns the full own profile');
reset role;

-- =====================================================================
-- Usernames
-- =====================================================================

select throws_ok($$ update public.profiles set username = 'no spaces' where user_id = 'a7000000-0000-0000-0000-00000000000a' $$,
                 '22023', 'Usernames are 3 to 24 letters, numbers or underscores', 'usernames with spaces are refused');
select throws_ok($$ update public.profiles set username = 'admin_kim' where user_id = 'a7000000-0000-0000-0000-00000000000a' $$,
                 '22023', 'That username is reserved', 'reserved usernames are refused');
select throws_ok($$ update public.profiles set username = 'LEE' where user_id = 'a7000000-0000-0000-0000-00000000000a' $$,
                 '23505', 'That username is taken', 'usernames are unique regardless of case');
select lives_ok($$ update public.profiles set username = 'kim_2' where user_id = 'a7000000-0000-0000-0000-00000000000a' $$,
                'a valid new username is accepted');

-- =====================================================================
-- Contact details, blocks, reports
-- =====================================================================

select pg_temp.act_as('a7000000-0000-0000-0000-00000000000a'); set local role authenticated;
select throws_ok($$ select public.create_custom_game('Call me at 555-201-3344', 'any', 180) $$, '22023', null,
                 'a proposition with a phone number is refused');
select throws_ok($$ select public.block_player('b7000000-0000-0000-0000-00000000000b') $$, 'P0001',
                 'You can only block players you''ve debated', 'you cannot block a stranger');
insert into t values ('code', public.create_custom_game('Cats are better than dogs (see https://example.org)', 'affirm', 180));
reset role;
select pg_temp.act_as('b7000000-0000-0000-0000-00000000000b'); set local role authenticated;
insert into t values ('debate', public.join_custom_game((select v from t where k = 'code')));
reset role;
select ok((select v from t where k = 'debate') is not null, 'a proposition with a link is allowed, and lee joins');
update public.debates set turn_started_at = now() - interval '1 minute' where id = (select v::uuid from t where k = 'debate');

select pg_temp.act_as('a7000000-0000-0000-0000-00000000000a'); set local role authenticated;
select throws_ok(format($$ select public.submit_turn(%L, 'Email me: kim@example.com') $$, (select v from t where k = 'debate')),
                 '22023', 'Remove contact details (email addresses or phone numbers) before sending',
                 'an argument with an email address is refused');
select is(public.submit_turn((select v::uuid from t where k = 'debate'), 'Cats are independent; 1,000,000 owners agree.') ->> 'status',
          'ok', 'an ordinary argument with numbers is accepted');
select isnt(public.report_player((select v::uuid from t where k = 'debate'), 'harassment', 'Test report'), null,
            'a participant can report their opponent');
select ok(public.block_player('b7000000-0000-0000-0000-00000000000b'), 'kim blocks lee after debating');
select is((select count(*)::int from public.get_my_blocks()), 1, 'kim sees one blocked player');
reset role;
select pg_temp.act_as('c7000000-0000-0000-0000-00000000000c'); set local role authenticated;
select throws_ok(format($$ select public.report_player(%L, 'spam') $$, (select v from t where k = 'debate')),
                 'P0002', null, 'a non-participant cannot report in someone else''s debate');
select throws_ok($$ select count(*) from public.reports $$, '42501', null, 'players cannot read reports');
reset role;

-- Finish the debate so the players are free again.
update public.debates set status = 'finished', ended_at = now(), ended_reason = 'agreed_end'
 where id = (select v::uuid from t where k = 'debate');

select pg_temp.act_as('a7000000-0000-0000-0000-00000000000a'); set local role authenticated;
select is(public.join_queue('quick_play'), null, 'kim queues');
reset role;
select pg_temp.act_as('b7000000-0000-0000-0000-00000000000b'); set local role authenticated;
select is(public.join_queue('quick_play'), null, 'lee queues but is never matched with kim, who blocked them');
reset role;
select pg_temp.act_as('a7000000-0000-0000-0000-00000000000a'); set local role authenticated;
select ok(public.unblock_player('b7000000-0000-0000-0000-00000000000b'), 'kim unblocks lee');
select isnt(public.try_match(), null, 'after unblocking, kim and lee are matched');
reset role;
update public.debates set status = 'finished', ended_at = now(), ended_reason = 'agreed_end'
 where status = 'active' and 'a7000000-0000-0000-0000-00000000000a' in (player1_id, player2_id);

-- =====================================================================
-- Suspension and ban
-- =====================================================================

select public.admin_set_suspension('b7000000-0000-0000-0000-00000000000b', now() + interval '3 days', 'test');
select pg_temp.act_as('b7000000-0000-0000-0000-00000000000b'); set local role authenticated;
select throws_ok($$ select public.join_queue('quick_play') $$, 'P0001', null, 'a suspended player cannot queue');
select isnt(public.get_my_account_state() ->> 'suspended_until', null, 'the suspension is shown to the player');
select throws_ok($$ select public.admin_set_ban(auth.uid(), false) $$, '42501', null, 'players cannot call admin functions');
reset role;
select public.admin_set_suspension('b7000000-0000-0000-0000-00000000000b', null);
select public.admin_set_ban('c7000000-0000-0000-0000-00000000000c', true, 'test');
select pg_temp.act_as('c7000000-0000-0000-0000-00000000000c'); set local role authenticated;
select throws_ok($$ select public.join_queue('quick_play') $$, 'P0001', 'This account has been banned', 'a banned player cannot queue');
reset role;

-- =====================================================================
-- Account deletion keeps the opponent's debate
-- =====================================================================

update public.debates set ai_judgment = '{"reasoning":"kim_2 argued better than lee. kim_2''s point stood. Akim_2x is someone else."}'
 where id = (select v::uuid from t where k = 'debate');
select public.begin_account_deletion('a7000000-0000-0000-0000-00000000000a');
select pg_temp.act_as('a7000000-0000-0000-0000-00000000000a'); set local role authenticated;
select throws_ok($$ select public.join_queue('quick_play') $$, 'P0001', 'This account is being closed',
                 'a player closing their account cannot start new games');
reset role;
select is(public.finalize_account_deletion('a7000000-0000-0000-0000-00000000000a'), 'waiting_for_billing',
          'deletion waits until Stripe is cleared');
select public.mark_deletion_billing_cleared('a7000000-0000-0000-0000-00000000000a');
-- An open debate holds the deletion until it ends.
insert into public.debates (topic, player1_id, player2_id, player1_side, player2_side, current_turn, status, source, started_at, turn_started_at)
values ('Open', 'a7000000-0000-0000-0000-00000000000a', 'd7000000-0000-0000-0000-00000000000d', 'affirm', 'negate',
        'a7000000-0000-0000-0000-00000000000a', 'active', 'ranked', now(), now());
select is(public.finalize_account_deletion('a7000000-0000-0000-0000-00000000000a'), 'waiting_for_debate',
          'deletion waits for an open debate to end');
update public.debates set status = 'finished', ended_at = now() where topic = 'Open';
select is(private.finalize_pending_deletions(), 1, 'the scheduled job finishes it once the debate is over');
select is(public.finalize_account_deletion('a7000000-0000-0000-0000-00000000000a'), 'completed', 'finalizing again is harmless');

select is((select count(*)::int from auth.users where id = 'a7000000-0000-0000-0000-00000000000a'), 0,
          'the sign-in account (email, password, sessions) is gone');
select results_eq(
  $$ select username like 'former_player_%', deleted_at is not null from public.profiles
      where user_id = 'a7000000-0000-0000-0000-00000000000a' $$,
  $$ values (true, true) $$, 'the profile is kept with a neutral username');
select is((select count(*)::int from public.debate_messages m join public.debates d on d.id = m.debate_id
            where d.id = (select v::uuid from t where k = 'debate')), 1,
          'the opponent keeps the debate and its arguments');
select ok((select ai_judgment !~ '\mkim_2' and ai_judgment like '%Akim_2x%' and ai_judgment like '%former_player_%' and ai_judgment like '%lee%'
             from public.debates where id = (select v::uuid from t where k = 'debate')),
          'the username is replaced inside the saved verdict, and only that username');
select is((select count(*)::int from public.legal_acceptances where user_id = 'a7000000-0000-0000-0000-00000000000a'), 2,
          'acceptance records are kept');
select throws_ok($$ delete from public.profiles where user_id = 'b7000000-0000-0000-0000-00000000000b' $$, '23503', null,
                 'a profile with debates can never be deleted (no cascade to the opponent''s history)');

-- =====================================================================
-- Age check (off until states are listed)
-- =====================================================================

select pg_temp.act_as('b7000000-0000-0000-0000-00000000000b'); set local role authenticated;
select is((public.record_age_check(null, null) ->> 'allowed')::boolean, true, 'with no age-check states, nobody is asked');
reset role;
insert into public.age_check_states values ('MS');
insert into private.app_settings values ('region_token_secret', 'test-secret');
insert into t values ('ms_token', 'US-MS.' || extract(epoch from now())::bigint || '.' ||
  encode(extensions.hmac('US-MS.' || extract(epoch from now())::bigint, 'test-secret', 'sha256'), 'hex'));
insert into t values ('fl_token', 'US-FL.' || extract(epoch from now())::bigint || '.' ||
  encode(extensions.hmac('US-FL.' || extract(epoch from now())::bigint, 'test-secret', 'sha256'), 'hex'));
select pg_temp.act_as('b7000000-0000-0000-0000-00000000000b'); set local role authenticated;
select throws_ok($$ select public.join_queue('quick_play') $$, 'P0001', 'Confirm your age to keep playing',
                 'once active, players must complete the check before playing');
select throws_ok($$ select public.record_age_check('US-MS.1.deadbeef', true) $$, 'P0001', null, 'a forged token is refused');
select is((public.record_age_check((select v from t where k = 'fl_token'), null) ->> 'allowed')::boolean, true,
          'outside age-check states, no age is asked');
select throws_ok($$ select count(*) from public.age_checks $$, '42501', null, 'players cannot read age checks');
reset role;
select is((select state_code from public.age_checks where user_id = 'b7000000-0000-0000-0000-00000000000b'), null,
          'no location is stored for players outside age-check states');
select pg_temp.act_as('d7000000-0000-0000-0000-00000000000d'); set local role authenticated;
select throws_ok($$ select public.record_age_check((select v from t where k = 'ms_token'), null) $$, '22023', null,
                 'in an age-check state, the app is told to ask');
select is((public.record_age_check((select v from t where k = 'ms_token'), false) ->> 'allowed')::boolean, false,
          'an under-18 player in an age-check state is not allowed');
reset role;
select isnt((select ineligible_at from public.account_status where user_id = 'd7000000-0000-0000-0000-00000000000d'), null,
            'their account is marked ineligible');

select * from finish();
rollback;
