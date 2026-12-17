// The old result card, kept only until Result C replaces it (UI integration, next phase).
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CheckCircle, XCircle, Handshake, Ban } from 'lucide-react';
import { parseJudgment, withUsernames, type Debate as DebateRow, type DebateOutcome } from '@/lib/debate';

export function DebateResult({ debate, outcome, opponentName, player1Name, player2Name, eloChange, onViewJudgment, onDashboard }: {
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
