import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Clock, Users, MessageSquare } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface CustomGame {
  id: string;
  creator_id: string;
  topic: string;
  creator_side: 'affirm' | 'negate' | 'any';
  time_limit: number;
  status: string;
  created_at: string;
  expires_at: string;
  creator_username: string;
}

export default function CustomGameJoin() {
  const { inviteCode } = useParams<{ inviteCode: string }>();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [game, setGame] = useState<CustomGame | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    console.log('CustomGameJoin component mounted');
    console.log('Auth loading:', authLoading);
    console.log('User:', user);
    console.log('Invite code from URL:', inviteCode);
    
    if (authLoading) return;
    
    if (!inviteCode) {
      console.log('No invite code in URL, redirecting to home');
      navigate('/');
      return;
    }

    fetchGame();
  }, [inviteCode, authLoading, navigate]);

  const fetchGame = async () => {
    if (!inviteCode) return;

    try {
      console.log('Looking for invite code:', inviteCode);
      
      // First get the custom game
      const { data: gameData, error: gameError } = await supabase
        .from('custom_games')
        .select('*')
        .eq('invite_link', inviteCode)
        .in('status', ['waiting'])
        .single();

      console.log('Query result:', { gameData, gameError });

      if (gameError || !gameData) {
        console.log('Game not found or error:', gameError);
        toast({
          title: "Game Not Found",
          description: "This invite link is invalid or the game has expired.",
          variant: "destructive"
        });
        navigate('/');
        return;
      }

      // Check if game has expired
      if (new Date(gameData.expires_at) < new Date()) {
        toast({
          title: "Game Expired",
          description: "This invite link has expired.",
          variant: "destructive"
        });
        navigate('/');
        return;
      }

      // Get creator's username
      const { data: profileData } = await supabase
        .from('profiles')
        .select('username')
        .eq('user_id', gameData.creator_id)
        .single();

      // Transform the data to match our interface
      const game: CustomGame = {
        id: gameData.id,
        creator_id: gameData.creator_id,
        topic: gameData.topic,
        creator_side: gameData.creator_side as 'affirm' | 'negate' | 'any',
        time_limit: gameData.time_limit,
        status: gameData.status,
        created_at: gameData.created_at,
        expires_at: gameData.expires_at,
        creator_username: profileData?.username || 'Unknown User'
      };
      setGame(game);
    } catch (error) {
      console.error('Error fetching game:', error);
      toast({
        title: "Error",
        description: "Failed to load game. Please try again.",
        variant: "destructive"
      });
      navigate('/');
    } finally {
      setLoading(false);
    }
  };

  const joinGame = async () => {
    if (!user || !game) {
      toast({
        title: "Authentication Required",
        description: "Please log in to join this debate.",
        variant: "destructive"
      });
      navigate('/');
      return;
    }

    if (user.id === game.creator_id) {
      toast({
        title: "Cannot Join",
        description: "You cannot join your own custom game.",
        variant: "destructive"
      });
      return;
    }

    setJoining(true);
    try {
      // Determine sides
      let creatorSide: 'affirm' | 'negate';
      let joinerSide: 'affirm' | 'negate';
      
      if (game.creator_side === 'any') {
        // Creator chose 'any', randomly assign sides
        if (Math.random() < 0.5) {
          creatorSide = 'affirm';
          joinerSide = 'negate';
        } else {
          creatorSide = 'negate';
          joinerSide = 'affirm';
        }
      } else {
        // Creator has explicit choice, they get their chosen side
        creatorSide = game.creator_side as 'affirm' | 'negate';
        joinerSide = game.creator_side === 'affirm' ? 'negate' : 'affirm';
      }

      // Create debate
      const { data: debate, error: debateError } = await supabase
        .from('debates')
        .insert({
          topic: game.topic,
          player1_id: game.creator_id,
          player2_id: user.id,
          player1_side: creatorSide,
          player2_side: joinerSide,
          current_turn: game.creator_id, // Creator starts first
          source: 'custom',
          status: 'active',
          started_at: new Date().toISOString(),
          player1_time_remaining: game.time_limit,
          player2_time_remaining: game.time_limit
        })
        .select()
        .single();

      if (debateError) throw debateError;

      // Update custom game with joiner and debate ID
      const { error: updateError } = await supabase
        .from('custom_games')
        .update({
          joiner_id: user.id,
          debate_id: debate.id
          // status will be automatically set to 'finished' by the trigger
        })
        .eq('id', game.id);

      if (updateError) throw updateError;

      toast({
        title: "Joined Successfully!",
        description: "Redirecting to debate..."
      });

      // Redirect to debate
      navigate(`/debate/${debate.id}`);
    } catch (error) {
      console.error('Error joining game:', error);
      toast({
        title: "Error",
        description: "Failed to join game. Please try again.",
        variant: "destructive"
      });
    } finally {
      setJoining(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="max-w-md w-full mx-4">
          <CardHeader>
            <CardTitle className="text-center">Login Required</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-center text-muted-foreground">
              Please log in to join this debate.
            </p>
            <Button onClick={() => navigate('/')} className="w-full">
              Go to Login
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!game) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Card className="max-w-md w-full mx-4">
          <CardHeader>
            <CardTitle className="text-center">Game Not Found</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-center text-muted-foreground">
              This invite link is invalid or has expired.
            </p>
            <Button onClick={() => navigate('/')} className="w-full">
              Go Home
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const formatTime = (seconds: number) => {
    if (seconds < 60) return `${seconds}s`;
    return `${Math.floor(seconds / 60)}m`;
  };

  const getSideText = (side: string) => {
    switch (side) {
      case 'affirm': return 'Affirm';
      case 'negate': return 'Negate';
      case 'any': return 'Any';
      default: return side;
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <Card className="max-w-lg w-full mx-4">
        <CardHeader>
          <CardTitle className="text-center flex items-center justify-center gap-2">
            <MessageSquare className="h-5 w-5" />
            Join Custom Debate
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="text-center space-y-2">
            <h2 className="text-lg font-semibold">{game.topic}</h2>
            <p className="text-sm text-muted-foreground">
              Invited by <span className="font-medium">{game.creator_username}</span>
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm">Creator's Side</span>
              </div>
              <Badge variant="outline">
                {getSideText(game.creator_side)}
              </Badge>
            </div>

            <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm">Time per player</span>
              </div>
              <Badge variant="outline">
                {formatTime(game.time_limit)}
              </Badge>
            </div>
          </div>

          <div className="space-y-3">
            <Button 
              onClick={joinGame} 
              disabled={joining}
              className="w-full"
              size="lg"
            >
              {joining ? 'Joining...' : 'Join Debate'}
            </Button>
            
            <Button 
              variant="outline" 
              onClick={() => navigate('/')}
              className="w-full"
            >
              Cancel
            </Button>
          </div>

          <p className="text-xs text-muted-foreground text-center">
            You'll be automatically assigned to the opposite side
            {game.creator_side === 'any' && ' (or any side if creator chose any)'}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}