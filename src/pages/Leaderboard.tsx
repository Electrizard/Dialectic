import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Trophy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageSpinner } from '@/components/RequireAuth';
import { supabase } from '@/integrations/supabase/client';
import { LEADERBOARD_MIN_GAMES, winRate, type LeaderboardRow } from '@/lib/history';

const TOP = 50;

export default function Leaderboard() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc('get_leaderboard', { p_limit: TOP }).then(({ data, error }) => {
      if (cancelled) return;
      if (error) {
        console.error('Error loading leaderboard:', error);
        setFailed(true);
      } else {
        setRows(data as LeaderboardRow[]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!rows && !failed) return <PageSpinner />;

  const me = rows?.find((r) => r.is_me);
  const top = rows?.filter((r) => r.rank <= TOP) ?? [];
  const meBelowTop = me && me.rank > TOP ? me : null;

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-3xl">
        <Button variant="ghost" onClick={() => navigate('/dashboard')} className="mb-4">
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Dashboard
        </Button>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-accent" />
              Leaderboard
            </CardTitle>
            <CardDescription>
              Ranked by Elo. Players appear after {LEADERBOARD_MIN_GAMES} rated games; custom games don't count.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {failed ? (
              <p className="text-sm text-muted-foreground">Couldn't load the leaderboard. Please refresh the page.</p>
            ) : top.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No one is ranked yet. Finish {LEADERBOARD_MIN_GAMES} ranked debates to be the first.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th scope="col" className="py-2 pr-2 w-12">#</th>
                      <th scope="col" className="py-2 pr-2">Player</th>
                      <th scope="col" className="py-2 pr-2 text-right">Elo</th>
                      <th scope="col" className="py-2 pr-2 text-right hidden sm:table-cell">W–L–D</th>
                      <th scope="col" className="py-2 text-right">Win rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...top, ...(meBelowTop ? [meBelowTop] : [])].map((row, i) => (
                      <tr
                        key={`${row.rank}-${row.username}`}
                        className={`border-b border-border last:border-0 ${row.is_me ? 'bg-accent/10 font-medium' : ''} ${
                          meBelowTop && i === top.length ? 'border-t-4' : ''
                        }`}
                        aria-current={row.is_me ? 'true' : undefined}
                      >
                        <td className="py-2 pr-2 text-muted-foreground">{row.rank}</td>
                        <td className="py-2 pr-2">
                          {row.username}
                          {row.is_me && <span className="ml-2 text-xs text-accent">(you)</span>}
                        </td>
                        <td className="py-2 pr-2 text-right font-semibold">{row.elo_rating}</td>
                        <td className="py-2 pr-2 text-right hidden sm:table-cell text-muted-foreground">
                          {row.wins}–{row.losses}–{row.ties}
                        </td>
                        <td className="py-2 text-right">{winRate(row.wins, row.games)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!failed && !me && top.length > 0 && (
              <p className="mt-4 text-sm text-muted-foreground">
                You'll appear here after {LEADERBOARD_MIN_GAMES} rated games.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
