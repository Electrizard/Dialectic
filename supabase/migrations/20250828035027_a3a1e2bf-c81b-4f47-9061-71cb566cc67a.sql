-- Add source field to debates to distinguish between ranked and custom games
ALTER TABLE public.debates 
ADD COLUMN source TEXT NOT NULL DEFAULT 'ranked';

-- Update existing debates to be ranked (they were all ranked before this change)
UPDATE public.debates SET source = 'ranked' WHERE source = 'ranked';

-- Add check constraint for valid source values
ALTER TABLE public.debates 
ADD CONSTRAINT debates_source_check 
CHECK (source IN ('ranked', 'custom'));