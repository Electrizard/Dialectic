-- Update RLS policy to allow viewing custom games by invite_link
DROP POLICY IF EXISTS "Users can view their own custom games" ON public.custom_games;

CREATE POLICY "Users can view custom games they can access" 
ON public.custom_games 
FOR SELECT 
USING (
  (auth.uid() = creator_id) OR 
  (auth.uid() = joiner_id) OR 
  (status = 'waiting')  -- Allow anyone to view waiting games (for joining via invite link)
);