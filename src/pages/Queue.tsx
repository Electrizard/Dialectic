import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Users, ArrowLeft } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

export default function Queue() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [inQueue, setInQueue] = useState(false);
  const [loading, setLoading] = useState(false);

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
      // Get user's current elo rating
      const { data: profile } = await supabase
        .from('profiles')
        .select('elo_rating')
        .eq('user_id', user.id)
        .single();

      if (!profile) throw new Error('Profile not found');

      // Add to queue
      const { error } = await supabase
        .from('matchmaking_queue')
        .insert({
          user_id: user.id,
          elo_rating: profile.elo_rating
        });

      if (error) throw error;
      
      setInQueue(true);
      
      // Trigger matchmaking
      await supabase.functions.invoke('matchmaking');
      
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
          <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
          <h1 className="text-2xl font-bold text-accent">Matchmaking</h1>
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
              {!inQueue ? (
                <div className="text-center space-y-4">
                  <p className="text-muted-foreground">
                    Ready to enter the debate arena? You'll be matched with a player of similar skill level.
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
                      This usually takes less than a minute
                    </p>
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