import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, History as HistoryIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageSpinner } from '@/components/RequireAuth';
import { supabase } from '@/integrations/supabase/client';
import {
  describeResult, formatEloChange, HISTORY_PAGE_SIZE, sideLabel, type HistoryEntry, type ResultTone,
} from '@/lib/history';

const toneVariant: Record<ResultTone, 'default' | 'destructive' | 'secondary'> = {
  win: 'default',
  loss: 'destructive',
  neutral: 'secondary',
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export default function History() {
  const navigate = useNavigate();
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadPage = useCallback(async (offset: number) => {
    const { data, error } = await supabase.rpc('get_my_debate_history', {
      p_limit: HISTORY_PAGE_SIZE,
      p_offset: offset,
    });
    if (error) {
      console.error('Error loading debate history:', error);
      setFailed(true);
      return;
    }
    setFailed(false);
    const page = data as HistoryEntry[];
    setEntries((prev) => (offset === 0 ? page : [...(prev ?? []), ...page]));
    setHasMore(page.length === HISTORY_PAGE_SIZE);
  }, []);

  useEffect(() => {
    loadPage(0);
  }, [loadPage]);

  const loadMore = async () => {
    setLoadingMore(true);
    await loadPage(entries?.length ?? 0);
    setLoadingMore(false);
  };

  if (!entries && !failed) return <PageSpinner />;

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
              <HistoryIcon className="h-5 w-5 text-accent" />
              Debate History
            </CardTitle>
            <CardDescription>Your finished debates, newest first.</CardDescription>
          </CardHeader>
          <CardContent>
            {failed && !entries ? (
              <p className="text-sm text-muted-foreground">Couldn't load your debates. Please refresh the page.</p>
            ) : entries && entries.length === 0 ? (
              <p className="text-sm text-muted-foreground">No finished debates yet. Your results will appear here.</p>
            ) : (
              <ul className="divide-y divide-border">
                {entries?.map((entry) => {
                  const result = describeResult(entry.result, entry.ended_reason);
                  const change = formatEloChange(entry.my_elo_change);
                  return (
                    <li key={entry.id} className="py-4 flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-foreground break-words">{entry.topic}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          vs {entry.opponent_username ?? 'a deleted account'} · {sideLabel(entry.my_side)} ·{' '}
                          {entry.source === 'custom' ? 'Custom' : 'Ranked'} · {dateFormat.format(new Date(entry.ended_at))}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 sm:justify-end">
                        <Badge variant={toneVariant[result.tone]}>{result.label}</Badge>
                        {change && (
                          <span
                            className="text-sm font-semibold tabular-nums w-10 text-right"
                            aria-label={`Rating change ${change}`}
                          >
                            {change}
                          </span>
                        )}
                        {entry.has_judgment && (
                          <Button asChild variant="outline" size="sm">
                            <Link to={`/judgment/${entry.id}`}>Judgment</Link>
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {failed && entries && (
              <p className="mt-4 text-sm text-destructive">Couldn't load more debates. Please try again.</p>
            )}
            {hasMore && (
              <Button variant="outline" className="w-full mt-4" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? 'Loading...' : 'Load more'}
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
