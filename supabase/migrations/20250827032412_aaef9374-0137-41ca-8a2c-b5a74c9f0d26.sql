-- Fix side assignment bug by updating data first, then constraints

-- Update any existing 'random' values to 'any' in the database
UPDATE public.matchmaking_queue SET side = 'any' WHERE side = 'random';
UPDATE public.custom_games SET creator_side = 'any' WHERE creator_side = 'random';

-- Drop old constraints
ALTER TABLE public.matchmaking_queue DROP CONSTRAINT IF EXISTS matchmaking_queue_side_check;
ALTER TABLE public.custom_games DROP CONSTRAINT IF EXISTS custom_games_creator_side_check;

-- Add new constraints with 'any' instead of 'random'
ALTER TABLE public.matchmaking_queue ADD CONSTRAINT matchmaking_queue_side_check 
CHECK (side = ANY (ARRAY['affirm'::text, 'negate'::text, 'any'::text]));

ALTER TABLE public.custom_games ADD CONSTRAINT custom_games_creator_side_check 
CHECK (creator_side IN ('affirm', 'negate', 'any'));