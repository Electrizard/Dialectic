-- One-time cleanup of debates left unresolved by the old client-side logic.
-- No Elo or win/loss statistics are changed. Only rows created before this
-- migration are touched.
--
-- Production counts on 2026-12-15:
--   38 forfeits whose result flag was never set (Elo was applied by the old client);
--   10 aborts whose result flag was never set;
--   15 debates that ended but were never judged (AI judging failed or was never
--      triggered) -> recorded as "no contest" rather than judged months later;
--    2 debates with a winner but no written judgment.

update public.debates
   set result_processed = true,
       ended_reason = 'forfeit'
 where status = 'forfeited'
   and not coalesce(result_processed, false)
   and created_at < '2026-12-15';

update public.debates
   set result_processed = true,
       ended_reason = 'abort'
 where status = 'finished'
   and not coalesce(result_processed, false)
   and ai_judgment is not null
   and ai_judgment::jsonb ->> 'winner' = 'Aborted'
   and created_at < '2026-12-15';

update public.debates
   set result_processed = true,
       ended_reason = 'no_contest',
       ended_at = coalesce(ended_at, updated_at),
       ai_judgment = jsonb_build_object(
         'winner', 'No contest',
         'winner_id', null,
         'reasoning', 'This debate ended without a judgment, so it was closed as a no contest. Ratings were not changed.'
       )::text
 where status = 'finished'
   and not coalesce(result_processed, false)
   and ai_judgment is null
   and winner_id is null
   and created_at < '2026-12-15';

update public.debates
   set result_processed = true,
       ai_judgment = jsonb_build_object(
         'winner', 'Recorded',
         'winner_id', winner_id,
         'reasoning', 'The result of this debate was recorded without a written judgment.'
       )::text
 where status = 'finished'
   and not coalesce(result_processed, false)
   and ai_judgment is null
   and winner_id is not null
   and created_at < '2026-12-15';
