ALTER FUNCTION public.increment_debate_counts(uuid[]) SET search_path = '';
ALTER FUNCTION public.handle_new_user() SET search_path = '';
ALTER FUNCTION public.check_and_reset_daily_debates(uuid) SET search_path = '';
ALTER FUNCTION public.update_elo_ratings(uuid, uuid, boolean) SET search_path = '';
ALTER FUNCTION public.reset_daily_debates() SET search_path = '';

ALTER POLICY "System can insert debates" ON public.debates
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = player1_id
    OR (SELECT auth.uid()) = player2_id
  );