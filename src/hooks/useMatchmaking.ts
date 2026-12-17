import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

const POLL_MS = 3000;

export type MatchPhase = 'idle' | 'joining' | 'searching' | 'found';
export type RankedRequest = { type: 'quick_play' } | { type: 'choose_topic'; topic: string; side: 'affirm' | 'negate' | 'any' };

/**
 * Ranked matchmaking (moved from the old Queue page): join_queue, then try_match every few seconds
 * plus a Realtime INSERT on debates, until a debate exists. Leaving the page or cancelling leaves
 * the queue. onFound runs once with the new debate's ID; onError with join_queue's error.
 */
export function useMatchmaking(userId: string, { onFound, onError }: {
  onFound: (debateId: string) => void;
  onError: (error: unknown) => void;
}) {
  const [phase, setPhase] = useState<MatchPhase>('idle');
  const [since, setSince] = useState(0);
  const phaseRef = useRef<MatchPhase>('idle');
  const handlers = useRef({ onFound, onError });
  handlers.current = { onFound, onError };

  const go = useCallback((p: MatchPhase) => { phaseRef.current = p; setPhase(p); }, []);

  const found = useCallback((debateId: string) => {
    if (phaseRef.current === 'found' || phaseRef.current === 'idle') return;
    go('found');
    handlers.current.onFound(debateId);
  }, [go]);

  const start = useCallback(async (req: RankedRequest) => {
    if (phaseRef.current !== 'idle') return;
    go('joining');
    const { data, error } = await supabase.rpc('join_queue', {
      p_queue_type: req.type,
      ...(req.type === 'choose_topic' ? { p_topic: req.topic, p_side: req.side } : {}),
    });
    if ((phaseRef.current as MatchPhase) !== 'joining') return; // cancelled meanwhile
    if (error) { go('idle'); handlers.current.onError(error); return; }
    setSince(Date.now());
    go('searching');
    if (data) found(data);
  }, [go, found]);

  const cancel = useCallback(async () => {
    const was = phaseRef.current;
    if (was !== 'joining' && was !== 'searching') return;
    go('idle');
    const { error } = await supabase.rpc('leave_queue');
    if (error) console.warn('leave_queue failed', error);
  }, [go]);

  // While queued, ask the server for a match every few seconds, and listen for one.
  useEffect(() => {
    if (phase !== 'searching') return;
    const check = async () => {
      const { data, error } = await supabase.rpc('try_match');
      if (error) console.warn('try_match failed', error);
      else if (data) found(data);
    };
    const timer = setInterval(check, POLL_MS);
    const channel = supabase
      .channel(`queue-${userId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'debates' }, (payload) => {
        const d = payload.new as { id: string; player1_id: string; player2_id: string };
        if (d.player1_id === userId || d.player2_id === userId) found(d.id);
      })
      .subscribe();
    return () => { clearInterval(timer); supabase.removeChannel(channel); };
  }, [phase, userId, found]);

  // Leave the queue when the page goes away (unless a debate was found).
  useEffect(() => {
    const leave = () => {
      const p = phaseRef.current;
      if (p === 'joining' || p === 'searching') supabase.rpc('leave_queue').then(() => undefined);
    };
    window.addEventListener('pagehide', leave);
    return () => { window.removeEventListener('pagehide', leave); leave(); };
  }, []);

  return { phase, since, start, cancel, found };
}
