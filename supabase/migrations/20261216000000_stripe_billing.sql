-- Stripe billing: the webhook is the source of truth for is_premium.
--
-- Before this migration the browser asked check-subscription on every sign-in,
-- which looked the Stripe customer up by email and set is_premium from that.
-- Now each user is linked to one Stripe customer ID, stored here, and
-- is_premium changes only through apply_stripe_subscription(), which the
-- stripe-webhook and check-subscription Edge Functions call with the service
-- role after reading the subscription from Stripe.

create table public.billing_customers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null unique,
  stripe_subscription_id text,
  subscription_status text,
  current_period_end timestamptz,
  -- When the Edge Function read this state from Stripe; an older read never
  -- overwrites a newer one.
  synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Server only: no policies, no grants to API roles. Opponents can read each
-- other's profiles, so the Stripe IDs are kept out of public.profiles.
alter table public.billing_customers enable row level security;
revoke all on table public.billing_customers from public, anon, authenticated;

-- Statuses that grant premium. past_due, unpaid, incomplete, canceled and
-- paused do not.
create or replace function private.is_premium_status(p_status text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(p_status in ('active', 'trialing'), false);
$$;

-- Link a user to a Stripe customer. The first link wins: returns the customer
-- ID now stored for the user (which may differ from p_customer_id if another
-- request linked one first). A customer already linked to someone else is an error.
create or replace function public.link_stripe_customer(p_user_id uuid, p_customer_id text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
  stored text;
begin
  if p_user_id is null or coalesce(p_customer_id, '') !~ '^cus_[A-Za-z0-9]+$' then
    raise exception 'Invalid user or customer' using errcode = '22023';
  end if;

  select user_id into owner from public.billing_customers where stripe_customer_id = p_customer_id;
  if found and owner <> p_user_id then
    raise exception 'Stripe customer is linked to another user' using errcode = '23505';
  end if;

  insert into public.billing_customers (user_id, stripe_customer_id)
  values (p_user_id, p_customer_id)
  on conflict (user_id) do nothing;

  select stripe_customer_id into stored from public.billing_customers where user_id = p_user_id;
  return stored;
end;
$$;

-- Record a customer's subscription state as just read from Stripe and set
-- is_premium to match. Returns the user ID, or null if the customer is not
-- linked to anyone (the caller links it first when it can).
create or replace function public.apply_stripe_subscription(
  p_customer_id text,
  p_subscription_id text,
  p_status text,
  p_current_period_end timestamptz,
  p_synced_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.billing_customers;
begin
  select * into b from public.billing_customers where stripe_customer_id = p_customer_id for update;
  if not found then
    return null;
  end if;

  if b.synced_at is not null and p_synced_at < b.synced_at then
    return b.user_id; -- a newer read already landed
  end if;

  update public.billing_customers
     set stripe_subscription_id = p_subscription_id,
         subscription_status = p_status,
         current_period_end = p_current_period_end,
         synced_at = p_synced_at,
         updated_at = now()
   where user_id = b.user_id;

  update public.profiles
     set is_premium = private.is_premium_status(p_status)
   where user_id = b.user_id
     and is_premium is distinct from private.is_premium_status(p_status);

  return b.user_id;
end;
$$;

-- The customer linked to a user, or null.
create or replace function public.get_stripe_customer(p_user_id uuid)
returns text
language sql stable
security definer
set search_path = ''
as $$
  select stripe_customer_id from public.billing_customers where user_id = p_user_id;
$$;

-- The user with this confirmed email, or null. Used to link Stripe customers
-- created before customer IDs were stored. Unconfirmed emails never match, so
-- signing up with a subscriber's address cannot claim their plan.
create or replace function public.find_confirmed_user_by_email(p_email text)
returns uuid
language sql stable
security definer
set search_path = ''
as $$
  select id from auth.users
   where lower(email) = lower(p_email) and email_confirmed_at is not null
   limit 1;
$$;

revoke execute on function
  public.find_confirmed_user_by_email(text),
  public.link_stripe_customer(uuid, text),
  public.apply_stripe_subscription(text, text, text, timestamptz, timestamptz),
  public.get_stripe_customer(uuid)
  from public, anon, authenticated;

grant execute on function
  public.find_confirmed_user_by_email(text),
  public.link_stripe_customer(uuid, text),
  public.apply_stripe_subscription(text, text, text, timestamptz, timestamptz),
  public.get_stripe_customer(uuid)
  to service_role;

grant select, insert, update, delete on table public.billing_customers to service_role;
