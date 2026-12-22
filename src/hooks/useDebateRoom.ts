import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import {
  clocksAt, errorMessage, getOutcome, mergeMessages,
  type Debate as DebateRow, type DebateMessage, type DebateOutcome,
} from '@/lib/debate';
import { measureServerOffset, serverNow } from '@/lib/serverClock';

export interface Profile { user_id: string; username: string; elo_rating: number }
export type Connection = 'ok' | 'reconnecting' | 'offline';

/** Server messages players can act on, in the room's words. Anything else gets the fallback. */
function friendly(error: unknown, fallback: string): string {
  const m = errorMessage(error, '');
  if (/not your turn/i.test(m)) return 'It isn’t your turn any more. Your draft is still here.';
  if (/not started yet/i.test(m)) return 'The clocks haven’t started yet. Send again in a moment.';
  if (/has ended/i.test(m)) return 'The debate has already ended.';
  if (/too long/i.test(m)) return 'Your argument is over 2,000 characters.';
  if (/only abort before/i.test(m)) return 'You can only abort before your first argument.';
  if (/contact details/i.test(m)) return 'Remove email addresses and phone numbers, then send again. Your draft is still here.';
  return fallback;
}

/**
 * Everything the debate room needs from the server (moved from the old Debate page, unchanged in
 * behaviour): the debate, both profiles and the messages; Realtime with no filter; a re-read every
 * 15 s (4 s while judging); a 1 s tick; claim_timeout when the current clock reaches zero, then the
 * judge; and the actions. Times follow the server's clock (server_now), so the grace period before
 * the first clock is the same on both screens.
 */
export function useDebateRoom(debateId: string, userId: string) {
  const [debate, setDebate] = useState<DebateRow | null>(null);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [messages, setMessages] = useState<DebateMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState<null | 'send' | 'end' | 'respond' | 'abort' | 'forfeit'>(null);
  const [now, setNow] = useState(() => serverNow());
  /** The last request to the judge failed (the server's job retries on its own). */
  const [judgeFailed, setJudgeFailed] = useState(false);
  const [asking, setAsking] = useState(false);
  const [connection, setConnection] = useState<Connection>(() => (navigator.onLine === false ? 'offline' : 'ok'));
  // Elo before the result, to show the real change once it is recorded.
  const startingElo = useRef<number | null>(null);
  const lastTimeoutClaim = useRef(0);

  const loadProfiles = useCallback(async (d: DebateRow) => {
    const { data, error } = await supabase.from('profiles').select('user_id, username, elo_rating').in('user_id', [d.player1_id, d.player2_id]);
    if (error) throw error;
    setProfiles(Object.fromEntries(data.map((p) => [p.user_id, p])));
    return data;
  }, []);

  const loadDebate = useCallback(async () => {
    const { data, error } = await supabase.from('debates').select('*').eq('id', debateId).maybeSingle();
    if (error) throw error;
    setDebate(data);
    return data;
  }, [debateId]);

  const loadMessages = useCallback(async () => {
    const { data, error } = await supabase.from('debate_messages').select('*').eq('debate_id', debateId).order('turn_number', { ascending: true });
    if (error) throw error;
    setMessages((prev) => mergeMessages(prev, data));
  }, [debateId]);

  const reread = useCallback(() => {
    loadDebate().catch(() => undefined);
    loadMessages().catch(() => undefined);
  }, [loadDebate, loadMessages]);

  // Initial load and Realtime.
  useEffect(() => {
    let cancelled = false;
    let everSubscribed = false;
    let lost = false;
    (async () => {
      try {
        measureServerOffset().then(() => { if (!cancelled) setNow(serverNow()); });
        const d = await loadDebate();
        if (d && !cancelled) {
          const people = await loadProfiles(d);
          const k = getOutcome(d, userId).kind;
          if (k === 'active' || k === 'judging') startingElo.current = people.find((p) => p.user_id === userId)?.elo_rating ?? null;
          await loadMessages();
        }
      } catch (error) {
        console.error('Error loading debate', error);
        if (!cancelled) setLoadFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    // No server-side filters: Realtime validates filter columns against the anon role, which
    // cannot read game tables. Row-level security already limits these events to the player's
    // own debates, so pick this debate out here.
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
      .subscribe((status) => {
        if (cancelled) return;
        if (status === 'SUBSCRIBED') {
          // Back after a drop: catch up on anything Realtime missed.
          if (lost) reread();
          lost = false;
          everSubscribed = true;
          setConnection(navigator.onLine === false ? 'offline' : 'ok');
        } else if (everSubscribed && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED')) {
          lost = true;
          setConnection(navigator.onLine === false ? 'offline' : 'reconnecting');
        }
      });

    const online = () => { setConnection('ok'); reread(); };
    const offline = () => setConnection('offline');
    const visible = () => { if (document.visibilityState === 'visible') { reread(); measureServerOffset(); } };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    document.addEventListener('visibilitychange', visible);
    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [debateId, userId, loadDebate, loadMessages, loadProfiles, reread]);

  const outcome: DebateOutcome | null = debate ? getOutcome(debate, userId) : null;
  const isActive = outcome?.kind === 'active';
  const isJudging = outcome?.kind === 'judging';

  // Tick the clocks while the debate runs (four times a second, so the start lines up closely),
  // and once a second while judging (for the "taking longer" line).
  useEffect(() => {
    if (!isActive && !isJudging) return;
    setNow(serverNow());
    const timer = setInterval(() => setNow(serverNow()), isActive ? 250 : 1000);
    return () => clearInterval(timer);
  }, [isActive, isJudging]);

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
    setJudgeFailed(!!error);
    return !error;
  }, []);

  /** Asks the judge again (safe: the server judges a debate once, and ignores a request while it reads). */
  const askJudge = useCallback(async () => {
    if (!debate || asking) return;
    setAsking(true);
    try {
      await requestJudging(debate.id);
      await loadDebate().catch(() => undefined);
    } finally {
      setAsking(false);
    }
  }, [debate, asking, requestJudging, loadDebate]);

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

  /**
   * Seconds until the first clock starts (0 once it has). Only the start grace counts: every
   * argument moves turn_started_at to the server's now, which a small error in the clock estimate
   * could otherwise read as "starts in 1 second". So it applies only while no argument has been
   * made and turn_started_at is still the first one this room saw, with a quarter second of slack.
   */
  const firstStart = useRef<{ id: string; at: string } | null>(null);
  if (debate?.turn_started_at && firstStart.current?.id !== debate.id) firstStart.current = { id: debate.id, at: debate.turn_started_at };
  const startsIn = debate && isActive && debate.turn_started_at && messages.length === 0 && debate.turn_started_at === firstStart.current?.at
    ? Math.max(0, Math.ceil((new Date(debate.turn_started_at).getTime() - now - 250) / 1000))
    : 0;

  const run = async (kind: NonNullable<typeof busy>, fail: string, action: () => Promise<void>) => {
    if (busy) return false;
    setBusy(kind);
    try {
      await action();
      return true;
    } catch (error) {
      toast({ title: fail, description: friendly(error, 'Check your connection and try again. The debate goes on.') });
      return false;
    } finally {
      setBusy(null);
    }
  };

  /** Sends the draft as the next turn. Resolves true when it was recorded (clear the draft then). */
  const send = (draft: string) => {
    let recorded = false;
    return run('send', 'Your argument wasn’t sent', async () => {
      if (!debate) return;
      const { data, error } = await supabase.rpc('submit_turn', { p_debate_id: debate.id, p_message: draft });
      if (error) throw error;
      const result = data as { status?: string } | null;
      if (result?.status === 'timeout') {
        toast({ title: 'Time’s up', description: 'Your clock ran out before the argument arrived.' });
        await requestJudging(debate.id);
      } else recorded = true;
      await Promise.all([loadDebate(), loadMessages()]);
    }).then(() => recorded);
  };

  const requestEnd = () => run('end', 'Your end request wasn’t sent', async () => {
    const { error } = await supabase.rpc('request_end', { p_debate_id: debate!.id });
    if (error) throw error;
    await loadDebate();
    toast({ title: 'End requested', description: 'Waiting for your opponent to agree.', className: 'live' });
  });

  const respondEnd = (accept: boolean) => run('respond', accept ? 'The debate wasn’t ended' : 'Your answer wasn’t sent', async () => {
    const { data, error } = await supabase.rpc('respond_end', { p_debate_id: debate!.id, p_accept: accept });
    if (error) throw error;
    if (accept && data) await requestJudging(debate!.id);
    else if (!accept) toast({ title: 'You kept the debate going' });
    await loadDebate();
  });

  const abort = () => run('abort', 'The debate wasn’t aborted', async () => {
    const { error } = await supabase.rpc('abort_debate', { p_debate_id: debate!.id });
    if (error) throw error;
    await loadDebate();
  });

  const forfeit = () => run('forfeit', 'The forfeit didn’t go through', async () => {
    const { error } = await supabase.rpc('forfeit_debate', { p_debate_id: debate!.id });
    if (error) throw error;
    await loadDebate();
  });

  return {
    loading, loadFailed, debate, profiles, messages, outcome, clocks, now, startsIn, connection, busy,
    startingElo: startingElo.current, judgeFailed, asking, askJudge, send, requestEnd, respondEnd, abort, forfeit, reread,
  };
}
