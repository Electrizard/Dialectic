-- Add turn_started_at column for server-synced timers
ALTER TABLE public.debates 
ADD COLUMN turn_started_at TIMESTAMP WITH TIME ZONE;