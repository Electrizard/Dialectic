-- Baseline: the live production schema (project mwdtotrdypexuqvnfdka) as dumped
-- with `supabase db dump --linked` on 2026-12-15.
--
-- It replaces the Lovable-era migration files, whose timestamps never matched the
-- live migration history and could not rebuild the database from scratch. They
-- remain in Git history. Production already has this schema; its migration
-- history is marked with `supabase migration repair` instead of re-running it.
--
-- Not in the dump, added below by hand:
--   * the auth.users trigger that creates a profile on sign-up.
-- Deliberately not recreated: the auto-abort cron job. Production keeps its
-- existing job; local databases get none, so they never call production.


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";

COMMENT ON SCHEMA "public" IS 'standard public schema';

CREATE EXTENSION IF NOT EXISTS "pg_net" WITH SCHEMA "public";

CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";

CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";

CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";

CREATE OR REPLACE FUNCTION "public"."check_and_reset_daily_debates"("user_id_param" "uuid") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  current_debates_today INTEGER;
  last_played_date DATE;
  today DATE := CURRENT_DATE;
BEGIN
  -- Get current values
  SELECT debates_today, last_debate_played_at
  INTO current_debates_today, last_played_date
  FROM public.profiles
  WHERE user_id = user_id_param;

  -- If no previous date or it's a new day, reset
  IF last_played_date IS NULL OR last_played_date < today THEN
    UPDATE public.profiles
    SET
      debates_today = 0,
      last_debate_played_at = today
    WHERE user_id = user_id_param;
    RETURN 0;
  END IF;

  RETURN current_debates_today;
END;
$$;

ALTER FUNCTION "public"."check_and_reset_daily_debates"("user_id_param" "uuid") OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  INSERT INTO public.profiles (user_id, username, elo_rating)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'username', 'user_' || substring(NEW.id::text from 1 for 8)),
    1200
  );
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."increment_debate_counts"("user_ids" "uuid"[]) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  UPDATE public.profiles
  SET
    debates_today = debates_today + 1,
    total_debates = total_debates + 1
  WHERE user_id = ANY(user_ids);
END;
$$;

ALTER FUNCTION "public"."increment_debate_counts"("user_ids" "uuid"[]) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."invalidate_custom_game_on_start"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  -- When a custom game gets a joiner_id and debate_id, mark it as finished
  IF NEW.joiner_id IS NOT NULL AND NEW.debate_id IS NOT NULL AND OLD.joiner_id IS NULL THEN
    NEW.status := 'finished';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."invalidate_custom_game_on_start"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."reset_daily_debates"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  UPDATE public.profiles SET debates_today = 0;
END;
$$;

ALTER FUNCTION "public"."reset_daily_debates"() OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_elo_ratings"("winner_id" "uuid", "loser_id" "uuid", "is_tie" boolean DEFAULT false) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  winner_elo INTEGER;
  loser_elo INTEGER;
  winner_expected FLOAT;
  loser_expected FLOAT;
  winner_new_elo INTEGER;
  loser_new_elo INTEGER;
  k_factor INTEGER := 32;
BEGIN
  -- Get current Elo ratings
  SELECT elo_rating INTO winner_elo FROM public.profiles WHERE user_id = winner_id;
  SELECT elo_rating INTO loser_elo FROM public.profiles WHERE user_id = loser_id;

  -- Calculate expected scores
  winner_expected := 1.0 / (1.0 + POWER(10.0, (loser_elo - winner_elo) / 400.0));
  loser_expected := 1.0 / (1.0 + POWER(10.0, (winner_elo - loser_elo) / 400.0));

  IF is_tie THEN
    -- Both get 0.5 points for tie
    winner_new_elo := winner_elo + ROUND(k_factor * (0.5 - winner_expected));
    loser_new_elo := loser_elo + ROUND(k_factor * (0.5 - loser_expected));
  ELSE
    -- Winner gets 1 point, loser gets 0
    winner_new_elo := winner_elo + ROUND(k_factor * (1.0 - winner_expected));
    loser_new_elo := loser_elo + ROUND(k_factor * (0.0 - loser_expected));
  END IF;

  -- Update Elo ratings
  UPDATE public.profiles SET elo_rating = winner_new_elo WHERE user_id = winner_id;
  UPDATE public.profiles SET elo_rating = loser_new_elo WHERE user_id = loser_id;

  -- Update win/loss/tie counts
  IF is_tie THEN
    UPDATE public.profiles SET ties = ties + 1 WHERE user_id IN (winner_id, loser_id);
  ELSE
    UPDATE public.profiles SET wins = wins + 1 WHERE user_id = winner_id;
    UPDATE public.profiles SET losses = losses + 1 WHERE user_id = loser_id;
  END IF;
END;
$$;

ALTER FUNCTION "public"."update_elo_ratings"("winner_id" "uuid", "loser_id" "uuid", "is_tie" boolean) OWNER TO "postgres";

CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";

CREATE TABLE IF NOT EXISTS "public"."custom_games" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "creator_id" "uuid" NOT NULL,
    "topic" "text" NOT NULL,
    "creator_side" "text" NOT NULL,
    "time_limit" integer NOT NULL,
    "invite_link" "text" NOT NULL,
    "status" "text" DEFAULT 'waiting'::"text" NOT NULL,
    "joiner_id" "uuid",
    "debate_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone DEFAULT ("now"() + '24:00:00'::interval) NOT NULL,
    CONSTRAINT "custom_games_creator_side_check" CHECK (("creator_side" = ANY (ARRAY['affirm'::"text", 'negate'::"text", 'any'::"text"]))),
    CONSTRAINT "custom_games_status_check" CHECK (("status" = ANY (ARRAY['waiting'::"text", 'active'::"text", 'completed'::"text", 'cancelled'::"text"]))),
    CONSTRAINT "custom_games_time_limit_check" CHECK (("time_limit" = ANY (ARRAY[60, 180, 300])))
);

ALTER TABLE "public"."custom_games" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."debate_messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "debate_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "message" "text" NOT NULL,
    "turn_number" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);

ALTER TABLE ONLY "public"."debate_messages" REPLICA IDENTITY FULL;

ALTER TABLE "public"."debate_messages" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."debates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "topic" "text" NOT NULL,
    "player1_id" "uuid" NOT NULL,
    "player2_id" "uuid" NOT NULL,
    "current_turn" "uuid",
    "player1_time_remaining" integer DEFAULT 300 NOT NULL,
    "player2_time_remaining" integer DEFAULT 300 NOT NULL,
    "status" "text" DEFAULT 'waiting'::"text" NOT NULL,
    "winner_id" "uuid",
    "tie_requested_by" "uuid",
    "end_requested_by" "uuid",
    "ai_judgment" "text",
    "started_at" timestamp with time zone,
    "ended_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "result_processed" boolean DEFAULT false,
    "turn_started_at" timestamp with time zone,
    "player1_side" "text",
    "player2_side" "text",
    "source" "text" DEFAULT 'ranked'::"text" NOT NULL,
    CONSTRAINT "debates_player1_side_check" CHECK (("player1_side" = ANY (ARRAY['affirm'::"text", 'negate'::"text"]))),
    CONSTRAINT "debates_player2_side_check" CHECK (("player2_side" = ANY (ARRAY['affirm'::"text", 'negate'::"text"]))),
    CONSTRAINT "debates_source_check" CHECK (("source" = ANY (ARRAY['ranked'::"text", 'custom'::"text"]))),
    CONSTRAINT "debates_status_check" CHECK (("status" = ANY (ARRAY['waiting'::"text", 'active'::"text", 'finished'::"text", 'forfeited'::"text"])))
);

ALTER TABLE ONLY "public"."debates" REPLICA IDENTITY FULL;

ALTER TABLE "public"."debates" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."matchmaking_queue" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "elo_rating" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "topic" "text",
    "side" "text",
    "queue_type" "text" DEFAULT 'quick_play'::"text",
    CONSTRAINT "matchmaking_queue_queue_type_check" CHECK (("queue_type" = ANY (ARRAY['quick_play'::"text", 'choose_topic'::"text"]))),
    CONSTRAINT "matchmaking_queue_side_check" CHECK ((("side" IS NULL) OR ("side" = ANY (ARRAY['affirm'::"text", 'negate'::"text", 'any'::"text"]))))
);

ALTER TABLE ONLY "public"."matchmaking_queue" REPLICA IDENTITY FULL;

ALTER TABLE "public"."matchmaking_queue" OWNER TO "postgres";

CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "username" "text" NOT NULL,
    "elo_rating" integer DEFAULT 1200 NOT NULL,
    "debates_today" integer DEFAULT 0 NOT NULL,
    "total_debates" integer DEFAULT 0 NOT NULL,
    "wins" integer DEFAULT 0 NOT NULL,
    "losses" integer DEFAULT 0 NOT NULL,
    "ties" integer DEFAULT 0 NOT NULL,
    "is_premium" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_debate_played_at" "date"
);

ALTER TABLE "public"."profiles" OWNER TO "postgres";

ALTER TABLE ONLY "public"."custom_games"
    ADD CONSTRAINT "custom_games_invite_link_key" UNIQUE ("invite_link");

ALTER TABLE ONLY "public"."custom_games"
    ADD CONSTRAINT "custom_games_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."debate_messages"
    ADD CONSTRAINT "debate_messages_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."debates"
    ADD CONSTRAINT "debates_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."matchmaking_queue"
    ADD CONSTRAINT "matchmaking_queue_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."matchmaking_queue"
    ADD CONSTRAINT "matchmaking_queue_user_id_key" UNIQUE ("user_id");

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_user_id_key" UNIQUE ("user_id");

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_username_key" UNIQUE ("username");

CREATE INDEX "idx_custom_games_expires_at" ON "public"."custom_games" USING "btree" ("expires_at");

CREATE INDEX "idx_custom_games_invite_link" ON "public"."custom_games" USING "btree" ("invite_link");

CREATE INDEX "idx_custom_games_status" ON "public"."custom_games" USING "btree" ("status");

CREATE OR REPLACE TRIGGER "invalidate_custom_game_trigger" BEFORE UPDATE ON "public"."custom_games" FOR EACH ROW EXECUTE FUNCTION "public"."invalidate_custom_game_on_start"();

CREATE OR REPLACE TRIGGER "update_debates_updated_at" BEFORE UPDATE ON "public"."debates" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

CREATE OR REPLACE TRIGGER "update_profiles_updated_at" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();

ALTER TABLE ONLY "public"."debate_messages"
    ADD CONSTRAINT "debate_messages_debate_id_fkey" FOREIGN KEY ("debate_id") REFERENCES "public"."debates"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."debate_messages"
    ADD CONSTRAINT "debate_messages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("user_id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."debates"
    ADD CONSTRAINT "debates_current_turn_fkey" FOREIGN KEY ("current_turn") REFERENCES "public"."profiles"("user_id");

ALTER TABLE ONLY "public"."debates"
    ADD CONSTRAINT "debates_end_requested_by_fkey" FOREIGN KEY ("end_requested_by") REFERENCES "public"."profiles"("user_id");

ALTER TABLE ONLY "public"."debates"
    ADD CONSTRAINT "debates_player1_id_fkey" FOREIGN KEY ("player1_id") REFERENCES "public"."profiles"("user_id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."debates"
    ADD CONSTRAINT "debates_player2_id_fkey" FOREIGN KEY ("player2_id") REFERENCES "public"."profiles"("user_id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."debates"
    ADD CONSTRAINT "debates_tie_requested_by_fkey" FOREIGN KEY ("tie_requested_by") REFERENCES "public"."profiles"("user_id");

ALTER TABLE ONLY "public"."debates"
    ADD CONSTRAINT "debates_winner_id_fkey" FOREIGN KEY ("winner_id") REFERENCES "public"."profiles"("user_id");

ALTER TABLE ONLY "public"."matchmaking_queue"
    ADD CONSTRAINT "matchmaking_queue_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("user_id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;

CREATE POLICY "Players can update their own debates" ON "public"."debates" FOR UPDATE USING ((("auth"."uid"() = "player1_id") OR ("auth"."uid"() = "player2_id")));

CREATE POLICY "System can insert debates" ON "public"."debates" FOR INSERT TO "authenticated" WITH CHECK (((( SELECT "auth"."uid"() AS "uid") = "player1_id") OR (( SELECT "auth"."uid"() AS "uid") = "player2_id")));

CREATE POLICY "Users can create custom games" ON "public"."custom_games" FOR INSERT WITH CHECK (("auth"."uid"() = "creator_id"));

CREATE POLICY "Users can delete their own queue entry" ON "public"."matchmaking_queue" FOR DELETE USING (("auth"."uid"() = "user_id"));

CREATE POLICY "Users can insert messages to their debates" ON "public"."debate_messages" FOR INSERT WITH CHECK ((("auth"."uid"() = "user_id") AND (EXISTS ( SELECT 1
   FROM "public"."debates"
  WHERE (("debates"."id" = "debate_messages"."debate_id") AND (("debates"."player1_id" = "auth"."uid"()) OR ("debates"."player2_id" = "auth"."uid"())))))));

CREATE POLICY "Users can insert their own profile" ON "public"."profiles" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));

CREATE POLICY "Users can insert their own queue entry" ON "public"."matchmaking_queue" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));

CREATE POLICY "Users can update custom games they created or joined" ON "public"."custom_games" FOR UPDATE USING ((("auth"."uid"() = "creator_id") OR ("auth"."uid"() = "joiner_id")));

CREATE POLICY "Users can update their own profile" ON "public"."profiles" FOR UPDATE USING (("auth"."uid"() = "user_id"));

CREATE POLICY "Users can view custom games they can access" ON "public"."custom_games" FOR SELECT USING ((("auth"."uid"() = "creator_id") OR ("auth"."uid"() = "joiner_id") OR ("status" = 'waiting'::"text")));

CREATE POLICY "Users can view debates they participate in" ON "public"."debates" FOR SELECT USING ((("auth"."uid"() = "player1_id") OR ("auth"."uid"() = "player2_id")));

CREATE POLICY "Users can view messages from their debates" ON "public"."debate_messages" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."debates"
  WHERE (("debates"."id" = "debate_messages"."debate_id") AND (("debates"."player1_id" = "auth"."uid"()) OR ("debates"."player2_id" = "auth"."uid"()))))));

CREATE POLICY "Users can view profiles for custom games" ON "public"."profiles" FOR SELECT USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."custom_games"
  WHERE ((("custom_games"."creator_id" = "auth"."uid"()) OR ("custom_games"."joiner_id" = "auth"."uid"())) AND (("custom_games"."creator_id" = "profiles"."user_id") OR ("custom_games"."joiner_id" = "profiles"."user_id")))))));

CREATE POLICY "Users can view profiles in their debates" ON "public"."profiles" FOR SELECT USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."debates"
  WHERE ((("debates"."player1_id" = "auth"."uid"()) OR ("debates"."player2_id" = "auth"."uid"())) AND (("debates"."player1_id" = "profiles"."user_id") OR ("debates"."player2_id" = "profiles"."user_id")))))));

CREATE POLICY "Users can view their own queue entry" ON "public"."matchmaking_queue" FOR SELECT USING (("auth"."uid"() = "user_id"));

ALTER TABLE "public"."custom_games" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."debate_messages" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."debates" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."matchmaking_queue" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;

ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";

ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."debate_messages";

ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."debates";

ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."matchmaking_queue";

GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";

GRANT ALL ON FUNCTION "public"."check_and_reset_daily_debates"("user_id_param" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."check_and_reset_daily_debates"("user_id_param" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_and_reset_daily_debates"("user_id_param" "uuid") TO "service_role";

GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";

GRANT ALL ON FUNCTION "public"."increment_debate_counts"("user_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."increment_debate_counts"("user_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."increment_debate_counts"("user_ids" "uuid"[]) TO "service_role";

GRANT ALL ON FUNCTION "public"."invalidate_custom_game_on_start"() TO "anon";
GRANT ALL ON FUNCTION "public"."invalidate_custom_game_on_start"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."invalidate_custom_game_on_start"() TO "service_role";

GRANT ALL ON FUNCTION "public"."reset_daily_debates"() TO "anon";
GRANT ALL ON FUNCTION "public"."reset_daily_debates"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."reset_daily_debates"() TO "service_role";

GRANT ALL ON FUNCTION "public"."update_elo_ratings"("winner_id" "uuid", "loser_id" "uuid", "is_tie" boolean) TO "anon";
GRANT ALL ON FUNCTION "public"."update_elo_ratings"("winner_id" "uuid", "loser_id" "uuid", "is_tie" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_elo_ratings"("winner_id" "uuid", "loser_id" "uuid", "is_tie" boolean) TO "service_role";

GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";

GRANT ALL ON TABLE "public"."custom_games" TO "anon";
GRANT ALL ON TABLE "public"."custom_games" TO "authenticated";
GRANT ALL ON TABLE "public"."custom_games" TO "service_role";

GRANT ALL ON TABLE "public"."debate_messages" TO "anon";
GRANT ALL ON TABLE "public"."debate_messages" TO "authenticated";
GRANT ALL ON TABLE "public"."debate_messages" TO "service_role";

GRANT ALL ON TABLE "public"."debates" TO "anon";
GRANT ALL ON TABLE "public"."debates" TO "authenticated";
GRANT ALL ON TABLE "public"."debates" TO "service_role";

GRANT ALL ON TABLE "public"."matchmaking_queue" TO "anon";
GRANT ALL ON TABLE "public"."matchmaking_queue" TO "authenticated";
GRANT ALL ON TABLE "public"."matchmaking_queue" TO "service_role";

GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";

ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";


-- Profile creation on sign-up (lives on auth.users, so not part of the public-schema dump).
CREATE OR REPLACE TRIGGER "on_auth_user_created"
  AFTER INSERT ON "auth"."users"
  FOR EACH ROW EXECUTE FUNCTION "public"."handle_new_user"();
