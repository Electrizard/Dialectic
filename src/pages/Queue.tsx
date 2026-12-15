import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Users, ArrowLeft, Clock } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/debate';

const POLL_MS = 3000;

export default function Queue() {
  const { user } = useAuth();
  const userId = user!.id; // RequireAuth guarantees a user.
  const navigate = useNavigate();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const [inQueue, setInQueue] = useState(false);
  const [joining, setJoining] = useState(false);
  const inQueueRef = useRef(false);

  const queueType = searchParams.get('type') === 'choose_topic' ? 'choose_topic' : 'quick_play';
  const selectedTopic = searchParams.get('topic');
  const selectedSide = searchParams.get('side');

  const setQueued = (value: boolean) => {
    inQueueRef.current = value;
    setInQueue(value);
  };

  const goToDebate = useCallback((debateId: string) => {
    inQueueRef.current = false;
    navigate(`/debate/${debateId}`, { replace: true });
  }, [navigate]);

  // If a debate is already running, go there; otherwise make sure we start outside the queue.
  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from('debates')
        .select('id')
        .in('status', ['active', 'waiting'])
        .or(`player1_id.eq.${userId},player2_id.eq.${userId}`)
        .limit(1);
      if (data?.length) goToDebate(data[0].id);
    })();
  }, [userId, goToDebate]);

  // While queued, ask the server for a match every few seconds (and listen for one).
  useEffect(() => {
    if (!inQueue) return;
    const check = async () => {
      const { data, error } = await supabase.rpc('try_match');
      if (error) console.warn('try_match failed', error);
      else if (data && inQueueRef.current) goToDebate(data);
    };
    const timer = setInterval(check, POLL_MS);
    const channel = supabase
      .channel(`queue-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'debates' }, (payload) => {
        const d = payload.new as { id: string; player1_id: string; player2_id: string };
        if (d.player1_id === userId || d.player2_id === userId) goToDebate(d.id);
      })
      .subscribe();
    return () => {
      clearInterval(timer);
      supabase.removeChannel(channel);
    };
  }, [inQueue, userId, goToDebate]);

  // Leave the queue when leaving the page (unless we are going to a debate).
  useEffect(() => {
    const leave = () => {
      if (inQueueRef.current) supabase.rpc('leave_queue').then(() => undefined);
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);

  const joinQueue = async () => {
    setJoining(true);
    try {
      const { data, error } = await supabase.rpc('join_queue', {
        p_queue_type: queueType,
        ...(queueType === 'choose_topic' ? { p_topic: selectedTopic ?? '', p_side: selectedSide ?? 'any' } : {}),
      });
      if (error) throw error;
      if (data) goToDebate(data);
      else setQueued(true);
    } catch (error) {
      toast({ title: 'Could not join the queue', description: errorMessage(error), variant: 'destructive' });
    } finally {
      setJoining(false);
    }
  };

  const leaveQueue = async () => {
    setQueued(false);
    const { error } = await supabase.rpc('leave_queue');
    if (error) toast({ title: 'Could not leave the queue', description: errorMessage(error), variant: 'destructive' });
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
                      ? `Looking for an opponent to debate "${selectedTopic}"`
                      : "Ready to enter the debate arena? You'll be matched with the closest-rated player available, on a random topic."}
                  </p>
                  <Button onClick={joinQueue} disabled={joining} className="w-full" size="lg">
                    {joining ? 'Joining...' : 'Find Opponent'}
                  </Button>
                </div>
              ) : (
                <div className="text-center space-y-4">
                  <div className="mx-auto w-16 h-16 border-4 border-accent border-t-transparent rounded-full animate-spin" />
                  <div>
                    <h3 className="font-semibold text-lg">Finding an opponent...</h3>
                    <p className="text-muted-foreground text-sm">
                      {queueType === 'choose_topic'
                        ? 'Looking for someone to take the other side'
                        : 'You will be matched as soon as another player joins'}
                    </p>
                    <div className="flex items-center justify-center gap-2 mt-2">
                      <Clock className="w-4 h-4 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">
                        {queueType === 'choose_topic' ? 'Topic-based matching' : 'Quick match'}
                      </span>
                    </div>
                  </div>
                  <Button onClick={leaveQueue} variant="outline" className="w-full">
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
