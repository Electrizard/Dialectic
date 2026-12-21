-- Stripe billing: only the service role may link customers or change premium,
-- and is_premium follows the stored subscription state. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, aud, role) values
  ('a0000000-0000-0000-0000-00000000000a', 'alice@test.local', now(), '{"username":"alice","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}', 'authenticated', 'authenticated'),
  ('b0000000-0000-0000-0000-00000000000b', 'bob@test.local',   null,  '{"username":"bob","terms_version":"draft-2026-12-20","privacy_version":"draft-2026-12-20"}',   'authenticated', 'authenticated');

-- ------------------------------------------------------------ API roles
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$ select * from public.billing_customers $$, '42501', null, 'anon cannot read billing');
select throws_ok($$ select public.link_stripe_customer('a0000000-0000-0000-0000-00000000000a', 'cus_x') $$,
  '42501', null, 'anon cannot link a customer');
reset role;

select set_config('request.jwt.claims',
  '{"role":"authenticated","sub":"a0000000-0000-0000-0000-00000000000a"}', true);
set local role authenticated;
select throws_ok($$ select * from public.billing_customers $$, '42501', null, 'user cannot read billing');
select throws_ok($$ insert into public.billing_customers (user_id, stripe_customer_id)
                    values ('a0000000-0000-0000-0000-00000000000a', 'cus_x') $$,
  '42501', null, 'user cannot insert billing rows');
select throws_ok($$ select public.link_stripe_customer('a0000000-0000-0000-0000-00000000000a', 'cus_x') $$,
  '42501', null, 'user cannot link a customer');
select throws_ok($$ select public.apply_stripe_subscription('cus_x', 'sub_x', 'active', now(), now()) $$,
  '42501', null, 'user cannot grant premium through billing');
select throws_ok($$ select public.get_stripe_customer('a0000000-0000-0000-0000-00000000000a') $$,
  '42501', null, 'user cannot look up customer IDs');
select throws_ok($$ select public.find_confirmed_user_by_email('alice@test.local') $$,
  '42501', null, 'user cannot look up accounts by email');
reset role;

-- ------------------------------------------------------------ service role
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

select is(public.link_stripe_customer('a0000000-0000-0000-0000-00000000000a', 'cus_alice'),
  'cus_alice', 'link stores the customer');
select is(public.link_stripe_customer('a0000000-0000-0000-0000-00000000000a', 'cus_other'),
  'cus_alice', 'first link wins');
select throws_ok($$ select public.link_stripe_customer('b0000000-0000-0000-0000-00000000000b', 'cus_alice') $$,
  '23505', null, 'a customer cannot be linked to a second user');
select throws_ok($$ select public.link_stripe_customer('b0000000-0000-0000-0000-00000000000b', 'not a customer') $$,
  '22023', null, 'customer IDs are validated');
select is(public.get_stripe_customer('a0000000-0000-0000-0000-00000000000a'), 'cus_alice', 'lookup returns the link');

select is(public.find_confirmed_user_by_email('ALICE@test.local'),
  'a0000000-0000-0000-0000-00000000000a'::uuid, 'confirmed email matches, case-insensitively');
select is(public.find_confirmed_user_by_email('bob@test.local'), null, 'unconfirmed email does not match');
select is(public.find_confirmed_user_by_email('nobody@test.local'), null, 'unknown email does not match');

select is(public.apply_stripe_subscription('cus_unknown', 'sub_x', 'active', now(), now()),
  null, 'unknown customer changes nothing');

select is(public.apply_stripe_subscription('cus_alice', 'sub_1', 'active', now() + interval '30 days', '2026-12-16 10:00'),
  'a0000000-0000-0000-0000-00000000000a'::uuid, 'active subscription is applied');
select ok((select is_premium from public.profiles where user_id = 'a0000000-0000-0000-0000-00000000000a'),
  'active grants premium');

-- An older read arriving late does not undo a newer one.
select public.apply_stripe_subscription('cus_alice', 'sub_1', 'incomplete', null, '2026-12-16 09:59');
select ok((select is_premium from public.profiles where user_id = 'a0000000-0000-0000-0000-00000000000a'),
  'stale read is ignored');

select public.apply_stripe_subscription('cus_alice', 'sub_1', 'past_due', now(), '2026-12-16 10:01');
select ok(not (select is_premium from public.profiles where user_id = 'a0000000-0000-0000-0000-00000000000a'),
  'past_due removes premium');

select public.apply_stripe_subscription('cus_alice', 'sub_1', 'trialing', now(), '2026-12-16 10:02');
select ok((select is_premium from public.profiles where user_id = 'a0000000-0000-0000-0000-00000000000a'),
  'trialing grants premium');

select public.apply_stripe_subscription('cus_alice', null, null, null, '2026-12-16 10:03');
select ok(not (select is_premium from public.profiles where user_id = 'a0000000-0000-0000-0000-00000000000a'),
  'no subscription removes premium');
select is((select subscription_status from public.billing_customers where user_id = 'a0000000-0000-0000-0000-00000000000a'),
  null, 'state is stored');

reset role;
select * from finish();
rollback;
