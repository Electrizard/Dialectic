import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Dialog } from '@/components/ds/Dialog';
import { ReportDialog } from '@/components/ds/ReportDialog';
import { TickLoader } from '@/components/ds/TickLoader';
import { TopBar } from '@/components/ds/TopBar';
import { FIELD, useSingularity, type Horizon } from '@/components/ds/singularity';
import type { useDebateRoom } from '@/hooks/useDebateRoom';
import { readNotes, notesKey } from '@/lib/notes';
import { CRITERIA, SLOW_JUDGING_S, fmtDelta, judgingIdle, resultView, waitingWords, type ResultView } from '@/lib/result';
import { beamDrop, beamSVG } from '@/visual/beam.js';
import { motionAllowed } from '@/visual/motion.js';

type Room = ReturnType<typeof useDebateRoom>;

/* Two looks for the one void: the ring while the judge reads, the fulcrum once the verdict is in.
   Between them it shrinks and rises into place under the beam. */
const RING = { glow: 0.62, halftone: 0.6, dust: 0.75, disperse: -0.26 };
const FULCRUM = { glow: 0.7, halftone: 0.6, dust: 0.6, disperse: 0 };
const GREY = { glow: 0.36, halftone: 0.25, dust: 0.15, disperse: 0.06 };
type Look = typeof RING;

/* The timeline, in seconds: the void settles into the fulcrum, the beam is drawn out of it, then dots
   drop into the pans as it tips. The verdict is read when it rests. */
const T = { move: [0.15, 1.0], draw: [0.85, 1.4], weigh: 1.35, step: 0.22, drop: 0.3 };
const WEIGH_END = T.weigh + (CRITERIA.length - 1) * T.step + T.drop;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const mix = (p: Look, q: Look, t: number): Look =>
  Object.fromEntries(Object.keys(p).map((k) => [k, lerp(p[k as keyof Look], q[k as keyof Look], t)])) as Look;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Result C: Read, Then Weighed. The ring holds while the judge reads (driven only by the debate
 * row: polling and Realtime in useDebateRoom); when the result lands the void becomes the fulcrum
 * of a balance that tips by the judge's margin (older verdicts: by its levels), then the verdict and the rating are read.
 * A click on the balance, Space, Enter or Escape skips the weighing.
 */
export function Result({ room, userId, debateId }: { room: Room; userId: string; debateId: string }) {
  const { debate, outcome, profiles, startingElo, now } = room;
  const judging = outcome!.kind === 'judging';
  const d = debate!;
  const oppId = d.player1_id === userId ? d.player2_id : d.player1_id;
  const names = { me: profiles[userId]?.username ?? 'You', opp: profiles[oppId]?.username ?? 'your opponent' };
  const myElo = profiles[userId]?.elo_rating ?? null;
  const ranked = d.source !== 'custom';
  const view: ResultView | null = judging
    ? null
    : resultView(d, outcome!.kind as ResultView['kind'], userId, names, myElo, startingElo);
  const viewRef = useRef(view);
  viewRef.current = view;

  const ringRef = useRef<HTMLDivElement>(null);
  const fulcrumRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const anim = useRef<{ at: 'ring' | 'fulcrum'; look: Look; move: number }>({ at: 'ring', look: RING, move: 0 });
  const skip = useRef<null | (() => void)>(null);
  const [stage, setStage] = useState<'' | 'resolving' | 'resolving settled'>('');

  const { canvasRef, horizon } = useSingularity(FIELD, () => requestAnimationFrame(() => placeVoid(true)));

  const placeVoid = useCallback((immediate = true) => {
    const h: Horizon | null = horizon.current;
    const ring = ringRef.current, ful = fulcrumRef.current;
    if (!h || !ring || !ful) return;
    const r = ring.getBoundingClientRect(), f = ful.getBoundingClientRect();
    const a = { x: r.left + r.width / 2, y: r.top + r.height / 2, R: (r.width / 2) * 0.94 };
    const b = { x: f.left + f.width / 2, y: f.top + f.height / 2, R: f.width / 2 };
    const { at, look, move } = anim.current;
    const k = at === 'ring' ? 0 : ease(move);
    const s = mix(RING, look, k);
    h.setStyle({ glow: s.glow, halftone: s.halftone, dust: s.dust, spread: Math.min(0.16, 30 / lerp(a.R, b.R, k)) });
    h.set({ x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), radius: lerp(a.R, b.R, k), disperse: s.disperse, dissolve: 0, fade: 1 }, immediate);
  }, [horizon]);

  /* The beam vanishes into the horizon (a hole where the void sits) and is drawn outward from it. */
  const drawBeam = useCallback((a: number, n: number, tilt: number | null = null, reveal = 1) => {
    const svg = svgRef.current, ful = fulcrumRef.current;
    if (!svg || !ful) return;
    const fw = ful.getBoundingClientRect().width, sw = svg.getBoundingClientRect().width || 1;
    const r = ((fw / sw) * 900) / 2 + 1.5;
    const rw = 470 * reveal;
    const v = viewRef.current;
    const label = v ? v.names.map(esc) : ['', ''];
    svg.innerHTML = `<defs><mask id="hole" maskUnits="userSpaceOnUse" x="-200" y="-400" width="1300" height="900">
      <rect x="${(450 - rw).toFixed(1)}" y="-400" width="${(rw * 2).toFixed(1)}" height="900" fill="#fff"/><circle cx="450" cy="70" r="${r.toFixed(1)}" fill="#000"/></mask></defs>
      <g mask="url(#hole)">${beamSVG(a, n, label, tilt)}</g>`;
  }, []);

  useEffect(() => {
    const onMove = () => placeVoid(true);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, { passive: true });
    document.fonts?.ready.then(onMove);
    return () => { window.removeEventListener('resize', onMove); window.removeEventListener('scroll', onMove); };
  }, [placeVoid]);

  // The choreography: the ring while judging; the weighing once the result is in.
  const phase = judging ? 'judging' : outcome!.kind;
  const wasJudging = useRef(false);
  useEffect(() => {
    const a = anim.current;
    if (phase === 'judging') {
      wasJudging.current = true;
      a.at = 'ring'; a.look = RING; a.move = 0;
      setStage('');
      drawBeam(0, 0, 0, 0);
      placeVoid(false);
      return;
    }
    const v = viewRef.current!;
    const fromJudging = wasJudging.current;
    wasJudging.current = false;
    a.look = v.void ? GREY : FULCRUM;
    a.at = 'fulcrum';
    const [A, N] = v.levels ?? [null, null];
    const tips = v.lean !== null && v.lean !== 0;
    const settleAt = A || v.balance ? WEIGH_END - 0.15 : tips ? T.draw[1] + 0.75 : T.draw[1];
    let raf = 0;
    let done = false;
    const settle = () => { if (!done) { done = true; setStage('resolving settled'); } };
    const frame = (t: number) => {
      a.move = fromJudging ? clamp((t - T.move[0]) / (T.move[1] - T.move[0])) : 1;
      placeVoid(true);
      const reveal = ease(clamp((t - T.draw[0]) / (T.draw[1] - T.draw[0])));
      if (A && N) {
        let sa = 0, sn = 0;
        CRITERIA.forEach((_, i) => {
          const w = clamp((t - T.weigh - i * T.step) / T.drop);
          sa += A[i] * w; sn += N[i] * w;
        });
        drawBeam(sa, sn, null, reveal);
      } else if (v.balance) {
        // The dots fall into both pans together; the beam follows them down to the margin.
        const w = clamp((t - T.weigh) / (WEIGH_END - T.weigh));
        drawBeam(v.balance.dots[0] * w, v.balance.dots[1] * w, v.balance.tilt * ease(w), reveal);
      } else if (tips) {
        const k = clamp((t - T.draw[1] + 0.1) / 0.9);
        const e = k === 0 ? 0 : 1 - Math.pow(1 - k, 3) * Math.cos(k * 6);
        drawBeam(0, 0, (v.lean! > 0 ? -12 : 12) * Math.min(1.08, e), reveal);
      } else {
        drawBeam(0, 0, 0, reveal);
      }
      if (t >= settleAt) settle();
    };
    setStage('resolving');
    const start = fromJudging ? 0 : T.draw[0]; // opened directly: the void is already in place
    const end = Math.max(settleAt, A || v.balance ? WEIGH_END : T.draw[1] + 1) + 0.05;
    if (!motionAllowed()) { frame(99); settle(); return; }
    const t0 = performance.now();
    const step = (ts: number) => {
      const t = start + (ts - t0) / 1000;
      frame(t);
      if (t < end) raf = requestAnimationFrame(step);
      else skip.current = null;
    };
    skip.current = () => { cancelAnimationFrame(raf); frame(99); skip.current = null; };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); skip.current = null; };
  }, [phase, placeVoid, drawBeam]);

  // Regulars can skip the weighing with a key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!skip.current || (e.target as Element)?.closest?.('a, button, input, textarea, dialog')) return;
      if ([' ', 'Enter', 'Escape'].includes(e.key)) { e.preventDefault(); skip.current(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // The rating ticks over once the beam rests.
  const settled = stage === 'resolving settled';
  const rating = view?.rating;
  const change = rating && 'delta' in rating ? (rating as { from: number; to: number; delta: number }) : null;
  const fixed = rating && !('delta' in rating) ? (rating as { elo: number | null; note: string; now?: true }) : null;
  const from = change ? change.from : null;
  const to = change ? change.to : null;
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (from === null || to === null) return;
    if (!settled || from === to || !motionAllowed()) { setShown(settled ? to : from); return; }
    let raf = 0, t0 = 0;
    setShown(from);
    const timer = setTimeout(() => {
      const step = (ts: number) => {
        t0 ||= ts;
        const k = Math.min(1, (ts - t0) / 1300);
        setShown(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, 350);
    return () => { clearTimeout(timer); cancelAnimationFrame(raf); };
  }, [settled, from, to]);

  // The player's own notes for this debate, read back from this device only.
  const notes = useMemo(() => readNotes(window.localStorage, notesKey(userId, debateId)), [userId, debateId]);
  const hasNotes = notes.pins.length > 0 || notes.scratch.trim() !== '';
  const [notesOpen, setNotesOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  // What the wait says, from the row alone.
  const since = d.ended_at ?? d.judging_started_at;
  const slow = judging && !!since && now - Date.parse(since) > SLOW_JUDGING_S * 1000;
  const again = judging && d.judging_attempts > 1;
  const wait = waitingWords(d.judging_stage, judgingIdle(d, now));
  const waitNote = room.judgeFailed
    ? 'The judge couldn’t be reached. It is asked again automatically; you can also ask now.'
    : slow
      ? 'This is taking longer than usual. The judge tries again on its own, and the result will also be in your history if you leave.'
      : again && d.judging_stage ? 'The judge is reading it again.' : null;

  const total = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
  const beamLabel = !view ? '' : view.balance
    ? !view.lean ? 'The balance is level' : `The balance tips toward ${view.lean > 0 ? view.names[0] : view.names[1]}: ${view.margin?.toLowerCase()}`
    : view.levels
    ? `The balance: ${total(view.levels[0])} levels for ${view.names[0]}, ${total(view.levels[1])} for ${view.names[1]}`
    : view.lean ? `The balance tips toward ${view.lean > 0 ? view.names[0] : view.names[1]}` : 'The balance, empty';

  return (
    <>
      <canvas className="backdrop" aria-hidden="true" ref={canvasRef} />
      <TopBar active={null} />
      <main className={`res${judging ? ' judging' : ''}${stage ? ` ${stage}` : ''}`}>
        <div className="res-head">
          <p className="mode">{view?.mode ?? `${ranked ? 'Ranked debate' : 'Private debate'} with ${names.opp}`}</p>
          <p className="r-prop">{d.topic}</p>
        </div>
        <div className="stage" onClick={() => skip.current?.()}>
          <div className="ring" ref={ringRef}><p className="ring-sub" aria-live="polite">{wait.title}</p></div>
          <div className={`scale${view?.void ? ' void' : ''}`} onTransitionEnd={() => placeVoid(true)}
            style={{ marginBottom: `${(beamDrop(view?.balance?.tilt ?? 0) / 9).toFixed(2)}%` }}>
            <svg viewBox="0 0 900 230" ref={svgRef} role="img" aria-label={beamLabel} />
            <div className="fulcrum" ref={fulcrumRef} aria-hidden="true" />
          </div>
        </div>
        <div className="after">
          {judging && <p className="wait"><TickLoader label="Judging" /> {wait.note}</p>}
          {judging && waitNote && <p className="wait-note" role="status">{waitNote}</p>}
          {judging && (slow || room.judgeFailed) && (
            <div className="wait-acts">
              <button className="btn btn-secondary" type="button" disabled={room.asking} onClick={room.askJudge}>
                {room.asking ? 'Asking the judge' : 'Ask the judge again'}
              </button>
            </div>
          )}
          <h1 className="verdict" aria-live="polite">{view?.sentence ?? ''}</h1>
          {view?.margin && view.lean !== 0 && <p className="margin">{view.margin}</p>}
          {view && (
            <p className="rating">
              {change ? (
                <>
                  <span className="label">Rating</span> <span className="elo">{shown ?? change.from}</span>{' '}
                  <span className={`delta${change.delta > 0 ? ' up' : ''}`}>{fmtDelta(change.delta)}</span>
                </>
              ) : fixed && (fixed.elo !== null || fixed.note) ? (
                <>
                  {fixed.elo !== null && <><span className="label">{fixed.now ? 'Rating now' : 'Rating'}</span> <span className="elo">{fixed.elo}</span>{' '}</>}
                  {fixed.note && <span className="delta unrated">{fixed.note}</span>}
                </>
              ) : null}
            </p>
          )}
          <blockquote className="judge-line">{view?.line ?? ''}</blockquote>
          <div className="acts">
            {view?.judged && <Link className="btn btn-primary" to={`/judgment/${d.id}`}>Read the judgment</Link>}
            <Link className={`btn ${!view ? 'btn-quiet' : view.judged ? 'btn-secondary' : 'btn-primary'}`} to="/dashboard">Back to the arena</Link>
            {view && hasNotes && <button className="btn btn-quiet" type="button" onClick={() => setNotesOpen(true)}>Your notes</button>}
            {view && <button className="btn btn-quiet" type="button" onClick={() => setReportOpen(true)}>Report or block</button>}
          </div>
        </div>
      </main>

      <ReportDialog open={reportOpen} onClose={() => setReportOpen(false)} debateId={d.id} opponentId={oppId} opponentName={names.opp} />
      <Dialog open={notesOpen} onClose={() => setNotesOpen(false)} labelledBy="notes-title" className="notes-dlg">
        <h2 id="notes-title">Your notes</h2>
        <p className="n-lead">Only on this device. Never sent to {names.opp} or the judge, and cleared a week after the debate.</p>
        {notes.pins.length > 0 && (
          <>
            <h3>To answer</h3>
            <ul>
              {notes.pins.map((p) => (
                <li key={p.id} className={p.done ? 'done' : ''}><span className="q">“{p.text}”</span><span className="t">Turn {p.turn}{p.done ? ', answered' : ''}</span></li>
              ))}
            </ul>
          </>
        )}
        {notes.scratch.trim() && (<><h3>Scratch</h3><p className="scratch">{notes.scratch}</p></>)}
        <div className="acts">
          <button className="btn btn-primary" type="button" onClick={() => setNotesOpen(false)}>Close</button>
        </div>
      </Dialog>
    </>
  );
}
