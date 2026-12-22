-- Closed accounts lose access at once, and helpers for the billing functions.
--
-- When an account is closed its auth user is deleted, but an access token it
-- already holds stays valid until it expires (up to an hour). These rules make
-- such a token useless: every RPC and every table read checks the profile.

create or replace function private.account_closed(p_user uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where user_id = p_user and deleted_at is not null);
$$;

-- Every player RPC starts with require_user().
create or replace function private.require_user()
returns uuid
language plpgsql stable
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'You must be signed in' using errcode = '42501';
  end if;
  if private.account_closed(uid) then
    raise exception 'This account has been closed' using errcode = '42501';
  end if;
  return uid;
end;
$$;

-- Table reads: a restrictive policy is ANDed with the existing ones.
create or replace function public.caller_account_open()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select not private.account_closed(auth.uid());
$$;
revoke execute on function public.caller_account_open() from public, anon;
grant execute on function public.caller_account_open() to authenticated;

create policy "Closed accounts read nothing" on public.profiles
  as restrictive for select to authenticated using (public.caller_account_open());
create policy "Closed accounts read nothing" on public.debates
  as restrictive for select to authenticated using (public.caller_account_open());
create policy "Closed accounts read nothing" on public.debate_messages
  as restrictive for select to authenticated using (public.caller_account_open());
create policy "Closed accounts read nothing" on public.matchmaking_queue
  as restrictive for select to authenticated using (public.caller_account_open());
create policy "Closed accounts read nothing" on public.custom_games
  as restrictive for select to authenticated using (public.caller_account_open());

-- Checkout: the same gate as starting a game (service role).
create or replace function public.assert_can_purchase(p_user_id uuid)
returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform private.assert_can_play(p_user_id);
end;
$$;

-- Who a Stripe customer belongs to, and whether they asked to close their
-- account (the webhook refunds charges made after that request).
create or replace function public.billing_account_state(p_customer_id text)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', b.user_id,
    'deletion_requested_at', d.requested_at
  )
    from public.billing_customers b
    left join public.account_deletions d on d.user_id = b.user_id
   where b.stripe_customer_id = p_customer_id;
$$;

-- A verdict held by the moderation check is shown again after review.
create or replace function public.admin_release_judgment(p_debate_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.debates
     set ai_judgment = (ai_judgment::jsonb - 'moderation_hold')::text
   where id = p_debate_id and ai_judgment is not null;
end;
$$;

revoke execute on function public.assert_can_purchase(uuid), public.billing_account_state(text),
                           public.admin_release_judgment(uuid)
  from public, anon, authenticated;
grant execute on function public.assert_can_purchase(uuid), public.billing_account_state(text),
                          public.admin_release_judgment(uuid)
  to service_role;
