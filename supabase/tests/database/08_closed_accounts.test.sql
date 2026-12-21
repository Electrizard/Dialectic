-- A closed account's leftover access token opens nothing; billing helpers are
-- for the service role only.
-- One transaction, rolled back at the end. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

create function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', uid::text, true);
$$;

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a8000000-0000-0000-0000-00000000000a', 'ora@test.local', '{"username":"ora","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated'),
  ('b8000000-0000-0000-0000-00000000000b', 'pat@test.local', '{"username":"pat","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated');
delete from public.matchmaking_queue;
insert into public.billing_customers (user_id, stripe_customer_id) values ('a8000000-0000-0000-0000-00000000000a', 'cus_ora');

-- Before closing: ora is an ordinary player.
select pg_temp.act_as('a8000000-0000-0000-0000-00000000000a'); set local role authenticated;
select is((select username from public.get_my_profile()), 'ora', 'an open account reads its profile');
select is((select count(*)::int from public.profiles where user_id = auth.uid()), 1, 'and its row in profiles');
reset role;

select is(public.billing_account_state('cus_ora') ->> 'deletion_requested_at', null, 'no closure requested yet');

-- Close it (as delete-account does).
select public.begin_account_deletion('a8000000-0000-0000-0000-00000000000a', 'user');
select isnt(public.billing_account_state('cus_ora') ->> 'deletion_requested_at', null, 'the webhook sees the closure request');
select is(public.billing_account_state('cus_ora') ->> 'user_id', 'a8000000-0000-0000-0000-00000000000a', 'and whose customer it is');
select throws_ok($$ select public.assert_can_purchase('a8000000-0000-0000-0000-00000000000a') $$, 'P0001', null,
                 'a closing account cannot buy Premium');
select public.mark_deletion_billing_cleared('a8000000-0000-0000-0000-00000000000a');
select is(public.finalize_account_deletion('a8000000-0000-0000-0000-00000000000a'), 'completed', 'the account is closed');
select isnt(public.billing_account_state('cus_ora') ->> 'deletion_requested_at', null,
            'the request stays visible after closing, so later charges are still refunded');

-- The old token: every read and RPC is refused.
select pg_temp.act_as('a8000000-0000-0000-0000-00000000000a'); set local role authenticated;
select throws_ok($$ select public.get_my_profile() $$, '42501', 'This account has been closed', 'a closed account''s RPCs are refused');
select is((select count(*)::int from public.profiles), 0, 'a closed account reads no profiles');
select is((select count(*)::int from public.debates), 0, 'or debates');
reset role;

-- pat is unaffected.
select pg_temp.act_as('b8000000-0000-0000-0000-00000000000b'); set local role authenticated;
select is((select username from public.get_my_profile()), 'pat', 'other players are unaffected');

-- Service-role helpers are not callable by players.
select throws_ok($$ select public.billing_account_state('cus_ora') $$, '42501', null, 'players cannot read billing state');
select throws_ok($$ select public.admin_release_judgment(gen_random_uuid()) $$, '42501', null, 'players cannot release held verdicts');
reset role;

select * from finish();
rollback;
