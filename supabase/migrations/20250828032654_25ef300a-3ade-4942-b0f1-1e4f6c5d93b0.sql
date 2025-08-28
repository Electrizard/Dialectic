-- Ensure player1_side and player2_side are properly set for existing debates
-- Update any existing debates that have null sides to use legacy behavior
UPDATE public.debates 
SET 
  player1_side = 'affirm',
  player2_side = 'negate'
WHERE player1_side IS NULL OR player2_side IS NULL;