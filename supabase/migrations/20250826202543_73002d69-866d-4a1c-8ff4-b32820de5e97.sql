-- Update the side check constraint to use the correct values
ALTER TABLE public.matchmaking_queue DROP CONSTRAINT matchmaking_queue_side_check;

ALTER TABLE public.matchmaking_queue ADD CONSTRAINT matchmaking_queue_side_check 
CHECK (side = ANY (ARRAY['affirm'::text, 'negate'::text, 'random'::text]));