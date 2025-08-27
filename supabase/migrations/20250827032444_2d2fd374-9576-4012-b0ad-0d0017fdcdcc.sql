-- First, let's see what constraints exist and update the data properly

-- Update any 'random' values to 'any'
UPDATE public.custom_games SET creator_side = 'any' WHERE creator_side = 'random';
UPDATE public.matchmaking_queue SET side = 'any' WHERE side = 'random';

-- Drop existing constraints that might be causing issues
ALTER TABLE public.custom_games DROP CONSTRAINT IF EXISTS custom_games_creator_side_check;
ALTER TABLE public.custom_games DROP CONSTRAINT IF EXISTS "custom_games_creator_side_check1";

-- Re-add the constraint with correct syntax
ALTER TABLE public.custom_games ADD CONSTRAINT custom_games_creator_side_check 
CHECK (creator_side IN ('affirm', 'negate', 'any'));

-- Update matchmaking queue constraint as well
ALTER TABLE public.matchmaking_queue DROP CONSTRAINT IF EXISTS matchmaking_queue_side_check;
ALTER TABLE public.matchmaking_queue ADD CONSTRAINT matchmaking_queue_side_check 
CHECK (side IS NULL OR side IN ('affirm', 'negate', 'any'));