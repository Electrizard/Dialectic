-- Update custom games to 'finished' status when debate starts
-- This will invalidate the invite link when the game becomes active

-- Add trigger to mark custom game as finished when debate starts
CREATE OR REPLACE FUNCTION public.invalidate_custom_game_on_start()
RETURNS TRIGGER AS $$
BEGIN
  -- When a custom game gets a joiner_id and debate_id, mark it as finished
  IF NEW.joiner_id IS NOT NULL AND NEW.debate_id IS NOT NULL AND OLD.joiner_id IS NULL THEN
    NEW.status := 'finished';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER invalidate_custom_game_trigger
  BEFORE UPDATE ON public.custom_games
  FOR EACH ROW
  EXECUTE FUNCTION public.invalidate_custom_game_on_start();