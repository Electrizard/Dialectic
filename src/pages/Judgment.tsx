import { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, Trophy, TrendingUp, Handshake, MessageSquare } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { PageSpinner } from '@/components/RequireAuth';
import {
  getOutcome,
  parseJudgment,
  withUsernames,
  type Debate,
  type DebateMessage,
} from '@/lib/debate';

interface Profile {
  user_id: string;
  username: string;
}

const POSITIVE = ['High', 'On-topic', 'Logical', 'Engaged', 'Well-supported', 'Valid'];
const NEUTRAL = ['Medium', 'Tangential', 'Incomplete', 'Avoided', 'Partial', 'Questionable'];
const NEGATIVE = ['Low', 'Off-topic', 'Contradictory', 'Ignored', 'Unsupported', 'Invalid'];

function assessmentVariant(value: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (POSITIVE.includes(value)) return 'default';
  if (NEUTRAL.includes(value)) return 'secondary';
  if (NEGATIVE.includes(value)) return 'destructive';
  return 'outline';
}

export default function Judgment() {
  const { debateId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const userId = user!.id; // RequireAuth guarantees a user.

  const [debate, setDebate] = useState<Debate | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [messages, setMessages] = useState<DebateMessage[]>([]);
  const [loading, setLoading] = useState(true);

  const loadDebate = useCallback(async () => {
    if (!debateId) return null;
    const { data, error } = await supabase.from('debates').select('*').eq('id', debateId).maybeSingle();
    if (error) throw error;
    setDebate(data);
    return data;
  }, [debateId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const d = await loadDebate();
        if (!d || cancelled) return;
        const [{ data: people, error: peopleError }, { data: msgs, error: msgError }] = await Promise.all([
          supabase.from('profiles').select('user_id, username').in('user_id', [d.player1_id, d.player2_id]),
          supabase.from('debate_messages').select('*').eq('debate_id', d.id).order('turn_number'),
        ]);
        if (peopleError) throw peopleError;
        if (msgError) throw msgError;
        if (cancelled) return;
        setProfiles(Object.fromEntries(people.map((p) => [p.user_id, p])));
        setMessages(msgs);
      } catch (error) {
        console.error('Error loading judgment', error);
        toast({ title: 'Error loading judgment', description: 'Please try refreshing the page.', variant: 'destructive' });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadDebate, toast]);

  const outcome = debate ? getOutcome(debate, userId).kind : null;
  const pending = outcome === 'active' || outcome === 'judging';

  // Keep checking until the judge's verdict is recorded.
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => loadDebate().catch(() => undefined), 4000);
    return () => clearInterval(timer);
  }, [pending, loadDebate]);

  if (loading) return <PageSpinner />;

  const judgment = debate ? parseJudgment(debate.ai_judgment) : null;
  const judged = outcome === 'win' || outcome === 'loss' || outcome === 'draw';

  if (!debate || !judged || !judgment) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="max-w-md w-full">
          <CardContent className="text-center p-8 space-y-4">
            {pending && <div className="mx-auto animate-spin rounded-full h-8 w-8 border-b-2 border-accent" />}
            <p className="text-muted-foreground">
              {!debate
                ? 'Debate not found.'
                : pending
                  ? 'The AI judge is still reading this debate. This page updates automatically.'
                  : 'This debate has no AI judgment.'}
            </p>
            <Button onClick={() => navigate('/dashboard')}>Return to Dashboard</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const p1 = profiles[debate.player1_id]?.username;
  const p2 = profiles[debate.player2_id]?.username;
  const text = (s?: string) => (s ? withUsernames(s, p1, p2) : '');
  const winnerIsP1 = debate.winner_id === debate.player1_id;
  const winnerName = debate.winner_id ? (winnerIsP1 ? p1 : p2) : null;
  const loserName = debate.winner_id ? (winnerIsP1 ? p2 : p1) : null;
  const analysis = judgment.detailed_analysis;
  const winnerStrengths = analysis && (winnerIsP1 ? analysis.player1_strengths : analysis.player2_strengths);
  const loserWeaknesses = analysis && (winnerIsP1 ? analysis.player2_weaknesses : analysis.player1_weaknesses);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-4">
          <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Button>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6 max-w-4xl space-y-8">
        <div className="text-center">
          <h1 className="text-3xl font-bold mb-2">Debate Judgment</h1>
          <p className="text-muted-foreground">{debate.topic}</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {winnerName ? <Trophy className="h-5 w-5 text-yellow-500" /> : <Handshake className="h-5 w-5 text-yellow-500" />}
              {winnerName ? `${winnerName} won` : 'No clear winner'}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {judgment.reasoning && <p className="leading-relaxed whitespace-pre-wrap">{text(judgment.reasoning)}</p>}
            {analysis?.overall_assessment && (
              <p className="leading-relaxed text-muted-foreground whitespace-pre-wrap">{text(analysis.overall_assessment)}</p>
            )}
          </CardContent>
        </Card>

        {winnerName && winnerStrengths && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-yellow-500" />
                What {winnerName} did well
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="leading-relaxed whitespace-pre-wrap">{text(winnerStrengths)}</p>
            </CardContent>
          </Card>
        )}

        {loserName && loserWeaknesses && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-blue-500" />
                What {loserName} could improve
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="leading-relaxed whitespace-pre-wrap">{text(loserWeaknesses)}</p>
            </CardContent>
          </Card>
        )}

        {!winnerName && analysis && (
          <Card>
            <CardHeader>
              <CardTitle>Feedback for both players</CardTitle>
            </CardHeader>
            <CardContent className="grid md:grid-cols-2 gap-6">
              {[
                { name: p1, strengths: analysis.player1_strengths, weaknesses: analysis.player1_weaknesses },
                { name: p2, strengths: analysis.player2_strengths, weaknesses: analysis.player2_weaknesses },
              ].map((p, i) => (
                <div key={i} className="space-y-2">
                  <h4 className="font-semibold">{p.name}</h4>
                  {p.strengths && <p className="text-sm whitespace-pre-wrap"><strong>Strengths:</strong> {text(p.strengths)}</p>}
                  {p.weaknesses && <p className="text-sm whitespace-pre-wrap"><strong>To improve:</strong> {text(p.weaknesses)}</p>}
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {judgment.criteria_assessments && (
          <Card>
            <CardHeader>
              <CardTitle>Evaluation Criteria</CardTitle>
            </CardHeader>
            <CardContent className="grid md:grid-cols-2 gap-6">
              {([
                [p1, judgment.criteria_assessments.player1, judgment.minimum_standards_met?.player1],
                [p2, judgment.criteria_assessments.player2, judgment.minimum_standards_met?.player2],
              ] as const).map(([name, criteria, standardsMet], i) => (
                <div key={i} className="space-y-3">
                  <h4 className="font-semibold text-lg">{name}</h4>
                  {Object.entries(criteria ?? {}).map(([criterion, value]) => (
                    <div key={criterion} className="flex items-center justify-between">
                      <span className="text-sm font-medium capitalize">{criterion.replace(/_/g, ' ')}:</span>
                      <Badge variant={assessmentVariant(value)} className="text-xs">{value}</Badge>
                    </div>
                  ))}
                  {standardsMet !== undefined && (
                    <div className="pt-2 border-t flex items-center justify-between">
                      <span className="text-sm font-medium">Minimum Standards:</span>
                      <Badge variant={standardsMet ? 'default' : 'destructive'} className="text-xs">
                        {standardsMet ? 'Met' : 'Not Met'}
                      </Badge>
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {messages.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-accent" />
                Transcript
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {messages.map((m) => (
                <div key={m.id} className="border-l-4 border-accent/30 pl-4 py-2">
                  <p className="text-xs text-muted-foreground mb-1">
                    {profiles[m.user_id]?.username} · Turn {m.turn_number}
                  </p>
                  <p className="text-sm whitespace-pre-wrap break-words">{m.message}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <div className="text-center pb-8">
          <Button onClick={() => navigate('/dashboard')}>Return to Dashboard</Button>
        </div>
      </div>
    </div>
  );
}
