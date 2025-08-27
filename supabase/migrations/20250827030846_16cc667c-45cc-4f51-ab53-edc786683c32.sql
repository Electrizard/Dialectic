-- Fix security issue: Restrict profiles table access
-- Only allow users to view profiles of participants in their own debates

-- Drop the overly permissive policy
DROP POLICY "Users can view all profiles" ON public.profiles;

-- Create a more restrictive policy that only allows viewing profiles in shared debates
CREATE POLICY "Users can view profiles in their debates" ON public.profiles
FOR SELECT 
USING (
  auth.uid() = user_id OR -- Users can always view their own profile
  EXISTS (
    SELECT 1 FROM public.debates 
    WHERE (player1_id = auth.uid() OR player2_id = auth.uid()) 
    AND (player1_id = profiles.user_id OR player2_id = profiles.user_id)
  )
);

-- Also allow viewing profiles when joining custom games (for creator username display)
CREATE POLICY "Users can view profiles for custom games" ON public.profiles
FOR SELECT
USING (
  auth.uid() = user_id OR -- Users can always view their own profile
  EXISTS (
    SELECT 1 FROM public.custom_games 
    WHERE (creator_id = auth.uid() OR joiner_id = auth.uid())
    AND (creator_id = profiles.user_id OR joiner_id = profiles.user_id)
  )
);