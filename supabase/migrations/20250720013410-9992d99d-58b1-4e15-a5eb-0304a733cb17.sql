-- Add last_debate_played_at column to profiles table for daily reset tracking
ALTER TABLE public.profiles 
ADD COLUMN last_debate_played_at DATE DEFAULT NULL;

-- Create function to reset debates_today daily
CREATE OR REPLACE FUNCTION public.check_and_reset_daily_debates(user_id_param UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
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
$function$;