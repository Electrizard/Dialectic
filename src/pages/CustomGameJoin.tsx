import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Clock, Users, MessageSquare } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { PageSpinner } from '@/components/RequireAuth';
import { errorMessage } from '@/lib/debate';

interface InvitePreview {
  topic: string;
  creator_side: string;
  time_limit: number;
  expires_at: string;
  creator_username: string;
  is_creator: boolean;
}

const SIDE_TEXT: Record<string, string> = { affirm: 'Affirm', negate: 'Negate', any: 'Any' };

function formatLimit(seconds: number) {
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m`;
}

function Message({ title, text, action }: { title: string; text: string; action: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <Card className="max-w-md w-full mx-4">
        <CardHeader>
          <CardTitle className="text-center">{title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-center text-muted-foreground">{text}</p>
          {action}
        </CardContent>
      </Card>
    </div>
  );
}

export default function CustomGameJoin() {
  const { inviteCode } = useParams<{ inviteCode: string }>();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [game, setGame] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);

  // The preview is readable signed out, so a friend can see the invite before signing in.
  useEffect(() => {
    if (authLoading || !inviteCode) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.rpc('get_custom_game', { p_invite_code: inviteCode });
      if (cancelled) return;
      if (error) console.error('Error loading invite', error);
      setGame(data?.[0] ?? null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [inviteCode, authLoading, user?.id]);

  const joinGame = async () => {
    if (!inviteCode) return;
    setJoining(true);
    try {
      const { data: debateId, error } = await supabase.rpc('join_custom_game', { p_invite_code: inviteCode });
      if (error) throw error;
      navigate(`/debate/${debateId}`, { replace: true });
    } catch (error) {
      toast({ title: 'Could not join', description: errorMessage(error), variant: 'destructive' });
    } finally {
      setJoining(false);
    }
  };

  if (authLoading || (loading && inviteCode)) return <PageSpinner />;

  const home = (
    <Button onClick={() => navigate('/')} className="w-full">
      Go Home
    </Button>
  );

  if (!game || new Date(game.expires_at) < new Date()) {
    return <Message title="Game Not Found" text="This invite link is invalid, has been used or has expired." action={home} />;
  }

  const preview = (
    <div className="space-y-4">
      <div className="text-center space-y-2">
        <h2 className="text-lg font-semibold">{game.topic}</h2>
        <p className="text-sm text-muted-foreground">
          Invited by <span className="font-medium">{game.creator_username}</span>
        </p>
      </div>
      <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm">Creator's Side</span>
        </div>
        <Badge variant="outline">{SIDE_TEXT[game.creator_side] ?? game.creator_side}</Badge>
      </div>
      <div className="flex items-center justify-between p-3 bg-muted rounded-lg">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm">Time per player</span>
        </div>
        <Badge variant="outline">{formatLimit(game.time_limit)}</Badge>
      </div>
    </div>
  );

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
          {preview}
          {!user ? (
            <div className="space-y-3">
              <p className="text-center text-sm text-muted-foreground">
                Sign in or create an account, then open this link again to join.
              </p>
              <Button onClick={() => navigate('/')} className="w-full">
                Go to Sign In
              </Button>
            </div>
          ) : game.is_creator ? (
            <div className="space-y-3">
              <p className="text-center text-sm text-muted-foreground">
                This is your invite. Send the link to a friend; the debate starts when they join.
              </p>
              <Button onClick={() => navigate('/dashboard')} className="w-full">
                Back to Dashboard
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <Button onClick={joinGame} disabled={joining} className="w-full" size="lg">
                {joining ? 'Joining...' : 'Join Debate'}
              </Button>
              <Button variant="outline" onClick={() => navigate('/')} className="w-full">
                Cancel
              </Button>
              <p className="text-xs text-muted-foreground text-center">
                You'll take the opposite side{game.creator_side === 'any' ? ' (sides are assigned at random)' : ''}.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
