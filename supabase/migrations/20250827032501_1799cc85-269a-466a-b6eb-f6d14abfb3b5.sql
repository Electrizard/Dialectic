-- Clean up data step by step

-- First, check if there are any invalid values
SELECT creator_side, COUNT(*) FROM public.custom_games GROUP BY creator_side;

-- Update all 'random' to 'any' in both tables
UPDATE public.custom_games SET creator_side = 'any' WHERE creator_side = 'random';
UPDATE public.matchmaking_queue SET side = 'any' WHERE side = 'random';