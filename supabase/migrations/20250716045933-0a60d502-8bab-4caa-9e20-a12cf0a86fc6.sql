-- Create profiles table for user data
CREATE TABLE public.profiles (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  elo_rating INTEGER NOT NULL DEFAULT 1200,
  debates_today INTEGER NOT NULL DEFAULT 0,
  total_debates INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  ties INTEGER NOT NULL DEFAULT 0,
  is_premium BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create debates table
CREATE TABLE public.debates (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  topic TEXT NOT NULL,
  player1_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  player2_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  current_turn UUID REFERENCES public.profiles(user_id),
  player1_time_remaining INTEGER NOT NULL DEFAULT 300, -- 5 minutes in seconds
  player2_time_remaining INTEGER NOT NULL DEFAULT 300,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'active', 'finished', 'forfeited')),
  winner_id UUID REFERENCES public.profiles(user_id),
  tie_requested_by UUID REFERENCES public.profiles(user_id),
  end_requested_by UUID REFERENCES public.profiles(user_id),
  ai_judgment TEXT,
  started_at TIMESTAMP WITH TIME ZONE,
  ended_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create debate messages table
CREATE TABLE public.debate_messages (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  debate_id UUID NOT NULL REFERENCES public.debates(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  turn_number INTEGER NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create matchmaking queue table
CREATE TABLE public.matchmaking_queue (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  elo_rating INTEGER NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.debate_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matchmaking_queue ENABLE ROW LEVEL SECURITY;

-- Profiles policies
CREATE POLICY "Users can view all profiles" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users can update their own profile" ON public.profiles FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own profile" ON public.profiles FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Debates policies
CREATE POLICY "Users can view debates they participate in" ON public.debates 
  FOR SELECT USING (auth.uid() = player1_id OR auth.uid() = player2_id);
CREATE POLICY "System can insert debates" ON public.debates FOR INSERT WITH CHECK (true);
CREATE POLICY "Players can update their own debates" ON public.debates 
  FOR UPDATE USING (auth.uid() = player1_id OR auth.uid() = player2_id);

-- Debate messages policies
CREATE POLICY "Users can view messages from their debates" ON public.debate_messages 
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.debates 
      WHERE debates.id = debate_messages.debate_id 
      AND (debates.player1_id = auth.uid() OR debates.player2_id = auth.uid())
    )
  );
CREATE POLICY "Users can insert messages to their debates" ON public.debate_messages 
  FOR INSERT WITH CHECK (
    auth.uid() = user_id AND
    EXISTS (
      SELECT 1 FROM public.debates 
      WHERE debates.id = debate_messages.debate_id 
      AND (debates.player1_id = auth.uid() OR debates.player2_id = auth.uid())
    )
  );

-- Matchmaking queue policies
CREATE POLICY "Users can view their own queue entry" ON public.matchmaking_queue 
  FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert their own queue entry" ON public.matchmaking_queue 
  FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can delete their own queue entry" ON public.matchmaking_queue 
  FOR DELETE USING (auth.uid() = user_id);

-- Create function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create triggers for automatic timestamp updates
CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_debates_updated_at
  BEFORE UPDATE ON public.debates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Create function to handle new user registration
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (user_id, username, elo_rating)
  VALUES (
    NEW.id, 
    COALESCE(NEW.raw_user_meta_data ->> 'username', 'user_' || substring(NEW.id::text from 1 for 8)),
    1200
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to create profile when user signs up
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Create function to reset daily debate count
CREATE OR REPLACE FUNCTION public.reset_daily_debates()
RETURNS void AS $$
BEGIN
  UPDATE public.profiles SET debates_today = 0;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Enable realtime for debates and messages
ALTER TABLE public.debates REPLICA IDENTITY FULL;
ALTER TABLE public.debate_messages REPLICA IDENTITY FULL;
ALTER TABLE public.matchmaking_queue REPLICA IDENTITY FULL;

-- Add tables to realtime publication
ALTER PUBLICATION supabase_realtime ADD TABLE public.debates;
ALTER PUBLICATION supabase_realtime ADD TABLE public.debate_messages;
ALTER PUBLICATION supabase_realtime ADD TABLE public.matchmaking_queue;