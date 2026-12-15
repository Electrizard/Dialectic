-- One topic source.
--
-- Before this migration Quick Play drew from 10 topics written into
-- try_match(), Choose Topic showed the 30 in src/data/debate-prompts.json, and
-- join_queue() accepted any text as a topic. Now every ranked topic comes from
-- public.debate_topics: the topic list reads it, Quick Play draws a random
-- active topic from it, and join_queue() only accepts its propositions.
-- The 10 old Quick Play topics are retired; past debates keep their topic text.
-- Custom games still take a free-text topic.

create table public.debate_topics (
  id bigint generated always as identity primary key,
  sort_order integer not null,
  category text not null check (btrim(category) <> ''),
  question text not null check (btrim(question) <> ''),
  proposition text not null unique check (btrim(proposition) <> '' and char_length(proposition) <= 500),
  -- Inactive topics disappear from the list and Quick Play; past debates are unaffected.
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.debate_topics enable row level security;
revoke all on table public.debate_topics from public, anon, authenticated;
grant select on table public.debate_topics to authenticated;
grant select, insert, update, delete on table public.debate_topics to service_role;

create policy "Signed-in users can read active topics" on public.debate_topics
  for select to authenticated
  using (active);

insert into public.debate_topics (sort_order, category, question, proposition) values
  (1, 'Philosophy & Ethics', 'Can morality exist without God?', 'Morality can exist without God.'),
  (2, 'Philosophy & Ethics', 'Does free will exist independently of determinism?', 'Free will exists independently of determinism.'),
  (3, 'Philosophy & Ethics', 'Is suffering essential to human growth?', 'Suffering is essential to human growth.'),
  (4, 'Philosophy & Ethics', 'Is truth objective and discoverable?', 'Truth is objective and discoverable.'),
  (5, 'Philosophy & Ethics', 'Is happiness the highest good of human life?', 'Happiness is the highest good of human life.'),
  (6, 'Society & Politics', 'Is democracy the most just form of government?', 'Democracy is the most just form of government.'),
  (7, 'Society & Politics', 'Is privacy a fundamental human right?', 'Privacy is a fundamental human right.'),
  (8, 'Society & Politics', 'Is censorship justified to protect social order?', 'Censorship is justified to protect social order.'),
  (9, 'Society & Politics', 'Should freedom of speech have no legal limits?', 'Freedom of speech should have no legal limits.'),
  (10, 'Society & Politics', 'Is universal basic income necessary in the age of automation?', 'Universal basic income is necessary in the age of automation.'),
  (11, 'Technology & Future', 'Will artificial intelligence surpass human intelligence in this century?', 'Artificial intelligence will surpass human intelligence in this century.'),
  (12, 'Technology & Future', 'Does technology do more to divide humanity than to unite it?', 'Technology does more to divide humanity than to unite it.'),
  (13, 'Technology & Future', 'Is social media harmful to democratic societies?', 'Social media is harmful to democratic societies.'),
  (14, 'Technology & Future', 'Does surveillance technology inevitably lead to authoritarianism?', 'Surveillance technology inevitably leads to authoritarianism.'),
  (15, 'Technology & Future', 'Will virtual reality become preferable to physical reality?', 'Virtual reality will become preferable to physical reality.'),
  (16, 'Environment & Science', 'Is climate change the greatest threat to humanity?', 'Climate change is the greatest threat to humanity.'),
  (17, 'Environment & Science', 'Is nuclear energy essential for solving the energy crisis?', 'Nuclear energy is essential for solving the energy crisis.'),
  (18, 'Environment & Science', 'Should space exploration take priority over solving problems on Earth?', 'Space exploration should take priority over solving problems on Earth.'),
  (19, 'Environment & Science', 'Is genetic engineering of humans morally acceptable?', 'Genetic engineering of humans is morally acceptable.'),
  (20, 'Environment & Science', 'Should animals be granted rights equal to humans?', 'Animals should be granted rights equal to humans.'),
  (21, 'Human Experience & Culture', 'Does art have greater power to shape society than politics?', 'Art has greater power to shape society than politics.'),
  (22, 'Human Experience & Culture', 'Is love a rational choice rather than an uncontrollable emotion?', 'Love is a rational choice, not an uncontrollable emotion.'),
  (23, 'Human Experience & Culture', 'Does tradition hinder human progress?', 'Tradition hinders human progress.'),
  (24, 'Human Experience & Culture', 'Does death give life its meaning?', 'Death gives life its meaning.'),
  (25, 'Human Experience & Culture', 'Is the pursuit of knowledge more important than the pursuit of happiness?', 'The pursuit of knowledge is more important than the pursuit of happiness.'),
  (26, 'Linguistics & Philosophy of Language', 'Is language a necessary condition for thought?', 'Language is a necessary condition for thought.'),
  (27, 'Linguistics & Philosophy of Language', 'Does the meaning of a word depend entirely on its use in language?', 'The meaning of a word depends entirely on its use in language.'),
  (28, 'Linguistics & Philosophy of Language', 'Can private language exist, or must all language be public?', 'Private language cannot exist; all language must be public.'),
  (29, 'Linguistics & Philosophy of Language', 'Does language shape reality more than it reflects it?', 'Language shapes reality more than it reflects it.'),
  (30, 'Linguistics & Philosophy of Language', 'Is meaning fundamentally stable, or always shifting with context?', 'Meaning is always shifting with context.');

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
  -- One matcher at a time, so two players can never be paired twice.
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

  -- Compatible partners only: same topic with compatible sides, or a Quick Play
  -- player (who takes whatever side and topic is left). Prefer topic matches,
  -- then Quick Play pairs, then the closest Elo, then whoever waited longest.
  select q.* into opp
    from public.matchmaking_queue q
   where q.user_id <> uid
     and not private.has_open_debate(q.user_id)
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

  -- Sides: explicit choices are always honored; 'any' takes what is left.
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

  -- The player who waited longer is player 1. Affirm speaks first. Both clocks
  -- are anchored to the server time of creation.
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

create or replace function public.join_queue(p_queue_type text, p_topic text default null, p_side text default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := private.require_user();
  p public.profiles;
begin
  if p_queue_type not in ('quick_play', 'choose_topic') then
    raise exception 'Unknown queue type' using errcode = '22023';
  end if;
  if p_queue_type = 'choose_topic' then
    p_topic := btrim(p_topic);
    if not exists (select 1 from public.debate_topics where proposition = p_topic and active) then
      raise exception 'Choose a topic from the list' using errcode = '22023';
    end if;
    if p_side is null or p_side not in ('affirm', 'negate', 'any') then
      raise exception 'Choose affirm, negate or any' using errcode = '22023';
    end if;
  else
    p_topic := null;
    p_side := null;
  end if;

  select * into p from public.profiles where user_id = uid for update;
  if not found then
    raise exception 'Profile not found' using errcode = 'P0002';
  end if;
  if private.has_open_debate(uid) then
    raise exception 'You are already in a debate' using errcode = 'P0001';
  end if;
  if not p.is_premium and private.effective_debates_today(p) >= 5 then
    raise exception 'Daily debate limit reached' using errcode = 'P0001';
  end if;

  insert into public.matchmaking_queue (user_id, elo_rating, topic, side, queue_type)
  values (uid, p.elo_rating, btrim(p_topic), p_side, p_queue_type)
  on conflict (user_id) do update
     set elo_rating = excluded.elo_rating,
         topic = excluded.topic,
         side = excluded.side,
         queue_type = excluded.queue_type,
         created_at = now();

  return public.try_match();
end;
$$;
