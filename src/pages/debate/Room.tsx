import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Brand } from '@/components/ds/TopBar';
import { Clock } from '@/components/ds/Clock';
import { Dialog } from '@/components/ds/Dialog';
import { Menu, type MenuItem } from '@/components/ds/Menu';
import { ReportDialog } from '@/components/ds/ReportDialog';
import { TickLoader } from '@/components/ds/TickLoader';
import { FIELD, useSingularity } from '@/components/ds/singularity';
import { useDebateNotes } from '@/hooks/useDebateNotes';
import { useDraft } from '@/hooks/useDraft';
import type { useDebateRoom } from '@/hooks/useDebateRoom';
import { toast } from '@/hooks/use-toast';
import {
  answerLine, clockTotal, firstSentence, MAX_ARGUMENT, paceLine, statusLine, turnDurations,
} from '@/lib/room';
import { motionAllowed } from '@/visual/motion.js';
import { NotesPanel } from './NotesPanel';
import { Outline, type Turn } from './Outline';

type RoomData = ReturnType<typeof useDebateRoom>;
const MINUTES: Record<number, string> = { 60: 'One minute', 180: 'Three minutes', 300: 'Five minutes' };

/**
 * Debate room F, The Working Table (design-lab/room-f), on the real debate: the head with the
 * proposition, both clocks and the small singularity; the outline on the left; the record in the
 * column; private notes on the right; the composer docked below. You can draft during the
 * opponent's turn (kept for this tab); Send waits for your turn and for the clocks to start.
 */
export function Room({ room, userId, debateId }: { room: RoomData; userId: string; debateId: string }) {
  const { debate, profiles, messages, clocks, startsIn, connection, busy } = room;
  const d = debate!;
  const amP1 = d.player1_id === userId;
  const oppId = amP1 ? d.player2_id : d.player1_id;
  const me = profiles[userId];
  const opp = profiles[oppId];
  const oppName = opp?.username ?? 'Your opponent';
  const mySide = ((amP1 ? d.player1_side : d.player2_side) === 'negate' ? 'negate' : 'affirm') as 'affirm' | 'negate';
  const oppSide = mySide === 'affirm' ? 'negate' : 'affirm';
  const myClock = clocks ? (amP1 ? clocks.player1 : clocks.player2) : 0;
  const oppClock = clocks ? (amP1 ? clocks.player2 : clocks.player1) : 0;
  const myTurn = d.current_turn === userId;
  const started = startsIn === 0;
  const sending = busy === 'send';

  // ---------- The record ----------
  const durations = useMemo(() => turnDurations(d.started_at, messages.map((m) => m.created_at)), [d.started_at, messages]);
  const turns: Turn[] = useMemo(() => messages.map((m, i) => {
    const mine = m.user_id === userId;
    return { id: m.id, n: m.turn_number, mine, against: (mine ? mySide : oppSide) === 'negate', text: m.message, seconds: durations[i] ?? 0 };
  }), [messages, userId, mySide, oppSide, durations]);
  const used = useMemo(() => {
    const u: [number, number] = [0, 0];
    turns.forEach((t) => { u[(t.mine ? amP1 : !amP1) ? 0 : 1] += t.seconds; });
    return u;
  }, [turns, amP1]);
  const total = clockTotal([d.player1_time_remaining, d.player2_time_remaining], used);
  const canAbort = !messages.some((m) => m.user_id === userId);
  const iRequestedEnd = d.end_requested_by === userId;
  const oppRequestedEnd = !!d.end_requested_by && !iRequestedEnd;
  const pace = paceLine(turns.filter((t) => t.mine).map((t) => t.seconds), myClock);

  // ---------- Draft and notes: local only ----------
  const { draft, setDraft, clear } = useDraft(debateId);
  const notesApi = useDebateNotes(debateId, userId);
  const { notes } = notesApi;
  const text = useRef<HTMLTextAreaElement>(null);
  const openPins = notes.pins.filter((p) => !p.done);
  const pinnedTurns = useMemo(() => new Set(openPins.map((p) => p.turn)), [openPins]);

  const wideQuery = '(min-width: 1180px)';
  const [notesOpen, setNotesOpen] = useState(() => window.matchMedia(wideQuery).matches);
  const notesRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const openNotes = useCallback((open: boolean, focus = false) => {
    setNotesOpen(open);
    if (open && focus) requestAnimationFrame(() => {
      const el = notesRef.current?.querySelector<HTMLElement>('.pin input:not(:checked)') ?? notesRef.current?.querySelector<HTMLElement>('#scratch');
      el?.focus({ preventScroll: true });
    });
  }, []);
  useEffect(() => {
    const mq = window.matchMedia(wideQuery);
    const on = (e: MediaQueryListEvent) => setNotesOpen(e.matches);
    mq.addEventListener('change', on);
    const key = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); openNotes(true, true); }
      if (e.key === 'Escape' && !mq.matches) { setNotesOpen((o) => { if (o) toggleRef.current?.focus(); return false; }); }
    };
    window.addEventListener('keydown', key);
    return () => { mq.removeEventListener('change', on); window.removeEventListener('keydown', key); };
  }, [openNotes]);

  const pinned = (added: boolean) => {
    if (added && !notesOpen) toast({ title: 'Pinned to your notes', description: 'Only you can see it.' });
  };

  // Select a phrase in the opponent's argument to pin it.
  const [pop, setPop] = useState<null | { turn: number; phrase: string; left: number; top: number }>(null);
  const popRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let raf = 0;
    const check = () => {
      const sel = getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) { setPop(null); return; }
      const range = sel.getRangeAt(0);
      const node = range.commonAncestorContainer;
      const host = node.nodeType === 1 ? (node as Element) : node.parentElement;
      const body = host?.closest('.arg.theirs .body');
      const phrase = sel.toString().trim();
      if (!body || phrase.length < 3) { setPop(null); return; }
      const r = range.getBoundingClientRect();
      const w = popRef.current?.offsetWidth ?? 110, h = popRef.current?.offsetHeight ?? 30;
      setPop({
        turn: Number((body.closest('.arg') as HTMLElement).dataset.n),
        phrase,
        left: Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2)),
        top: Math.max(8, r.top - h - 8),
      });
    };
    const onSel = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(check); };
    const onScroll = () => setPop(null);
    document.addEventListener('selectionchange', onSel);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { cancelAnimationFrame(raf); document.removeEventListener('selectionchange', onSel); window.removeEventListener('scroll', onScroll); };
  }, []);

  const answerInReply = (id: number) => {
    const p = notes.pins.find((x) => x.id === id);
    const el = text.current;
    if (!p || !el) return;
    const next = answerLine(draft, el.selectionStart ?? draft.length, p.text);
    setDraft(next.draft);
    notesApi.markUsed(id);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(next.caret, next.caret); });
    if (!window.matchMedia(wideQuery).matches) setNotesOpen(false);
  };

  // ---------- Sending ----------
  const canSend = myTurn && started && !!draft.trim() && !sending && connection !== 'offline';
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    // Only the draft goes to the server: never the notes.
    if (await room.send(draft)) { clear(); notesApi.sent(); }
  };

  // ---------- Layout: the head and dock heights, scrolling, the small void, time low ----------
  const headRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = document.documentElement;
    const ro = new ResizeObserver(() => {
      if (headRef.current) root.style.setProperty('--head-h', `${headRef.current.offsetHeight}px`);
      if (dockRef.current) root.style.setProperty('--dock-h', `${dockRef.current.offsetHeight}px`);
    });
    if (headRef.current) ro.observe(headRef.current);
    if (dockRef.current) ro.observe(dockRef.current);
    return () => { ro.disconnect(); root.style.removeProperty('--head-h'); root.style.removeProperty('--dock-h'); };
  }, []);

  const shown = useRef(-1);
  useEffect(() => {
    if (shown.current === turns.length) return;
    const first = shown.current === -1;
    shown.current = turns.length;
    requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight, behavior: motionAllowed() && !first ? 'smooth' : 'auto' }));
  }, [turns.length]);

  const miniRef = useRef<HTMLCanvasElement | null>(null);
  const { canvasRef, horizon } = useSingularity({ ...FIELD, base: '#01020A', glow: 0.66, dust: 0.5, spread: 0.2, maxDpr: 2 },
    (h) => h.set({ x: 64, y: 64, radius: 25, disperse: 0, fade: 1 }, true));
  const miniCanvas = useCallback((el: HTMLCanvasElement | null) => { miniRef.current = el; canvasRef(el); }, [canvasRef]);
  const running = myTurn ? myClock : oppClock;
  useEffect(() => {
    horizon.current?.set({ disperse: -0.3 * (started ? Math.max(0, 1 - running / 30) : 0) });
  }, [running, started, horizon]);
  const low = myTurn && started && myClock <= 20;

  // The room's entry: the black from Match found opens from the small void (journey.js playEntry).
  const veil = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const v = veil.current;
    if (!root.classList.contains('entering') || !v) return;
    let raf = 0, t1 = 0;
    const finish = () => {
      v.classList.add('gone');
      t1 = window.setTimeout(() => { root.classList.remove('entering'); text.current?.focus({ preventScroll: true }); }, 380);
    };
    if (!motionAllowed()) { finish(); return () => clearTimeout(t1); }
    const target = () => {
      const r = miniRef.current?.getBoundingClientRect();
      if (!r || !r.width) return { x: window.innerWidth / 2, y: 90, r: 0 };
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: 25 * (r.width / 128) };
    };
    const a = target();
    const R0 = Math.max(...[[0, 0], [window.innerWidth, 0], [0, window.innerHeight], [window.innerWidth, window.innerHeight]].map(([x, y]) => Math.hypot(x - a.x, y - a.y))) + 8;
    const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
    let t0 = 0;
    const step = (now: number) => {
      t0 ||= now;
      const k = Math.min(1, (now - t0) / 1050);
      const t = target();
      const r = t.r + (R0 - t.r) * (1 - ease(k));
      v.style.background = `radial-gradient(circle at ${t.x}px ${t.y}px, #000 ${r - 1}px, rgba(236,230,216,${0.5 * ease(k)}) ${r}px, rgba(236,230,216,0) ${r + 7}px)`;
      if (k < 1) raf = requestAnimationFrame(step); else finish();
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); clearTimeout(t1); root.classList.remove('entering'); };
  }, []);

  // ---------- Menu and dialogs ----------
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const menu: MenuItem[] = [
    ...(!d.end_requested_by ? [{ label: 'Request end', note: `Ends the debate if ${oppName} agrees`, action: () => { room.requestEnd(); } }] : []),
    ...(canAbort ? [{ label: 'Abort', note: 'Only before your first argument. No result is recorded.', action: () => { room.abort(); } }] : []),
    'sep',
    { label: 'Forfeit…', note: 'Counts as a loss', action: () => setConfirmForfeit(true) },
    'sep',
    { label: `Report or block ${oppName}…`, note: 'They aren’t told', action: () => setReportOpen(true) },
  ];
  if (menu[0] === 'sep') menu.shift();

  const status = statusLine({
    myTurn, turns: turns.length, opponent: oppName, sending, endRequestedByMe: iRequestedEnd, startsIn, connection,
  });
  const n = draft.length;
  const placeholder = myTurn
    ? (turns.length ? `Answer ${oppName}` : started ? 'Make your opening argument' : 'Make your opening argument. You can start writing now.')
    : `You can draft while ${oppName} writes`;
  const ranked = d.source === 'ranked';

  return (
    <div className={`room${notesOpen ? ' notes-open' : ''}${low ? ' low' : ''}`}>
      <div className="veil" ref={veil} />
      <a className="visually-hidden" href="#composer-text">Skip to your argument</a>

      <div className="head" ref={headRef}>
        <header className="rtop">
          <Brand to="/dashboard" />
          <p className="r-prop">{d.topic}</p>
          <div className="r-acts">
            <button ref={toggleRef} className="btn btn-quiet notes-toggle" type="button" aria-controls="notes" aria-expanded={notesOpen}
              onClick={() => openNotes(!notesOpen, true)}>
              Notes <span className="num">{openPins.length || ''}</span>
            </button>
            <Menu items={menu} buttonClass="btn btn-secondary" buttonLabel="More actions">More</Menu>
          </div>
        </header>
        <section className="clocks" aria-label="Clocks">
          <Clock side={mySide} name={me?.username ?? 'You'} elo={me?.elo_rating} you seconds={myClock} total={total} running={started && !sending && myTurn} />
          <canvas className="mini-void" aria-hidden="true" ref={miniCanvas} />
          <Clock side={oppSide} name={oppName} elo={opp?.elo_rating} seconds={oppClock} total={total} running={started && !myTurn} />
        </section>
      </div>

      <Outline turns={turns} next={myTurn ? 'mine' : 'theirs'} nextAgainst={(myTurn ? mySide : oppSide) === 'negate'}
        opponent={oppName} pinnedTurns={pinnedTurns} pace={pace} />

      <main className="page" id="main">
        <h1 className="visually-hidden">Debate room</h1>
        {turns.length === 0 && (
          <div className="opening">
            <p className="o-lead">You argue {mySide === 'affirm' ? 'for' : 'against'}. {oppName} argues {oppSide === 'affirm' ? 'for' : 'against'}.</p>
            <p className="o-note">
              {MINUTES[total] ?? `${Math.round(total / 60)} minutes`} each, and your clock runs only on your turn. Until your first argument you can abort, and no result is recorded.{' '}
              {ranked ? '' : 'Private debates are judged but never rated. '}
              Notes are yours alone: plan your case there before you start.
            </p>
          </div>
        )}
        <ol className="args">
          {turns.map((t) => (
            <li key={t.id} className={`arg ${t.against ? 'against' : 'for'}${t.mine ? '' : ' theirs'}`} id={`turn-${t.n}`} data-n={t.n}>
              <p className="by">
                <b>{t.mine ? (me?.username ?? 'You') : oppName}</b><span>Turn {t.n}</span>
                {!t.mine && <button type="button" className="pin-btn" onClick={() => pinned(notesApi.pin(t.n, firstSentence(t.text)))}>Pin to notes</button>}
              </p>
              <p className="body">{t.text}</p>
            </li>
          ))}
          {!myTurn && started && (
            <li className={`arg ${oppSide === 'negate' ? 'against' : 'for'} writing`}>
              <p className="by"><b>{oppName}</b><span>Turn {turns.length + 1}</span></p>
              <p className="body"><TickLoader label={`${oppName} is writing`} /> Writing</p>
            </li>
          )}
        </ol>
      </main>

      <NotesPanel ref={notesRef} notes={notes} opponent={oppName}
        onToggle={notesApi.toggle} onDrop={notesApi.drop} onUse={answerInReply} onScratch={notesApi.setScratch}
        onHide={() => { setNotesOpen(false); toggleRef.current?.focus(); }} />
      <div className="n-scrim" onClick={() => setNotesOpen(false)} />

      {pop && (
        <button ref={popRef} className="pin-pop" type="button" style={{ left: pop.left, top: pop.top }}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => { pinned(notesApi.pin(pop.turn, pop.phrase)); getSelection()?.removeAllRanges(); setPop(null); }}>
          Pin to notes
        </button>
      )}

      <div className="dock" ref={dockRef}>
        <div className="dock-in">
          {oppRequestedEnd && (
            <div className="end-ask">
              <p><b>{oppName} asked to end the debate here.</b> If you agree, the judge reads it as it stands.</p>
              <div className="end-acts">
                <button className="btn btn-primary" type="button" disabled={!!busy} onClick={() => room.respondEnd(true)}>End the debate</button>
                <button className="btn btn-secondary" type="button" disabled={!!busy} onClick={() => room.respondEnd(false)}>Keep debating</button>
              </div>
            </div>
          )}
          <p className={`status${status.tone ? ` ${status.tone}` : ''}`} aria-live="polite">{status.text}</p>
          <form className="composer" onSubmit={submit}>
            <label className="visually-hidden" htmlFor="composer-text">Your argument</label>
            <textarea ref={text} id="composer-text" rows={3} maxLength={MAX_ARGUMENT} value={draft} readOnly={sending}
              placeholder={placeholder}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={() => horizon.current?.setStyle({ speed: 0 })}
              onBlur={() => horizon.current?.setStyle({ speed: 1 })}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }} />
            <div className="c-foot">
              <span className="hint">Ctrl + Enter sends</span>
              <span className={`count${n >= MAX_ARGUMENT * 0.9 ? ' near' : ''}${n >= MAX_ARGUMENT ? ' full' : ''}`}>
                {n >= MAX_ARGUMENT ? `${MAX_ARGUMENT} / ${MAX_ARGUMENT}, the limit` : `${n} / ${MAX_ARGUMENT}`}
              </span>
              <button className="btn btn-primary" type="submit" disabled={!canSend} aria-busy={sending}>{sending ? 'Sending' : 'Send'}</button>
            </div>
          </form>
        </div>
      </div>

      <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} debateId={d.id} opponentId={oppId} opponentName={oppName} />
      <Dialog open={confirmForfeit} onClose={() => setConfirmForfeit(false)} labelledBy="ff-title">
        <h2 id="ff-title">Forfeit this debate?</h2>
        <p>{ranked ? `${oppName} wins, and your rating changes as it would for a loss.` : `${oppName} wins. Private debates aren’t rated, so your rating doesn’t change.`}</p>
        <div className="acts">
          <button className="btn btn-secondary" type="button" onClick={() => setConfirmForfeit(false)}>Keep debating</button>
          <button className="btn btn-primary" type="button" disabled={!!busy} onClick={async () => { await room.forfeit(); setConfirmForfeit(false); }}>Forfeit</button>
        </div>
      </Dialog>
    </div>
  );
}
