import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Clock, Send, Flag, ArrowLeft, CheckCircle, XCircle, Handshake, Ban } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { PageSpinner } from '@/components/RequireAuth';
import {
  clocksAt,
  errorMessage,
  formatClock,
  getOutcome,
  mergeMessages,
  parseJudgment,
  withUsernames,
  type Debate as DebateRow,
  type DebateMessage,
  type DebateOutcome,
} from '@/lib/debate';

interface Profile {
  user_id: string;
  username: string;
  elo_rating: number;
}

const MAX_MESSAGE_LENGTH = 2000;

export default function Debate() {
  const { debateId } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [debate, setDebate] = useState<DebateRow | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [messages, setMessages] = useState<DebateMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  // Elo before the result, to show the real change once it is recorded.
  const startingElo = useRef<number | null>(null);
  const lastTimeoutClaim = useRef(0);

  const userId = user!.id; // RequireAuth guarantees a user.

  const loadProfiles = useCallback(async (d: DebateRow) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('user_id, username, elo_rating')
      .in('user_id', [d.player1_id, d.player2_id]);
    if (error) throw error;
    setProfiles(Object.fromEntries(data.map((p) => [p.user_id, p])));
    return data;
  }, []);

  const loadDebate = useCallback(async () => {
    if (!debateId) return null;
    const { data, error } = await supabase.from('debates').select('*').eq('id', debateId).maybeSingle();
    if (error) throw error;
    setDebate(data);
    return data;
  }, [debateId]);

  const loadMessages = useCallback(async () => {
    if (!debateId) return;
    const { data, error } = await supabase
      .from('debate_messages')
      .select('*')
      .eq('debate_id', debateId)
      .order('turn_number', { ascending: true });
    if (error) throw error;
    setMessages((prev) => mergeMessages(prev, data));
  }, [debateId]);

  // Initial load and realtime updates.
  useEffect(() => {
    if (!debateId) return;
    let cancelled = false;

    (async () => {
      try {
        const d = await loadDebate();
        if (d && !cancelled) {
          const people = await loadProfiles(d);
          if (getOutcome(d, userId).kind === 'active' || getOutcome(d, userId).kind === 'judging') {
            startingElo.current = people.find((p) => p.user_id === userId)?.elo_rating ?? null;
          }
          await loadMessages();
        }
      } catch (error) {
        console.error('Error loading debate', error);
        toast({ title: 'Error loading debate', description: 'Please try refreshing the page.', variant: 'destructive' });
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    // No server-side filters: Realtime validates filter columns against the anon role,
    // which cannot read game tables. Row-level security already limits these events to
    // the player's own debates, so pick this debate out here.
    const channel = supabase
      .channel(`debate-${debateId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'debates' }, (payload) => {
        const row = payload.new as DebateRow;
        if (row.id === debateId) setDebate(row);
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'debate_messages' }, (payload) => {
        const row = payload.new as DebateMessage;
        if (row.debate_id === debateId) setMessages((prev) => mergeMessages(prev, [row]));
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [debateId, userId, loadDebate, loadMessages, loadProfiles, toast]);

  const outcome: DebateOutcome | null = debate ? getOutcome(debate, userId) : null;
  const isActive = outcome?.kind === 'active';
  const isJudging = outcome?.kind === 'judging';

  // Tick the clocks once a second while the debate runs.
  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isActive]);

  // Realtime can miss events (sleeping laptops, flaky networks): re-read now and then.
  useEffect(() => {
    if (!isActive && !isJudging) return;
    const timer = setInterval(() => {
      loadDebate().catch(() => undefined);
      if (isActive) loadMessages().catch(() => undefined);
    }, isJudging ? 4000 : 15000);
    return () => clearInterval(timer);
  }, [isActive, isJudging, loadDebate, loadMessages]);

  // Once the result is in, refresh ratings to show the real Elo change.
  const resultRecorded = !!debate && !isActive && !isJudging;
  useEffect(() => {
    if (resultRecorded && debate) loadProfiles(debate).catch(() => undefined);
    // Only when the result first arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultRecorded]);

  const requestJudging = useCallback(async (id: string) => {
    const { error } = await supabase.functions.invoke('ai-judge', { body: { debate_id: id } });
    // If this fails the server-side job retries; the page keeps polling.
    if (error) console.warn('Judging request failed; it will be retried', error);
  }, []);

  // When the current player's clock reaches zero, ask the server to end the debate.
  const clocks = debate ? clocksAt(debate, now) : null;
  const currentClock = debate && clocks ? (debate.current_turn === debate.player1_id ? clocks.player1 : clocks.player2) : null;
  useEffect(() => {
    if (!debate || !isActive || currentClock !== 0) return;
    if (Date.now() - lastTimeoutClaim.current < 3000) return;
    lastTimeoutClaim.current = Date.now();
    supabase.rpc('claim_timeout', { p_debate_id: debate.id }).then(({ data, error }) => {
      if (error) console.warn('claim_timeout failed', error);
      else if (data) requestJudging(debate.id);
    });
  }, [debate, isActive, currentClock, now, requestJudging]);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast({ title: 'Could not complete that', description: errorMessage(error), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const sendMessage = () => run(async () => {
    if (!debate) return;
    const { data, error } = await supabase.rpc('submit_turn', { p_debate_id: debate.id, p_message: draft });
    if (error) throw error;
    const result = data as { status?: string } | null;
    if (result?.status === 'timeout') {
      toast({ title: "Time's up", description: 'Your clock ran out before the argument arrived.', variant: 'destructive' });
      await requestJudging(debate.id);
    } else {
      setDraft('');
    }
    await Promise.all([loadDebate(), loadMessages()]);
  });

  const requestEnd = () => run(async () => {
    const { error } = await supabase.rpc('request_end', { p_debate_id: debate!.id });
    if (error) throw error;
    toast({ title: 'End requested', description: "Waiting for your opponent's response." });
  });

  const respondToEnd = (accept: boolean) => run(async () => {
    const { data, error } = await supabase.rpc('respond_end', { p_debate_id: debate!.id, p_accept: accept });
    if (error) throw error;
    if (accept && data) await requestJudging(debate!.id);
    await loadDebate();
  });

  const abortGame = () => run(async () => {
    const { error } = await supabase.rpc('abort_debate', { p_debate_id: debate!.id });
    if (error) throw error;
    await loadDebate();
  });

  const forfeit = () => run(async () => {
    if (!window.confirm('Forfeit this debate? It counts as a loss.')) return;
    const { error } = await supabase.rpc('forfeit_debate', { p_debate_id: debate!.id });
    if (error) throw error;
    await loadDebate();
  });

  if (loading) return <PageSpinner />;

  if (!debate || !outcome || !clocks) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">Debate not found</p>
        <Button onClick={() => navigate('/dashboard')}>Return to Dashboard</Button>
      </div>
    );
  }

  const amPlayer1 = debate.player1_id === userId;
  const opponentId = amPlayer1 ? debate.player2_id : debate.player1_id;
  const me = profiles[userId];
  const opponent = profiles[opponentId];
  const mySide = amPlayer1 ? debate.player1_side : debate.player2_side;
  const opponentSide = amPlayer1 ? debate.player2_side : debate.player1_side;
  const myClock = amPlayer1 ? clocks.player1 : clocks.player2;
  const opponentClock = amPlayer1 ? clocks.player2 : clocks.player1;
  const isMyTurn = debate.current_turn === userId;
  const sideLabel = (side: string | null) => (side === 'affirm' ? 'Affirm' : side === 'negate' ? 'Negate' : '');

  if (!isActive) {
    return (
      <DebateResult
        debate={debate}
        outcome={outcome}
        opponentName={opponent?.username}
        player1Name={profiles[debate.player1_id]?.username}
        player2Name={profiles[debate.player2_id]?.username}
        eloChange={startingElo.current !== null && me ? me.elo_rating - startingElo.current : null}
        onViewJudgment={() => navigate(`/judgment/${debate.id}`)}
        onDashboard={() => navigate('/dashboard')}
      />
    );
  }

  const canAbort = !messages.some((m) => m.user_id === userId);
  const iRequestedEnd = debate.end_requested_by === userId;
  const opponentRequestedEnd = !!debate.end_requested_by && !iRequestedEnd;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
          <Badge variant={isMyTurn ? 'default' : 'secondary'}>{isMyTurn ? 'Your Turn' : "Opponent's Turn"}</Badge>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6">
        <div className="grid md:grid-cols-2 gap-4 mb-6">
          <PlayerCard name={me?.username} side={sideLabel(mySide)} elo={me?.elo_rating} clock={myClock} running={isMyTurn} />
          <PlayerCard name={opponent?.username} side={sideLabel(opponentSide)} elo={opponent?.elo_rating} clock={opponentClock} running={!isMyTurn} />
        </div>

        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-center">
              <span className="text-accent">Topic:</span> {debate.topic}
            </CardTitle>
          </CardHeader>
        </Card>

        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Debate Messages</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 max-h-96 overflow-y-auto">
            {messages.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">
                No messages yet. {isMyTurn ? 'You start!' : 'Waiting for opponent...'}
              </p>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={`p-4 rounded-lg max-w-[80%] ${message.user_id === userId ? 'bg-accent/20 ml-auto' : 'bg-muted'}`}
                >
                  <div className="flex justify-between items-start mb-2 gap-4">
                    <span className="font-semibold text-sm">
                      {profiles[message.user_id]?.username} (Turn {message.turn_number})
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(message.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-sm whitespace-pre-wrap break-words">{message.message}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 space-y-4">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={isMyTurn ? 'Type your argument...' : 'Wait for your turn...'}
              disabled={!isMyTurn}
              maxLength={MAX_MESSAGE_LENGTH}
              rows={3}
            />
            <div className="flex flex-wrap justify-between items-center gap-2">
              <div className="flex flex-wrap gap-2">
                {canAbort && (
                  <Button onClick={abortGame} variant="outline" size="sm" disabled={busy}>
                    Abort Game
                  </Button>
                )}
                {opponentRequestedEnd && (
                  <>
                    <Button onClick={() => respondToEnd(true)} variant="outline" size="sm" disabled={busy}>
                      Accept End
                    </Button>
                    <Button onClick={() => respondToEnd(false)} variant="outline" size="sm" disabled={busy}>
                      Decline End
                    </Button>
                  </>
                )}
                {!debate.end_requested_by && (
                  <Button onClick={requestEnd} variant="outline" size="sm" disabled={busy}>
                    <Flag className="h-4 w-4 mr-2" />
                    Request End
                  </Button>
                )}
                {iRequestedEnd && (
                  <span className="text-sm text-muted-foreground self-center">End requested, waiting for opponent…</span>
                )}
                <Button onClick={forfeit} variant="destructive" size="sm" disabled={busy}>
                  <Flag className="h-4 w-4 mr-2" />
                  Forfeit
                </Button>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground">
                  {draft.length}/{MAX_MESSAGE_LENGTH}
                </span>
                <Button onClick={sendMessage} disabled={!isMyTurn || !draft.trim() || busy}>
                  <Send className="h-4 w-4 mr-2" />
                  {busy ? 'Sending...' : 'Send'}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function PlayerCard({ name, side, elo, clock, running }: {
  name?: string; side: string; elo?: number; clock: number; running: boolean;
}) {
  return (
    <Card>
      <CardContent className="p-4 flex justify-between items-center">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-semibold">{name}</h3>
            {side && <Badge variant="outline" className="text-xs">{side}</Badge>}
          </div>
          <p className="text-sm text-muted-foreground">Elo: {elo}</p>
        </div>
        <div className={`flex items-center gap-1 text-sm ${running ? 'text-accent font-bold' : ''}`}>
          <Clock className="h-4 w-4" />
          {formatClock(clock)}
        </div>
      </CardContent>
    </Card>
  );
}

function DebateResult({ debate, outcome, opponentName, player1Name, player2Name, eloChange, onViewJudgment, onDashboard }: {
  debate: DebateRow;
  outcome: DebateOutcome;
  opponentName?: string;
  player1Name?: string;
  player2Name?: string;
  eloChange: number | null;
  onViewJudgment: () => void;
  onDashboard: () => void;
}) {
  const judgment = parseJudgment(debate.ai_judgment);
  const spinner = <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-accent" />;
  const view: Record<DebateOutcome['kind'], { icon: React.ReactNode; title: string; detail?: string }> = {
    active: { icon: spinner, title: 'Debate in progress' },
    judging: { icon: spinner, title: 'Judging debate…', detail: 'The AI judge is reading the debate. This usually takes a few seconds.' },
    win: { icon: <CheckCircle className="h-8 w-8 text-green-500" />, title: 'You win the debate!' },
    loss: { icon: <XCircle className="h-8 w-8 text-red-500" />, title: `${opponentName ?? 'Your opponent'} wins the debate` },
    draw: { icon: <Handshake className="h-8 w-8 text-yellow-500" />, title: 'No clear winner: a draw' },
    aborted: { icon: <Ban className="h-8 w-8 text-muted-foreground" />, title: 'Game aborted', detail: 'No result was recorded.' },
    no_contest: { icon: <Ban className="h-8 w-8 text-muted-foreground" />, title: 'No contest', detail: 'This debate could not be judged, so no result was recorded.' },
    opponent_forfeited: { icon: <CheckCircle className="h-8 w-8 text-green-500" />, title: `${opponentName ?? 'Your opponent'} forfeited` },
    you_forfeited: { icon: <XCircle className="h-8 w-8 text-red-500" />, title: 'You forfeited the debate' },
  };
  const { icon, title, detail } = view[outcome.kind];
  const judged = ['win', 'loss', 'draw'].includes(outcome.kind) && judgment;
  const reasoning = judged && judgment.reasoning ? withUsernames(judgment.reasoning, player1Name, player2Name) : null;
  const abortReason = outcome.kind === 'aborted' && judgment?.reasoning ? judgment.reasoning : null;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="max-w-md w-full">
        <CardContent className="text-center p-8">
          <div className="mb-4 flex justify-center">{icon}</div>
          <h2 className="text-2xl font-bold mb-2">{title}</h2>
          {(detail || abortReason) && <p className="text-sm text-muted-foreground mb-4">{abortReason ?? detail}</p>}

          {debate.source === 'ranked' && eloChange !== null && eloChange !== 0 && (
            <p className={`mb-4 text-lg font-semibold ${eloChange > 0 ? 'text-green-500' : 'text-red-500'}`}>
              {eloChange > 0 ? '+' : ''}{eloChange} Elo
            </p>
          )}
          {debate.source === 'custom' && (
            <p className="mb-4 text-sm text-muted-foreground">Custom Game — Elo not affected</p>
          )}

          {reasoning && (
            <div className="text-left space-y-2 mb-6">
              <h3 className="font-semibold">AI Analysis:</h3>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">{reasoning}</p>
            </div>
          )}

          {judged && (
            <Button onClick={onViewJudgment} variant="outline" className="w-full mb-4">
              View Full Judgment
            </Button>
          )}
          <Button onClick={onDashboard} className="w-full">
            Return to Dashboard
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
