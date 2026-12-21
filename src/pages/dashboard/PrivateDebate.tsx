import { useEffect, useRef, useState } from 'react';
import { Segmented } from '@/components/ds/Segmented';
import { TickLoader } from '@/components/ds/TickLoader';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/debate';
import { accountBlockOf } from '@/lib/legal';

type Side = 'affirm' | 'negate' | 'any';
type Seconds = 60 | 180 | 300;
type Invite =
  | { st: 'idle' | 'empty' | 'busy' }
  | { st: 'failed'; message: string }
  | { st: 'out' | 'copy-failed'; code: string };

const SIDE_TXT: Record<Side, string> = { affirm: 'You argue for', negate: 'You argue against', any: 'Sides are drawn at random' };
/** The open invite, kept for this tab so a reload shows it again (it stays valid on the server). */
const KEY = 'dialectic:invite';

/**
 * The private debate panel (Dashboard H, right): a proposition, a side, a clock, and the life of
 * its invite: create_custom_game, Copy link, cancel_custom_game. When someone joins, the
 * dashboard's useDebateStatus opens the debate. Leaving the dashboard cancels an unused invite.
 */
export function PrivateDebate({ userId }: { userId: string }) {
  const [topic, setTopic] = useState('');
  const [side, setSide] = useState<Side>('any');
  const [seconds, setSeconds] = useState<Seconds>(300);
  const [inv, setInv] = useState<Invite>({ st: 'idle' });
  const codeBox = useRef<HTMLElement>(null);
  const propBox = useRef<HTMLTextAreaElement>(null);
  const openCode = inv.st === 'out' || inv.st === 'copy-failed' ? inv.code : null;
  const live = useRef<string | null>(null);
  live.current = openCode;

  // A reload brings back the invite if it can still be used.
  useEffect(() => {
    let saved: { code: string; topic: string; side: Side; seconds: Seconds; userId: string } | null = null;
    try { saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { /* ignore */ }
    if (!saved || saved.userId !== userId) return;
    supabase.rpc('get_custom_game', { p_invite_code: saved.code }).then(({ data }) => {
      const row = Array.isArray(data) ? data[0] : data;
      if (row?.is_creator) {
        setTopic(saved!.topic); setSide(saved!.side); setSeconds(saved!.seconds);
        setInv({ st: 'out', code: saved!.code });
      } else sessionStorage.removeItem(KEY);
    });
  }, [userId]);

  // Leaving the dashboard (but not reloading it) cancels an invite nobody has used. If someone
  // already joined, the server keeps the debate: cancel only touches waiting invites.
  useEffect(() => () => {
    const code = live.current;
    if (!code) return;
    sessionStorage.removeItem(KEY);
    supabase.rpc('cancel_custom_game', { p_invite_code: code }).then(() => undefined);
  }, []);

  const link = (code: string) => `${window.location.origin}/custom-game/${code}`;

  const create = async () => {
    if (!topic.trim()) { setInv({ st: 'empty' }); propBox.current?.focus(); return; }
    setInv({ st: 'busy' });
    const { data, error } = await supabase.rpc('create_custom_game', { p_topic: topic.trim(), p_side: side, p_time_limit: seconds });
    if (error || !data) {
      const msg = errorMessage(error, '');
      // Suspended, terms not accepted, contact details in the topic…: the server's own words.
      if (accountBlockOf(error) || /contact details|email address|phone number/i.test(msg)) { setInv({ st: 'failed', message: msg }); return; }
      setInv({ st: 'failed', message: /topic|side|time limit/i.test(msg) ? msg : 'The invite wasn’t created. Check your connection and try again.' });
      return;
    }
    sessionStorage.setItem(KEY, JSON.stringify({ code: data, topic: topic.trim(), side, seconds, userId }));
    setInv({ st: 'out', code: data });
  };

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(link(code));
      if (inv.st === 'copy-failed') setInv({ st: 'out', code });
      toast({ title: 'Link copied', description: 'Send it to the person you want to debate.' });
    } catch {
      setInv({ st: 'copy-failed', code });
      requestAnimationFrame(() => { if (codeBox.current) getSelection()?.selectAllChildren(codeBox.current); });
    }
  };

  const cancel = async (code: string) => {
    setInv({ st: 'idle' });
    sessionStorage.removeItem(KEY);
    const { error } = await supabase.rpc('cancel_custom_game', { p_invite_code: code });
    if (error) toast({ title: 'The invite wasn’t cancelled', description: 'Try again in a moment.' });
    else toast({ title: 'Invite cancelled', description: 'The link no longer works.' });
  };

  const locked = inv.st === 'busy' || !!openCode;
  return (
    <div className="private">
      <h2 id="private-title">Private debate</h2>
      <p className="private-sub">Argue with someone you know. Judged, never rated.</p>
      <label className={`field${inv.st === 'empty' ? ' invalid' : ''}`}>
        <span>Proposition</span>
        <textarea ref={propBox} rows={2} maxLength={500} value={topic} readOnly={locked}
          placeholder="Chess is an art, not a sport."
          onChange={(e) => { setTopic(e.target.value); if (inv.st === 'empty') setInv({ st: 'idle' }); }} />
      </label>
      <div className="field">
        <span id="side-label">Your side</span>
        <Segmented<Side> labelledBy="side-label" value={side} onChange={setSide} disabled={locked}
          options={[{ value: 'affirm', label: 'For' }, { value: 'negate', label: 'Against' }, { value: 'any', label: 'Either' }]} />
      </div>
      <div className="field">
        <span id="time-label">Time on each clock</span>
        <Segmented<Seconds> labelledBy="time-label" value={seconds} onChange={setSeconds} disabled={locked}
          options={[{ value: 60, label: '1 min' }, { value: 180, label: '3 min' }, { value: 300, label: '5 min' }]} />
      </div>
      <div className="invite-out" aria-live="polite">
        {openCode ? (
          <>
            <code ref={codeBox}>{window.location.host}/custom-game/{openCode}</code>
            {inv.st === 'copy-failed' && <p className="err" role="alert">Couldn’t copy. Select the link above and copy it yourself.</p>}
            <button className="btn btn-secondary" type="button" onClick={() => copy(openCode)}>Copy link</button>
            <small>{SIDE_TXT[side]}. Waiting for someone to join; the debate opens here when they do. The link works for 24 hours.</small>
            <button className="btn btn-quiet" type="button" onClick={() => cancel(openCode)}>Cancel invite</button>
          </>
        ) : inv.st === 'busy' ? (
          <button className="btn btn-secondary" type="button" aria-busy="true" disabled>
            <TickLoader label="Creating the link" /> Creating the link
          </button>
        ) : (
          <>
            {inv.st === 'empty' && <p className="err" role="alert">Write the proposition you want to debate.</p>}
            {inv.st === 'failed' && <p className="err" role="alert">{inv.message}</p>}
            <button className="btn btn-secondary" type="button" onClick={create}>{inv.st === 'failed' ? 'Try again' : 'Create invite link'}</button>
          </>
        )}
      </div>
    </div>
  );
}
