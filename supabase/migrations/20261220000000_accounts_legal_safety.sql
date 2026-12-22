-- Accounts, legal acceptance and player safety: what the Terms of Service and
-- Privacy Policy promise, enforced on the server.
--
--   1. Legal document versions and acceptances (a new user accepts at sign-up;
--      an existing user must accept a new version before playing again).
--   2. Account status: suspensions, bans, ineligible accounts.
--   3. Reports, blocks and automatic moderation flags.
--   4. Username rules and a contact-detail filter for arguments and propositions.
--   5. Profiles: opponents may read only the public columns.
--   6. Account deletion that keeps opponents' debates (no more cascades).
--   7. Records the billing functions keep: checkout consents, Stripe events, alerts.
--   8. The age check for states whose laws require one (off until states are listed).
--   9. Admin functions for the service role (run from the SQL editor or Edge Functions).
--
-- Every gameplay write already goes through SECURITY DEFINER RPCs; the checks here
-- are BEFORE INSERT triggers on the tables those RPCs write, so no RPC can skip them.

-- =========================================================================
-- 0. Settings (server only)
-- =========================================================================

create table private.app_settings (
  key text primary key,
  value text not null
);
comment on table private.app_settings is
  'Server-only settings. region_token_secret: shared with the Vercel /api/region function (age check).';

-- =========================================================================
-- 1. Legal documents and acceptances
-- =========================================================================

create table public.legal_documents (
  kind text not null check (kind in ('terms', 'privacy')),
  version text not null check (version ~ '^[a-z0-9][a-z0-9.-]{2,39}$'),
  effective_at timestamptz not null,
  -- false for small fixes that don't need players to accept again
  requires_acceptance boolean not null default true,
  primary key (kind, version)
);

-- The drafts in legal/. At publication, add a row per document with the final
-- version (the same string as the document's "Version:" line) and effective date.
insert into public.legal_documents (kind, version, effective_at) values
  ('terms', 'draft-2026-12-20', '2026-12-20T00:00:00Z'),
  ('privacy', 'draft-2026-12-20', '2026-12-20T00:00:00Z');

create table public.legal_acceptances (
  id bigint generated always as identity primary key,
  -- no foreign key: acceptance records are kept after an account is closed
  user_id uuid not null,
  terms_version text not null,
  privacy_version text not null,
  accepted_at timestamptz not null default now(),
  source text not null default 'app' check (source in ('signup', 'app'))
);
create index legal_acceptances_user_idx on public.legal_acceptances (user_id, accepted_at desc);

-- The version players are shown now (the latest in effect).
create or replace function private.current_legal_version(p_kind text)
returns text
language sql stable
set search_path = ''
as $$
  select version from public.legal_documents
   where kind = p_kind and effective_at <= now()
   order by effective_at desc, version desc
   limit 1;
$$;

-- True if the user has accepted versions at least as recent as the latest
-- version of each document that requires acceptance.
create or replace function private.has_accepted_current(p_user uuid)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select 1
      from public.legal_acceptances a
      join public.legal_documents t on t.kind = 'terms' and t.version = a.terms_version
      join public.legal_documents p on p.kind = 'privacy' and p.version = a.privacy_version
     where a.user_id = p_user
       and t.effective_at >= coalesce((select max(effective_at) from public.legal_documents
                                        where kind = 'terms' and requires_acceptance and effective_at <= now()), '-infinity')
       and p.effective_at >= coalesce((select max(effective_at) from public.legal_documents
                                        where kind = 'privacy' and requires_acceptance and effective_at <= now()), '-infinity')
  );
$$;

-- Accept the current versions. The client sends the versions it displayed, so a
-- player can never accept a version they weren't shown.
create or replace function public.accept_legal_documents(p_terms_version text, p_privacy_version text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
begin
  if p_terms_version is distinct from private.current_legal_version('terms')
     or p_privacy_version is distinct from private.current_legal_version('privacy') then
    raise exception 'These documents have been updated. Reload the page to see the current versions.'
      using errcode = 'P0001', hint = 'legal_version_changed';
  end if;
  insert into public.legal_acceptances (user_id, terms_version, privacy_version, source)
  values (uid, p_terms_version, p_privacy_version, 'app');
  return true;
end;
$$;

-- =========================================================================
-- 2. Account status
-- =========================================================================

create table public.account_status (
  user_id uuid primary key,
  suspended_until timestamptz,
  banned_at timestamptz,
  -- e.g. a player under 18 in an age-check state, or under 13: can't play
  ineligible_at timestamptz,
  note text,
  updated_at timestamptz not null default now()
);

create table public.account_deletions (
  user_id uuid primary key,
  requested_at timestamptz not null default now(),
  requested_by text not null default 'user' check (requested_by in ('user', 'admin')),
  -- set once every Stripe subscription is canceled (or there was none)
  billing_cleared_at timestamptz,
  completed_at timestamptz,
  -- kept only until completion, to replace it inside saved verdicts
  former_username text,
  attempts integer not null default 0,
  last_error text
);

alter table public.profiles add column if not exists deleted_at timestamptz;

-- =========================================================================
-- 8 (early). Age check: needed by private.assert_can_play
-- =========================================================================

-- Two-letter state codes whose law requires an age check (see legal/internal).
-- Empty means the check is off: nobody is asked. Fill it only after legal review.
create table public.age_check_states (
  state_code text primary key check (state_code ~ '^[A-Z]{2}$')
);

create table public.age_checks (
  user_id uuid primary key,
  -- null unless the player was in an age-check state
  state_code text,
  confirmed_adult boolean,
  checked_at timestamptz not null default now()
);

create or replace function private.age_check_active()
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (select 1 from public.age_check_states);
$$;

-- =========================================================================
-- 2b. The one gate every new game passes
-- =========================================================================

create or replace function private.assert_can_play(p_user uuid)
returns void
language plpgsql stable
set search_path = ''
as $$
declare
  p public.profiles;
  s public.account_status;
begin
  select * into p from public.profiles where user_id = p_user;
  if not found or p.deleted_at is not null then
    raise exception 'This account has been closed' using errcode = 'P0001', hint = 'account_closed';
  end if;
  if exists (select 1 from public.account_deletions where user_id = p_user and completed_at is null) then
    raise exception 'This account is being closed' using errcode = 'P0001', hint = 'account_closing';
  end if;
  select * into s from public.account_status where user_id = p_user;
  if found then
    if s.banned_at is not null then
      raise exception 'This account has been banned' using errcode = 'P0001', hint = 'account_banned';
    end if;
    if s.ineligible_at is not null then
      raise exception 'This account can''t be used' using errcode = 'P0001', hint = 'account_ineligible';
    end if;
    if s.suspended_until > now() then
      raise exception 'This account is suspended until %', to_char(s.suspended_until at time zone 'UTC', 'FMMonth FMDD, YYYY HH24:MI "UTC"')
        using errcode = 'P0001', hint = 'account_suspended';
    end if;
  end if;
  if not private.has_accepted_current(p_user) then
    raise exception 'Accept the updated Terms of Service and Privacy Policy to keep playing'
      using errcode = 'P0001', hint = 'legal_acceptance_required';
  end if;
  if private.age_check_active() and not exists (select 1 from public.age_checks where user_id = p_user) then
    raise exception 'Confirm your age to keep playing' using errcode = 'P0001', hint = 'age_check_required';
  end if;
end;
$$;

-- =========================================================================
-- 3. Blocks, reports and moderation flags
-- =========================================================================

create table public.blocks (
  blocker_id uuid not null,
  blocked_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

create or replace function private.is_blocked_pair(a uuid, b uuid)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (select 1 from public.blocks
                  where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a));
$$;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'player' check (source in ('player', 'automatic')),
  reporter_id uuid,
  reported_user_id uuid,
  debate_id uuid,
  reason text not null check (reason in (
    'harassment', 'hate', 'sexual', 'minor_safety', 'self_harm', 'threat',
    'personal_info', 'cheating', 'spam', 'username', 'verdict', 'other')),
  details text check (char_length(details) <= 1000),
  -- automatic flags: what OpenAI's moderation check returned
  categories jsonb,
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  resolution text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check (source = 'automatic' or reporter_id is not null)
);
create index reports_open_idx on public.reports (status, created_at) where status = 'open';

-- True if the two players have shared a debate (you can only block or report
-- someone you've met, so these RPCs can't be used to probe other accounts).
create or replace function private.have_debated(a uuid, b uuid)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (select 1 from public.debates
                  where (player1_id = a and player2_id = b) or (player1_id = b and player2_id = a));
$$;

create or replace function public.block_player(p_user_id uuid)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
begin
  if p_user_id is null or p_user_id = uid then
    raise exception 'You can''t block this player' using errcode = '22023';
  end if;
  if not private.have_debated(uid, p_user_id) then
    raise exception 'You can only block players you''ve debated' using errcode = 'P0001';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (uid, p_user_id)
  on conflict do nothing;
  return true;
end;
$$;

create or replace function public.unblock_player(p_user_id uuid)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.blocks where blocker_id = private.require_user() and blocked_id = p_user_id;
  return found;
end;
$$;

create or replace function public.get_my_blocks()
returns table (user_id uuid, username text, blocked_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select b.blocked_id, p.username, b.created_at
    from public.blocks b
    left join public.profiles p on p.user_id = b.blocked_id
   where b.blocker_id = (select private.require_user())
   order by b.created_at desc;
$$;

-- Report the other player in one of your debates (or their username, or the
-- verdict). At most 20 reports a day per player.
create or replace function public.report_player(p_debate_id uuid, p_reason text, p_details text default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  d public.debates;
  other uuid;
  new_id uuid;
begin
  select * into d from public.debates where id = p_debate_id;
  if not found or uid not in (d.player1_id, d.player2_id) then
    raise exception 'Debate not found' using errcode = 'P0002';
  end if;
  if p_reason is null or p_reason not in (
       'harassment', 'hate', 'sexual', 'minor_safety', 'self_harm', 'threat',
       'personal_info', 'cheating', 'spam', 'username', 'verdict', 'other') then
    raise exception 'Choose a reason' using errcode = '22023';
  end if;
  if char_length(coalesce(p_details, '')) > 1000 then
    raise exception 'Keep the details under 1,000 characters' using errcode = '22023';
  end if;
  if (select count(*) from public.reports
       where reporter_id = uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You''ve sent a lot of reports today. Try again tomorrow. If someone is in danger, call 911.'
      using errcode = 'P0001';
  end if;
  other := case when d.player1_id = uid then d.player2_id else d.player1_id end;
  insert into public.reports (source, reporter_id, reported_user_id, debate_id, reason, details)
  values ('player', uid, case when p_reason = 'verdict' then null else other end, d.id, p_reason,
          nullif(btrim(p_details), ''))
  returning id into new_id;
  return new_id;
end;
$$;

-- An automatic flag from the judge's moderation check (service role only).
create or replace function public.record_moderation_flag(p_debate_id uuid, p_target text, p_categories jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if p_target not in ('transcript', 'verdict') then
    raise exception 'Unknown target' using errcode = '22023';
  end if;
  insert into public.reports (source, debate_id, reason, details, categories)
  values ('automatic', p_debate_id,
          case when p_target = 'verdict' then 'verdict' else 'other' end,
          'Automatic moderation flag on the ' || p_target, p_categories)
  returning id into new_id;
  return new_id;
end;
$$;

-- =========================================================================
-- 4. Usernames and contact details
-- =========================================================================

-- Rules for new and changed usernames (existing ones are left as they are):
-- 3-24 letters, digits or underscores; not reserved; no slurs.
create or replace function private.username_problem(p_name text)
returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  n text := lower(coalesce(p_name, ''));
begin
  if p_name !~ '^[A-Za-z0-9_]{3,24}$' then
    return 'Usernames are 3 to 24 letters, numbers or underscores';
  end if;
  if n ~ '^(admin|administrator|mod|moderator|support|dialectic|system|staff|official|judge|root|null|undefined)'
     or n like 'former_player%' then
    return 'That username is reserved';
  end if;
  -- A short list of slurs; usernames are public, arguments are moderated separately.
  if n ~ '(nigg|fagg|faggot|kike|spic[^e]|chink|tranny|retard|wetback|gook|coon)' then
    return 'Choose a different username';
  end if;
  return null;
end;
$$;

create or replace function private.check_username()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  problem text;
begin
  -- Account deletion sets its own neutral label.
  if current_setting('dialectic.system_write', true) = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' or new.username is distinct from old.username then
    problem := private.username_problem(new.username);
    if problem is not null then
      raise exception '%', problem using errcode = '22023', hint = 'username_invalid';
    end if;
    if exists (select 1 from public.profiles
                where lower(username) = lower(new.username) and user_id <> new.user_id) then
      raise exception 'That username is taken' using errcode = '23505', hint = 'username_taken';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_check_username
  before insert or update of username on public.profiles
  for each row execute function private.check_username();

-- Email addresses and US-style phone numbers. Links are allowed (sources).
create or replace function private.contains_contact_details(p_text text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(
    p_text ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}'
    or p_text ~ '(^|[^0-9])(\+?1[ .-]?)?\(?[2-9][0-9]{2}\)?[ .-]?[0-9]{3}[ .-]?[0-9]{4}([^0-9]|$)',
    false);
$$;

-- =========================================================================
-- 2c / 4b. Triggers on the tables the game RPCs write
-- =========================================================================

create or replace function private.queue_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform private.assert_can_play(new.user_id);
  return new;
end;
$$;

create trigger matchmaking_queue_guard
  before insert or update on public.matchmaking_queue
  for each row execute function private.queue_guard();

create or replace function private.custom_game_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.assert_can_play(new.creator_id);
  end if;
  if (tg_op = 'INSERT' or new.topic is distinct from old.topic)
     and private.contains_contact_details(new.topic)
     and current_setting('dialectic.system_write', true) is distinct from 'on' then
    raise exception 'Remove contact details (email addresses or phone numbers) from the proposition'
      using errcode = '22023', hint = 'contact_details';
  end if;
  return new;
end;
$$;

create trigger custom_games_guard
  before insert or update of topic on public.custom_games
  for each row execute function private.custom_game_guard();

-- Private debates: both players must be allowed to play, and neither may have
-- blocked the other. (Ranked pairs are checked when queued; try_match skips
-- blocked pairs.)
create or replace function private.debate_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.source = 'custom' then
    perform private.assert_can_play(new.player2_id);
    perform private.assert_can_play(new.player1_id);
    if private.is_blocked_pair(new.player1_id, new.player2_id) then
      raise exception 'You can''t join this debate' using errcode = 'P0001', hint = 'blocked';
    end if;
  end if;
  return new;
end;
$$;

create trigger debates_guard
  before insert on public.debates
  for each row execute function private.debate_guard();

alter table public.debate_messages add column if not exists redacted_at timestamptz;

create or replace function private.message_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.contains_contact_details(new.message) then
    raise exception 'Remove contact details (email addresses or phone numbers) before sending'
      using errcode = '22023', hint = 'contact_details';
  end if;
  return new;
end;
$$;

create trigger debate_messages_guard
  before insert on public.debate_messages
  for each row execute function private.message_guard();

-- Blocked pairs are never matched in ranked play: try_match as before, plus the
-- is_blocked_pair condition.
create or replace function public.try_match()
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  me public.matchmaking_queue;
  opp public.matchmaking_queue;
  existing uuid;
  new_id uuid;
  v_topic text;
  me_side text;
  opp_side text;
begin
  perform pg_advisory_xact_lock(hashtext('dialectic.matchmaking'));

  select id into existing from public.debates
   where status in ('waiting', 'active') and uid in (player1_id, player2_id)
   limit 1;
  if found then
    delete from public.matchmaking_queue where user_id = uid;
    return existing;
  end if;

  select * into me from public.matchmaking_queue where user_id = uid;
  if not found then
    return null;
  end if;

  select q.* into opp
    from public.matchmaking_queue q
   where q.user_id <> uid
     and not private.has_open_debate(q.user_id)
     and not private.is_blocked_pair(uid, q.user_id)
     and (
       (me.queue_type = 'choose_topic' and q.queue_type = 'choose_topic'
          and q.topic = me.topic
          and not (q.side = me.side and q.side <> 'any'))
       or (me.queue_type <> q.queue_type)
       or (me.queue_type = 'quick_play' and q.queue_type = 'quick_play')
     )
   order by
     case
       when me.queue_type = 'choose_topic' and q.queue_type = 'choose_topic' then 0
       when me.queue_type <> q.queue_type then 1
       else 2
     end,
     abs(q.elo_rating - me.elo_rating),
     q.created_at
   limit 1;
  if not found then
    return null;
  end if;

  if me.queue_type = 'choose_topic' and opp.queue_type = 'choose_topic' then
    v_topic := me.topic;
    if me.side = 'any' and opp.side = 'any' then
      me_side := case when random() < 0.5 then 'affirm' else 'negate' end;
    elsif me.side = 'any' then
      me_side := case when opp.side = 'affirm' then 'negate' else 'affirm' end;
    else
      me_side := me.side;
    end if;
  elsif me.queue_type = 'choose_topic' then
    v_topic := me.topic;
    me_side := case when me.side in ('affirm', 'negate') then me.side
                    when random() < 0.5 then 'affirm' else 'negate' end;
  elsif opp.queue_type = 'choose_topic' then
    v_topic := opp.topic;
    opp_side := case when opp.side in ('affirm', 'negate') then opp.side
                     when random() < 0.5 then 'affirm' else 'negate' end;
    me_side := case when opp_side = 'affirm' then 'negate' else 'affirm' end;
  else
    select proposition into v_topic from public.debate_topics where active order by random() limit 1;
    if v_topic is null then
      raise exception 'No debate topics are available' using errcode = 'P0001';
    end if;
    me_side := case when random() < 0.5 then 'affirm' else 'negate' end;
  end if;
  opp_side := case when me_side = 'affirm' then 'negate' else 'affirm' end;

  insert into public.debates (topic, player1_id, player2_id, player1_side, player2_side,
                              current_turn, status, source, started_at, turn_started_at)
  values (v_topic, opp.user_id, uid, opp_side, me_side,
          case when me_side = 'affirm' then uid else opp.user_id end,
          'active', 'ranked', now(), now())
  returning id into new_id;

  delete from public.matchmaking_queue where user_id in (uid, opp.user_id);

  update public.profiles
     set debates_today = case when last_debate_played_at = current_date then debates_today + 1 else 1 end,
         last_debate_played_at = current_date,
         total_debates = total_debates + 1
   where user_id in (uid, opp.user_id);

  return new_id;
end;
$$;

-- Closed accounts don't appear on the leaderboard.
create or replace function public.get_leaderboard(p_limit integer default 50)
returns table (
  rank bigint, username text, elo_rating integer,
  wins integer, losses integer, ties integer, games integer, is_me boolean
)
language sql stable
security definer
set search_path = ''
as $$
  with ranked as (
    select rank() over (order by p.elo_rating desc) as rank,
           p.username, p.elo_rating, p.wins, p.losses, p.ties,
           p.wins + p.losses + p.ties as games,
           p.user_id = (select private.require_user()) as is_me,
           p.created_at
      from public.profiles p
     where p.wins + p.losses + p.ties >= private.leaderboard_min_games()
       and p.deleted_at is null
  )
  select rank, username, elo_rating, wins, losses, ties, games, is_me
    from ranked
   where rank <= least(greatest(coalesce(p_limit, 50), 1), 100) or is_me
   order by rank, created_at;
$$;

-- =========================================================================
-- 5. Profiles: opponents see only public columns
-- =========================================================================

-- Before: any player who shared a debate or invite could read every column,
-- including is_premium, debates_today, last_debate_played_at and created_at.
-- The player's own full profile comes from get_my_profile().
revoke select on table public.profiles from authenticated;
grant select (user_id, username, elo_rating, wins, losses, ties, total_debates)
  on table public.profiles to authenticated;

-- =========================================================================
-- 1b. Sign-up records the acceptance the sign-up form collected
-- =========================================================================

-- The sign-up form sends the versions it showed; the timestamp is the server's.
-- A sign-up without them (or with outdated ones) simply has no acceptance yet,
-- and the app asks before the first game.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_terms text := new.raw_user_meta_data ->> 'terms_version';
  v_privacy text := new.raw_user_meta_data ->> 'privacy_version';
begin
  insert into public.profiles (user_id, username, elo_rating)
  values (new.id,
          coalesce(new.raw_user_meta_data ->> 'username', 'user_' || substring(new.id::text from 1 for 8)),
          1200);
  if v_terms is not null and v_terms = private.current_legal_version('terms')
     and v_privacy is not null and v_privacy = private.current_legal_version('privacy') then
    insert into public.legal_acceptances (user_id, terms_version, privacy_version, source)
    values (new.id, v_terms, v_privacy, 'signup');
  end if;
  return new;
end;
$$;

-- =========================================================================
-- 6. Account deletion that keeps opponents' debates
-- =========================================================================

-- Before: deleting the auth user cascaded to profiles, then to every debate and
-- message the player took part in (the opponent's history too), and to
-- billing_customers while Stripe kept billing. Now nothing cascades from
-- auth.users: the profile becomes a tombstone with a neutral username.
alter table public.profiles drop constraint if exists profiles_user_id_fkey;
alter table public.billing_customers drop constraint if exists billing_customers_user_id_fkey;

-- Debates and messages can never be removed by deleting a profile.
alter table public.debates drop constraint debates_player1_id_fkey,
  add constraint debates_player1_id_fkey foreign key (player1_id) references public.profiles (user_id) on delete restrict;
alter table public.debates drop constraint debates_player2_id_fkey,
  add constraint debates_player2_id_fkey foreign key (player2_id) references public.profiles (user_id) on delete restrict;
alter table public.debate_messages drop constraint debate_messages_user_id_fkey,
  add constraint debate_messages_user_id_fkey foreign key (user_id) references public.profiles (user_id) on delete restrict;

-- Start closing an account (service role: the delete-account Edge Function,
-- after checking the password, or an admin). Safe to call again. The player
-- leaves the queue, their open invites are canceled and they can't start new
-- games. Returns the deletion row as JSON.
create or replace function public.begin_account_deletion(p_user_id uuid, p_requested_by text default 'user')
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  d public.account_deletions;
  v_name text;
begin
  select username into v_name from public.profiles where user_id = p_user_id and deleted_at is null;
  if not found then
    select * into d from public.account_deletions where user_id = p_user_id;
    if found then
      return to_jsonb(d);
    end if;
    raise exception 'Account not found' using errcode = 'P0002';
  end if;

  insert into public.account_deletions (user_id, requested_by, former_username)
  values (p_user_id, coalesce(p_requested_by, 'user'), v_name)
  on conflict (user_id) do update set attempts = public.account_deletions.attempts + 1
  returning * into d;

  delete from public.matchmaking_queue where user_id = p_user_id;
  update public.custom_games set status = 'cancelled'
   where creator_id = p_user_id and status = 'waiting';
  return to_jsonb(d);
end;
$$;

-- Record that Stripe has nothing left to charge (service role).
create or replace function public.mark_deletion_billing_cleared(p_user_id uuid)
returns void
language sql security definer
set search_path = ''
as $$
  update public.account_deletions
     set billing_cleared_at = coalesce(billing_cleared_at, now()), last_error = null
   where user_id = p_user_id;
$$;

create or replace function public.record_deletion_error(p_user_id uuid, p_error text)
returns void
language sql security definer
set search_path = ''
as $$
  update public.account_deletions set last_error = left(p_error, 500) where user_id = p_user_id;
$$;

-- Finish closing an account once billing is cleared and no debate is open.
-- Returns 'completed', 'waiting_for_debate', 'waiting_for_billing' or
-- 'not_requested'. Safe to call again.
create or replace function public.finalize_account_deletion(p_user_id uuid)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  d public.account_deletions;
  old_name text;
  new_name text := 'former_player_' || substr(md5(p_user_id::text), 1, 8);
  pattern text;
begin
  select * into d from public.account_deletions where user_id = p_user_id for update;
  if not found then
    return 'not_requested';
  end if;
  if d.completed_at is not null then
    return 'completed';
  end if;
  if d.billing_cleared_at is null then
    return 'waiting_for_billing';
  end if;
  if private.has_open_debate(p_user_id) then
    return 'waiting_for_debate';
  end if;

  select username into old_name from public.profiles where user_id = p_user_id;
  old_name := coalesce(d.former_username, old_name);

  perform set_config('dialectic.system_write', 'on', true);

  -- The username inside saved verdicts (whole words only).
  if old_name is not null and char_length(old_name) >= 2 then
    pattern := '\m' || regexp_replace(old_name, '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g') || '\M';
    update public.debates
       set ai_judgment = regexp_replace(ai_judgment, pattern, new_name, 'g')
     where p_user_id in (player1_id, player2_id)
       and ai_judgment is not null
       and ai_judgment ~ pattern;
  end if;

  update public.profiles
     set username = new_name, is_premium = false, deleted_at = now()
   where user_id = p_user_id;

  delete from public.matchmaking_queue where user_id = p_user_id;
  delete from public.blocks where blocker_id = p_user_id or blocked_id = p_user_id;
  delete from public.age_checks where user_id = p_user_id;
  update public.custom_games set status = 'cancelled' where creator_id = p_user_id and status = 'waiting';

  -- Email, password and sessions. Nothing references auth.users any more.
  delete from auth.users where id = p_user_id;

  update public.account_deletions
     set completed_at = now(), former_username = null, last_error = null
   where user_id = p_user_id;
  return 'completed';
end;
$$;

-- Every few minutes: finish deletions that were waiting for a debate to end.
create or replace function private.finalize_pending_deletions()
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in select user_id from public.account_deletions
            where completed_at is null and billing_cleared_at is not null
  loop
    if public.finalize_account_deletion(r.user_id) = 'completed' then
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;

select cron.schedule('finalize-account-deletions', '*/5 * * * *',
                     $$select private.finalize_pending_deletions()$$);

-- The player's own account state, for the app.
create or replace function public.get_my_account_state()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  s public.account_status;
  d public.account_deletions;
begin
  select * into s from public.account_status where user_id = uid;
  select * into d from public.account_deletions where user_id = uid;
  return jsonb_build_object(
    'terms_version', private.current_legal_version('terms'),
    'privacy_version', private.current_legal_version('privacy'),
    'needs_acceptance', not private.has_accepted_current(uid),
    'suspended_until', case when s.suspended_until > now() then s.suspended_until end,
    'banned', s.banned_at is not null,
    'ineligible', s.ineligible_at is not null,
    'deletion_requested_at', case when d.completed_at is null then d.requested_at end,
    'age_check_required', private.age_check_active()
                          and not exists (select 1 from public.age_checks where user_id = uid)
  );
end;
$$;

-- =========================================================================
-- 7. Billing records (written by the Edge Functions with the service role)
-- =========================================================================

-- What the buyer agreed to before each checkout (California keeps proof for
-- 3 years, or 1 year after the subscription ends if later).
create table public.subscription_consents (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  consent_version text not null,
  disclosure text not null,
  checkout_session_id text,
  created_at timestamptz not null default now()
);
create index subscription_consents_user_idx on public.subscription_consents (user_id, created_at desc);

-- Stripe events already handled (idempotency for side effects such as refunds).
create table public.stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);

-- Things an admin must look at: disputes, refunds issued automatically, failures.
create table public.billing_alerts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('dispute', 'refund_after_deletion', 'refund_failed', 'deletion_billing_failed')),
  user_id uuid,
  stripe_object_id text,
  details text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- =========================================================================
-- 8. Age check (off until age_check_states has rows)
-- =========================================================================

-- p_region_token comes from the site's /api/region function, which signs the
-- region of the visitor's connection with region_token_secret:
--   token = '<country>-<region>.<unix seconds>.<hex hmac-sha256 of "<country>-<region>.<unix seconds>">'
-- Only the state (for age-check states) and the answer are stored.
create or replace function public.record_age_check(p_region_token text, p_is_adult boolean)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  secret text;
  parts text[];
  payload text;
  issued bigint;
  country text;
  region text;
  gated boolean;
begin
  if not private.age_check_active() then
    return jsonb_build_object('allowed', true);
  end if;
  select value into secret from private.app_settings where key = 'region_token_secret';
  parts := string_to_array(coalesce(p_region_token, ''), '.');
  if secret is null or array_length(parts, 1) <> 3 then
    raise exception 'We couldn''t check your location. Reload and try again.' using errcode = 'P0001', hint = 'region_unverified';
  end if;
  payload := parts[1] || '.' || parts[2];
  if encode(extensions.hmac(payload, secret, 'sha256'), 'hex') <> parts[3] then
    raise exception 'We couldn''t check your location. Reload and try again.' using errcode = 'P0001', hint = 'region_unverified';
  end if;
  issued := parts[2]::bigint;
  if abs(extract(epoch from now())::bigint - issued) > 600 then
    raise exception 'We couldn''t check your location. Reload and try again.' using errcode = 'P0001', hint = 'region_unverified';
  end if;
  country := split_part(parts[1], '-', 1);
  region := split_part(parts[1], '-', 2);
  gated := country = 'US' and exists (select 1 from public.age_check_states where state_code = region);

  if gated and p_is_adult is null then
    raise exception 'Tell us whether you''re 18 or older' using errcode = '22023';
  end if;

  insert into public.age_checks (user_id, state_code, confirmed_adult)
  values (uid, case when gated then region end, case when gated then p_is_adult end)
  on conflict (user_id) do update
     set state_code = excluded.state_code, confirmed_adult = excluded.confirmed_adult, checked_at = now();

  if gated and not p_is_adult then
    insert into public.account_status (user_id, ineligible_at, note)
    values (uid, now(), 'Under 18 in age-check state ' || region)
    on conflict (user_id) do update set ineligible_at = now(), note = excluded.note, updated_at = now();
    return jsonb_build_object('allowed', false, 'state', region);
  end if;
  return jsonb_build_object('allowed', true, 'state', case when gated then region end);
end;
$$;

-- =========================================================================
-- 9. Admin functions (service role only)
-- =========================================================================

create or replace function public.admin_set_suspension(p_user_id uuid, p_until timestamptz, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.account_status (user_id, suspended_until, note)
  values (p_user_id, p_until, p_note)
  on conflict (user_id) do update
     set suspended_until = excluded.suspended_until,
         note = coalesce(excluded.note, public.account_status.note), updated_at = now();
  if p_until > now() then
    delete from public.matchmaking_queue where user_id = p_user_id;
    update public.custom_games set status = 'cancelled' where creator_id = p_user_id and status = 'waiting';
  end if;
end;
$$;

create or replace function public.admin_set_ban(p_user_id uuid, p_banned boolean, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.account_status (user_id, banned_at, note)
  values (p_user_id, case when p_banned then now() end, p_note)
  on conflict (user_id) do update
     set banned_at = case when p_banned then coalesce(public.account_status.banned_at, now()) end,
         note = coalesce(excluded.note, public.account_status.note), updated_at = now();
  if p_banned then
    delete from public.matchmaking_queue where user_id = p_user_id;
    update public.custom_games set status = 'cancelled' where creator_id = p_user_id and status = 'waiting';
  end if;
end;
$$;

create or replace function public.admin_set_ineligible(p_user_id uuid, p_ineligible boolean, p_note text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.account_status (user_id, ineligible_at, note)
  values (p_user_id, case when p_ineligible then now() end, p_note)
  on conflict (user_id) do update
     set ineligible_at = case when p_ineligible then coalesce(public.account_status.ineligible_at, now()) end,
         note = coalesce(excluded.note, public.account_status.note), updated_at = now();
  if p_ineligible then
    delete from public.matchmaking_queue where user_id = p_user_id;
  end if;
end;
$$;

-- Replace an argument (e.g. a minor's removal request, or personal information).
-- The turn stays, so the opponent's debate still reads in order.
create or replace function public.admin_redact_message(p_message_id uuid, p_replacement text default '[Removed]')
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.debate_messages
     set message = coalesce(nullif(p_replacement, ''), '[Removed]'), redacted_at = now()
   where id = p_message_id;
  if not found then
    raise exception 'Message not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Replace a private debate's proposition (and its invite's).
create or replace function public.admin_redact_topic(p_debate_id uuid, p_replacement text default '[Removed]')
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform set_config('dialectic.system_write', 'on', true);
  update public.debates set topic = coalesce(nullif(p_replacement, ''), '[Removed]') where id = p_debate_id;
  if not found then
    raise exception 'Debate not found' using errcode = 'P0002';
  end if;
  update public.custom_games set topic = coalesce(nullif(p_replacement, ''), '[Removed]') where debate_id = p_debate_id;
end;
$$;

-- Replace text inside a saved verdict (e.g. a quoted personal detail).
create or replace function public.admin_replace_in_judgment(p_debate_id uuid, p_find text, p_replace text default '[Removed]')
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  n integer;
begin
  update public.debates set ai_judgment = replace(ai_judgment, p_find, coalesce(p_replace, '[Removed]'))
   where id = p_debate_id and ai_judgment like '%' || p_find || '%';
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.admin_set_username(p_user_id uuid, p_username text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.profiles set username = p_username where user_id = p_user_id;
  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.admin_resolve_report(p_report_id uuid, p_status text, p_resolution text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_status not in ('actioned', 'dismissed', 'open') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  update public.reports
     set status = p_status, resolution = p_resolution,
         resolved_at = case when p_status = 'open' then null else now() end
   where id = p_report_id;
end;
$$;

-- Everything Dialectic holds about a player, for an access request.
create or replace function public.admin_export_user(p_user_id uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at,
                                          'last_sign_in_at', u.last_sign_in_at)
                  from auth.users u where u.id = p_user_id),
    'profile', (select to_jsonb(p) from public.profiles p where p.user_id = p_user_id),
    'legal_acceptances', (select coalesce(jsonb_agg(to_jsonb(a) order by a.accepted_at), '[]')
                            from public.legal_acceptances a where a.user_id = p_user_id),
    'age_check', (select to_jsonb(c) from public.age_checks c where c.user_id = p_user_id),
    'account_status', (select to_jsonb(s) from public.account_status s where s.user_id = p_user_id),
    'subscription', (select jsonb_build_object('status', b.subscription_status, 'current_period_end', b.current_period_end)
                       from public.billing_customers b where b.user_id = p_user_id),
    'subscription_consents', (select coalesce(jsonb_agg(jsonb_build_object('version', c.consent_version,
                                     'disclosure', c.disclosure, 'at', c.created_at) order by c.created_at), '[]')
                                from public.subscription_consents c where c.user_id = p_user_id),
    'blocks', (select coalesce(jsonb_agg(b.blocked_id), '[]') from public.blocks b where b.blocker_id = p_user_id),
    'reports_made', (select coalesce(jsonb_agg(jsonb_build_object('debate_id', r.debate_id, 'reason', r.reason,
                            'details', r.details, 'at', r.created_at)), '[]')
                       from public.reports r where r.reporter_id = p_user_id),
    'debates', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', d.id, 'topic', d.topic, 'source', d.source, 'status', d.status,
                   'side', case when d.player1_id = p_user_id then d.player1_side else d.player2_side end,
                   'won', d.winner_id = p_user_id, 'started_at', d.started_at, 'ended_at', d.ended_at,
                   'verdict', d.ai_judgment,
                   'my_arguments', (select coalesce(jsonb_agg(jsonb_build_object('turn', m.turn_number,
                                       'text', m.message, 'at', m.created_at) order by m.turn_number), '[]')
                                      from public.debate_messages m where m.debate_id = d.id and m.user_id = p_user_id)
                 ) order by d.created_at), '[]')
                  from public.debates d where p_user_id in (d.player1_id, d.player2_id))
  );
$$;

-- =========================================================================
-- Privileges
-- =========================================================================

-- New tables are server only: RLS on with no policies, no grants to API roles.
alter table public.legal_documents enable row level security;
alter table public.legal_acceptances enable row level security;
alter table public.account_status enable row level security;
alter table public.account_deletions enable row level security;
alter table public.age_check_states enable row level security;
alter table public.age_checks enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.subscription_consents enable row level security;
alter table public.stripe_events enable row level security;
alter table public.billing_alerts enable row level security;

revoke all on table public.legal_documents, public.legal_acceptances, public.account_status,
                    public.account_deletions, public.age_check_states, public.age_checks,
                    public.blocks, public.reports, public.subscription_consents,
                    public.stripe_events, public.billing_alerts
  from public, anon, authenticated;
grant select, insert, update, delete on table public.legal_documents, public.legal_acceptances,
                    public.account_status, public.account_deletions, public.age_check_states,
                    public.age_checks, public.blocks, public.reports, public.subscription_consents,
                    public.stripe_events, public.billing_alerts
  to service_role;
revoke all on table private.app_settings from public, anon, authenticated;

-- Player RPCs.
revoke execute on function
  public.accept_legal_documents(text, text), public.block_player(uuid), public.unblock_player(uuid),
  public.get_my_blocks(), public.report_player(uuid, text, text), public.get_my_account_state(),
  public.record_age_check(text, boolean)
  from public, anon;
grant execute on function
  public.accept_legal_documents(text, text), public.block_player(uuid), public.unblock_player(uuid),
  public.get_my_blocks(), public.report_player(uuid, text, text), public.get_my_account_state(),
  public.record_age_check(text, boolean)
  to authenticated;

-- Server and admin RPCs.
revoke execute on function
  public.record_moderation_flag(uuid, text, jsonb), public.begin_account_deletion(uuid, text),
  public.mark_deletion_billing_cleared(uuid), public.record_deletion_error(uuid, text),
  public.finalize_account_deletion(uuid), public.admin_set_suspension(uuid, timestamptz, text),
  public.admin_set_ban(uuid, boolean, text), public.admin_set_ineligible(uuid, boolean, text),
  public.admin_redact_message(uuid, text), public.admin_redact_topic(uuid, text),
  public.admin_replace_in_judgment(uuid, text, text), public.admin_set_username(uuid, text),
  public.admin_resolve_report(uuid, text, text), public.admin_export_user(uuid)
  from public, anon, authenticated;
grant execute on function
  public.record_moderation_flag(uuid, text, jsonb), public.begin_account_deletion(uuid, text),
  public.mark_deletion_billing_cleared(uuid), public.record_deletion_error(uuid, text),
  public.finalize_account_deletion(uuid), public.admin_set_suspension(uuid, timestamptz, text),
  public.admin_set_ban(uuid, boolean, text), public.admin_set_ineligible(uuid, boolean, text),
  public.admin_redact_message(uuid, text), public.admin_redact_topic(uuid, text),
  public.admin_replace_in_judgment(uuid, text, text), public.admin_set_username(uuid, text),
  public.admin_resolve_report(uuid, text, text), public.admin_export_user(uuid)
  to service_role;

-- try_match and get_leaderboard keep their existing grants (create or replace).
