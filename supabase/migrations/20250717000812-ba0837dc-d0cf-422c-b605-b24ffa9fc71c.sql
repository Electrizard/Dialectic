-- Create function to increment debate counts
CREATE OR REPLACE FUNCTION public.increment_debate_counts(user_ids UUID[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE public.profiles 
  SET 
    debates_today = debates_today + 1,
    total_debates = total_debates + 1
  WHERE user_id = ANY(user_ids);
END;
$$;

-- Create function to update Elo ratings after debate
CREATE OR REPLACE FUNCTION public.update_elo_ratings(
  winner_id UUID,
  loser_id UUID,
  is_tie BOOLEAN DEFAULT FALSE
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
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