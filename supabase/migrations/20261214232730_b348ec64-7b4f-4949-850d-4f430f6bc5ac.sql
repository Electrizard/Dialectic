-- Run with a privileged database migration executor. All inserted test debates
-- are rolled back by caught subtransaction exceptions; existing users are unchanged.
DO $test$
DECLARE
  target regprocedure;
  pinned boolean;
BEGIN
  FOREACH target IN ARRAY ARRAY[
    'public.increment_debate_counts(uuid[])'::regprocedure,
    'public.handle_new_user()'::regprocedure,
    'public.check_and_reset_daily_debates(uuid)'::regprocedure,
    'public.update_elo_ratings(uuid,uuid,boolean)'::regprocedure,
    'public.reset_daily_debates()'::regprocedure
  ] LOOP
    SELECT COALESCE('search_path=""' = ANY(proconfig), false)
      INTO pinned FROM pg_proc WHERE oid = target;
    IF NOT pinned THEN
      RAISE EXCEPTION 'Function % must have an empty fixed search path', target;
    END IF;
    RAISE NOTICE 'PASS: % lookup path is pinned', target;
  END LOOP;
END;
$test$;

DO $test$
DECLARE
  players uuid[];
  test_id uuid;
  actor uuid;
  original_role text := current_user;
  original_subject text := current_setting('request.jwt.claim.sub', true);
  original_claims text := current_setting('request.jwt.claims', true);
BEGIN
  SELECT array_agg(user_id) INTO players FROM (
    SELECT user_id FROM public.profiles ORDER BY user_id LIMIT 3
  ) AS fixtures;
  IF COALESCE(array_length(players, 1), 0) < 3 THEN
    RAISE EXCEPTION 'These tests require three existing profiles';
  END IF;

  -- Anonymous callers cannot create debates, even with valid participant IDs.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '{}', true);
  PERFORM set_config('role', 'anon', true);
  BEGIN
    INSERT INTO public.debates(topic, player1_id, player2_id, source)
      VALUES ('Security regression fixture', players[1], players[2], 'custom');
    RAISE EXCEPTION 'Anonymous debate creation must be denied';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: anonymous creation denied';
  END;
  PERFORM set_config('role', original_role, true);

  -- A signed-in nonparticipant cannot create a debate for other people.
  PERFORM set_config('request.jwt.claim.sub', players[3]::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', players[3], 'role', 'authenticated')::text, true);
  PERFORM set_config('role', 'authenticated', true);
  BEGIN
    INSERT INTO public.debates(topic, player1_id, player2_id, source)
      VALUES ('Security regression fixture', players[1], players[2], 'custom');
    RAISE EXCEPTION 'Nonparticipant debate creation must be denied';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: nonparticipant creation denied';
  END;
  PERFORM set_config('role', original_role, true);

  -- Both participant positions retain creation and subsequent read access.
  FOREACH actor IN ARRAY players[1:2] LOOP
    PERFORM set_config('request.jwt.claim.sub', actor::text, true);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated')::text, true);
    PERFORM set_config('role', 'authenticated', true);
    BEGIN
      INSERT INTO public.debates(topic, player1_id, player2_id, source)
        VALUES ('Security regression fixture', players[1], players[2], 'custom')
        RETURNING id INTO test_id;
      IF NOT EXISTS (SELECT 1 FROM public.debates WHERE id = test_id) THEN
        RAISE EXCEPTION 'Participant must be able to read back their debate';
      END IF;
      RAISE EXCEPTION USING ERRCODE = 'ZX001', MESSAGE = 'Rollback successful participant fixture';
    EXCEPTION WHEN SQLSTATE 'ZX001' THEN
      RAISE NOTICE 'PASS: participant creation and readback allowed';
    END;
    PERFORM set_config('role', original_role, true);
  END LOOP;

  -- Trusted server matchmaking still creates ranked debates without a user JWT.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '{}', true);
  PERFORM set_config('role', 'service_role', true);
  BEGIN
    INSERT INTO public.debates(topic, player1_id, player2_id, source)
      VALUES ('Security regression fixture', players[1], players[2], 'ranked')
      RETURNING id INTO test_id;
    IF NOT EXISTS (SELECT 1 FROM public.debates WHERE id = test_id) THEN
      RAISE EXCEPTION 'Trusted matchmaking must read back its debate';
    END IF;
    RAISE EXCEPTION USING ERRCODE = 'ZX001', MESSAGE = 'Rollback successful matchmaking fixture';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN
    RAISE NOTICE 'PASS: trusted matchmaking creation and readback allowed';
  END;
  PERFORM set_config('role', original_role, true);
  PERFORM set_config('request.jwt.claim.sub', COALESCE(original_subject, ''), true);
  PERFORM set_config('request.jwt.claims', COALESCE(original_claims, '{}'), true);
END;
$test$;