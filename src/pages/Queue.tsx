import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Users, ArrowLeft, Clock } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

export default function Queue() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [inQueue, setInQueue] = useState(false);
  const [loading, setLoading] = useState(false);
  
  // Get queue parameters from URL
  const queueType = searchParams.get('type') || 'quick_play';
  const selectedTopic = searchParams.get('topic');
  const selectedSide = searchParams.get('side');

  useEffect(() => {
    if (!user) {
      navigate('/');
      return;
    }

    // Check if user is already in an active debate
    const checkActiveDebate = async () => {
      const { data: activeDebates } = await supabase
        .from('debates')
        .select('id')
        .in('status', ['active', 'waiting'])
        .or(`player1_id.eq.${user.id},player2_id.eq.${user.id}`)
        .limit(1);

      if (activeDebates && activeDebates.length > 0) {
        navigate(`/debate/${activeDebates[0].id}`);
        return;
      }
    };

    checkActiveDebate();

    // Clean up queue on component mount in case user is still in queue
    const cleanupQueue = async () => {
      await supabase
        .from('matchmaking_queue')
        .delete()
        .eq('user_id', user.id);
    };
    cleanupQueue();

    // Listen for matchmaking updates and queue status
    const channel = supabase
      .channel('matchmaking')
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'debates'
      }, (payload) => {
        const debate = payload.new as any;
        if (debate.player1_id === user.id || debate.player2_id === user.id) {
          navigate(`/debate/${debate.id}`);
        }
      })
      .on('postgres_changes', {
        event: 'DELETE',
        schema: 'public',
        table: 'matchmaking_queue',
        filter: `user_id=eq.${user.id}`
      }, () => {
        // User was removed from queue - update UI
        setInQueue(false);
      })
      .subscribe();

    // Monitor queue status every 5 seconds
    const queueMonitor = setInterval(async () => {
      if (inQueue) {
        const { data } = await supabase
          .from('matchmaking_queue')
          .select('id')
          .eq('user_id', user.id)
          .single();

        if (!data) {
          setInQueue(false);
        }
      }
    }, 5000);

    // Handle page unload/refresh - remove from queue
    const handleBeforeUnload = async () => {
      await supabase
        .from('matchmaking_queue')
        .delete()
        .eq('user_id', user.id);
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      supabase.removeChannel(channel);
      clearInterval(queueMonitor);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      // Also cleanup queue when component unmounts  
      supabase
        .from('matchmaking_queue')
        .delete()
        .eq('user_id', user.id);
    };
  }, [user, navigate]);

  const joinQueue = async () => {
    if (!user) return;
    
    setLoading(true);
    try {
      console.log('Joining queue with params:', { 
        queueType, 
        selectedTopic, 
        selectedSide 
      });

      // Get user's current elo rating
      const { data: profile } = await supabase
        .from('profiles')
        .select('elo_rating')
        .eq('user_id', user.id)
        .single();

      if (!profile) throw new Error('Profile not found');

      // Validate side value
      const validSides = ['affirm', 'negate', 'random'];
      const side = selectedSide && validSides.includes(selectedSide) ? selectedSide : null;

      console.log('Inserting into queue with side:', side);

      // Add to queue with topic and side preferences
      const { data, error } = await supabase
        .from('matchmaking_queue')
        .insert({
          user_id: user.id,
          elo_rating: profile.elo_rating,
          topic: selectedTopic,
          side: side as 'affirm' | 'negate' | 'random' | null,
          queue_type: queueType as 'quick_play' | 'choose_topic'
        })
        .select();

      if (error) {
        console.error('Database error:', error);
        throw error;
      }

      console.log('Successfully joined queue:', data);
      setInQueue(true);
      
      // Trigger matchmaking
      const { error: matchmakingError } = await supabase.functions.invoke('matchmaking');
      if (matchmakingError) {
        console.error('Matchmaking error:', matchmakingError);
      }
      
    } catch (error) {
      console.error('Error joining queue:', error);
    } finally {
      setLoading(false);
    }
  };

  const leaveQueue = async () => {
    if (!user) return;
    
    try {
      const { error } = await supabase
        .from('matchmaking_queue')
        .delete()
        .eq('user_id', user.id);

      if (error) throw error;
      setInQueue(false);
    } catch (error) {
      console.error('Error leaving queue:', error);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-4 flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => navigate(queueType === 'choose_topic' ? '/topic-selection' : '/debate-entry')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
          <h1 className="text-2xl font-bold text-accent">
            {queueType === 'choose_topic' ? 'Topic Match' : 'Quick Play'}
          </h1>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="max-w-md mx-auto">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-center">
                <Users className="h-5 w-5 text-accent" />
                Ranked Mode
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {selectedTopic && queueType === 'choose_topic' && (
                <div className="bg-muted/50 p-4 rounded-lg space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">Topic</Badge>
                    <span className="text-sm font-medium">{selectedTopic}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">Position</Badge>
                    <span className="text-sm capitalize">{selectedSide}</span>
                  </div>
                </div>
              )}
              
              {!inQueue ? (
                <div className="text-center space-y-4">
                  <p className="text-muted-foreground">
                    {queueType === 'choose_topic' 
                      ? `Looking for an opponent to debate the opposite side of "${selectedTopic}"`
                      : 'Ready to enter the debate arena? You\'ll be matched with a player of similar skill level on any topic.'
                    }
                  </p>
                  <Button 
                    onClick={joinQueue} 
                    disabled={loading}
                    className="w-full"
                    size="lg"
                  >
                    {loading ? 'Joining...' : 'Find Opponent'}
                  </Button>
                </div>
              ) : (
                <div className="text-center space-y-4">
                  <div className="relative">
                    <div className="mx-auto w-16 h-16 border-4 border-accent border-t-transparent rounded-full animate-spin"></div>
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg">Finding an opponent...</h3>
                    <p className="text-muted-foreground text-sm">
                      {queueType === 'choose_topic' 
                        ? 'Looking for someone to argue the opposite position'
                        : 'This usually takes less than a minute'
                      }
                    </p>
                    <div className="flex items-center justify-center gap-2 mt-2">
                      <Clock className="w-4 h-4 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">
                        {queueType === 'choose_topic' ? 'Topic-based matching' : 'Quick match'}
                      </span>
                    </div>
                  </div>
                  <Button 
                    onClick={leaveQueue} 
                    variant="outline"
                    className="w-full"
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}