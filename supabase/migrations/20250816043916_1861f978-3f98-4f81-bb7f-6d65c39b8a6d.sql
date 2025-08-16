-- Add topic and side preference columns to matchmaking queue
ALTER TABLE public.matchmaking_queue 
ADD COLUMN topic TEXT,
ADD COLUMN side TEXT CHECK (side IN ('agree', 'disagree', 'random')),
ADD COLUMN queue_type TEXT DEFAULT 'quick_play' CHECK (queue_type IN ('quick_play', 'choose_topic'));

-- Update existing entries to have default values
UPDATE public.matchmaking_queue 
SET queue_type = 'quick_play' 
WHERE queue_type IS NULL;