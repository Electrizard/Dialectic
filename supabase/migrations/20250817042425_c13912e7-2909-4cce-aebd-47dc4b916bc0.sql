-- Create table for custom games
CREATE TABLE public.custom_games (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  creator_id UUID NOT NULL,
  topic TEXT NOT NULL,
  creator_side TEXT NOT NULL CHECK (creator_side IN ('affirm', 'negate', 'random')),
  time_limit INTEGER NOT NULL CHECK (time_limit IN (60, 180, 300)),
  invite_link TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'completed', 'cancelled')),
  joiner_id UUID,
  debate_id UUID,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (now() + INTERVAL '24 hours')
);

-- Enable RLS
ALTER TABLE public.custom_games ENABLE ROW LEVEL SECURITY;

-- Policies for custom_games
CREATE POLICY "Users can create custom games" 
ON public.custom_games 
FOR INSERT 
WITH CHECK (auth.uid() = creator_id);

CREATE POLICY "Users can view their own custom games" 
ON public.custom_games 
FOR SELECT 
USING (auth.uid() = creator_id OR auth.uid() = joiner_id);

CREATE POLICY "Users can update custom games they created or joined" 
ON public.custom_games 
FOR UPDATE 
USING (auth.uid() = creator_id OR auth.uid() = joiner_id);

-- Add index for invite links
CREATE INDEX idx_custom_games_invite_link ON public.custom_games(invite_link);
CREATE INDEX idx_custom_games_status ON public.custom_games(status);
CREATE INDEX idx_custom_games_expires_at ON public.custom_games(expires_at);