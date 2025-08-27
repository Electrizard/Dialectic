-- Drop ALL constraints first, update data, then add back
ALTER TABLE public.custom_games DROP CONSTRAINT IF EXISTS custom_games_creator_side_check;
ALTER TABLE public.matchmaking_queue DROP CONSTRAINT IF EXISTS matchmaking_queue_side_check;

-- Now update the data
UPDATE public.custom_games SET creator_side = 'any' WHERE creator_side = 'random';
UPDATE public.matchmaking_queue SET side = 'any' WHERE side = 'random';

-- Add back the constraints with 'any' allowed
ALTER TABLE public.custom_games ADD CONSTRAINT custom_games_creator_side_check 
CHECK (creator_side IN ('affirm', 'negate', 'any'));

ALTER TABLE public.matchmaking_queue ADD CONSTRAINT matchmaking_queue_side_check 
CHECK (side IS NULL OR side IN ('affirm', 'negate', 'any'));