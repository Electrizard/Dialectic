-- Add side columns to debates table to track which side each player is on
ALTER TABLE public.debates 
ADD COLUMN player1_side text CHECK (player1_side IN ('affirm', 'negate')),
ADD COLUMN player2_side text CHECK (player2_side IN ('affirm', 'negate'));