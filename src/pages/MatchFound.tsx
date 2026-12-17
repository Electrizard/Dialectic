import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { TopBar } from '@/components/ds/TopBar';
import { usePageClass } from '@/components/ds/page';
import { FIELD, useSingularity } from '@/components/ds/singularity';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { BASE, matchTimeline, msUntilStart, type Timeline } from '@/lib/match';
import { measureServerOffset, serverNow } from '@/lib/serverClock';
import { clamp, lerp, seg } from '@/visual/scroll.js';
import { setTicks } from '@/visual/util.js';
import { motionAllowed } from '@/visual/motion.js';
import '@/styles/pages/match.css';

interface Player { name: string; elo: number; side: 'affirm' | 'negate' }
interface Meeting { topic: string; ranked: boolean; seconds: number; me: Player; opp: Player; iOpen: boolean; timeline: Timeline }

const MINUTES: Record<number, string> = { 60: 'One minute', 180: 'Three minutes', 300: 'Five minutes' };
const SIDE_WORD = { affirm: 'For', negate: 'Against' } as const;

/**
 * Match found C, between matchmaking (or an invite being joined) and the debate room. Plays the
 * meeting and the fall into the room against the server's start time (turn_started_at, which is
 * a grace period after the match), so it never costs anyone clock time: with less time it is
 * compressed, and a player who arrives after the start goes straight to the room.
 */
export default function MatchFound() {
  usePageClass('match');
  const { debateId } = useParams<{ debateId: string }>();
  const { user } = useAuth();
  const userId = user!.id;
  const navigate = useNavigate();
  const [meeting, setMeeting] = useState<Meeting | null>(null);

  const toRoom = (enter: boolean) => navigate(`/debate/${debateId}${enter ? '?enter' : ''}`, { replace: true });
  const go = useRef(toRoom);
  go.current = toRoom;

  // Load the debate and both players, and line up with the server's clock.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ data: d, error }] = await Promise.all([
        supabase.from('debates').select('*').eq('id', debateId ?? '').maybeSingle(),
        measureServerOffset(),
      ]);
      if (cancelled) return;
      if (error || !d || d.status !== 'active') { go.current(false); return; }
      const { data: people } = await supabase.from('profiles').select('user_id, username, elo_rating').in('user_id', [d.player1_id, d.player2_id].filter((x): x is string => !!x));
      if (cancelled) return;
      const timeline = matchTimeline(msUntilStart(d.turn_started_at, serverNow()) ?? NaN);
      if (!timeline || !people) { go.current(false); return; }
      const iAmP1 = d.player1_id === userId;
      const who = (id: string | null, side: string | null): Player => {
        const p = people.find((x) => x.user_id === id);
        return { name: p?.username ?? 'Your opponent', elo: p?.elo_rating ?? 0, side: side === 'negate' ? 'negate' : 'affirm' };
      };
      setMeeting({
        topic: d.topic,
        ranked: d.source === 'ranked',
        seconds: iAmP1 ? d.player1_time_remaining : d.player2_time_remaining,
        me: iAmP1 ? who(d.player1_id, d.player1_side) : who(d.player2_id, d.player2_side),
        opp: iAmP1 ? who(d.player2_id, d.player2_side) : who(d.player1_id, d.player1_side),
        iOpen: d.current_turn === userId,
        timeline,
      });
    })();
    return () => { cancelled = true; };
  }, [debateId, userId]);

  // ---------- The choreography (design-lab/match-c/main.js) ----------
  const mainRef = useRef<HTMLElement>(null);
  const voidRef = useRef<HTMLDivElement>(null);
  const propRef = useRef<HTMLParagraphElement>(null);
  const ticksRef = useRef<HTMLDivElement>(null);
  const rimMe = useRef<HTMLDivElement>(null);
  const rimOpp = useRef<HTMLDivElement>(null);
  const blackRef = useRef<HTMLDivElement>(null);
  const { canvasRef, horizon } = useSingularity(FIELD);

  useEffect(() => {
    const main = mainRef.current, voidEl = voidRef.current, prop = propRef.current, ticks = ticksRef.current;
    const h = horizon.current;
    if (!meeting || !main || !voidEl || !prop || !ticks || !h) return;
    const T = meeting.timeline;
    const rims = [rimMe.current!, rimOpp.current!];
    const geo = () => {
      const r = voidEl.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, R: r.width / 2 };
    };
    let raf = 0, timer = 0, falling = false;
    const settle = () => {
      if (falling) return;
      const g = geo();
      h.setStyle({ spread: Math.min(0.2, 30 / g.R) });
      h.set({ x: g.x, y: g.y, radius: g.R * 1.04, disperse: 0, dissolve: 0, fade: 1 }, true);
      main.style.setProperty('--off', `${g.R * 1.42 + 24}px`);
      main.style.setProperty('--cy', `${g.y - main.getBoundingClientRect().top}px`);
    };
    settle();
    window.addEventListener('resize', settle);
    const met = requestAnimationFrame(() => main.classList.add('met'));
    setTicks(ticks, 0);
    const enter = () => { timer = window.setTimeout(() => go.current(true), 60); };

    // Without motion: no fall. The meeting holds with the ticks full until the room must open.
    if (!motionAllowed()) {
      setTicks(ticks, 1);
      timer = window.setTimeout(() => go.current(true), T.end * 1000);
      return () => { cancelAnimationFrame(met); clearTimeout(timer); window.removeEventListener('resize', settle); };
    }

    // The fall's own time scale: 1 normally, less when the whole sequence is compressed.
    const fk = (T.end - T.push) / (BASE.end - BASE.push);
    const t0 = performance.now();
    const step = (now: number) => {
      const t = (now - t0) / 1000;
      setTicks(ticks, clamp((t - T.ticksAt) / T.ticks));
      if (t >= T.pull) {
        falling = true;
        const g = geo();
        const cover = Math.hypot(window.innerWidth, window.innerHeight) / g.R * 0.62;
        const wide = window.matchMedia('(min-width: 761px)').matches;
        main.classList.add('pulling');
        // The proposition is drawn into the void.
        const pk = seg(t, T.pull, T.pull + 0.62 * fk), pull = pk * pk;
        prop.style.transform = `scale(${lerp(1, 0.05, pull).toFixed(3)})`;
        prop.style.filter = `blur(${(pull * 5).toFixed(2)}px)`;
        prop.style.opacity = (1 - pull).toFixed(3);
        // The ring inhales, then opens past the edges of the screen.
        const push = seg(t, T.push, T.end - 0.05 * fk), k = push * push * push;
        const inhale = Math.sin(Math.PI * seg(t, T.pull, T.push + 0.15 * fk)) * 0.05;
        const scale = lerp(1.04 - inhale, cover, k);
        h.set({ x: g.x, y: g.y, radius: g.R * scale, disperse: lerp(-0.3 * clamp(pk * 1.4), 0, push) }, true);
        // The names ride the rim outward and are lost past the edges.
        rims.forEach((r) => {
          r.classList.add('riding');
          if (wide) r.style.setProperty('--off', `${g.R * scale * 1.42 + 24}px`);
          r.style.opacity = clamp(1 - push * 1.5).toFixed(3);
        });
      }
      if (t < T.end) { raf = requestAnimationFrame(step); return; }
      blackRef.current?.classList.add('on');
      enter();
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf); cancelAnimationFrame(met); clearTimeout(timer);
      window.removeEventListener('resize', settle);
    };
  }, [meeting, horizon]);

  const m = meeting;
  return (
    <>
      <canvas className="backdrop" aria-hidden="true" ref={canvasRef} />
      <TopBar active="arena" />
      <main className="stage" ref={mainRef}>
        <h1 className="visually-hidden">Opponent found</h1>
        <div className="void found" ref={voidRef} aria-live="polite">
          <p className="v-mode">{m ? 'Opponent found' : ''}</p>
          <p className="v-prop" ref={propRef}>{m?.topic ?? ''}</p>
          <p className="v-sub">{m ? `${m.ranked ? 'Ranked' : 'Private debate'}. ${MINUTES[m.seconds] ?? `${Math.round(m.seconds / 60)} minutes`} each.` : ''}</p>
          <div className="v-count" hidden={!m}>
            <div className="ticks" ref={ticksRef}>{Array.from({ length: 30 }, (_, i) => <span key={i} />)}</div>
            <p>{m ? (m.iOpen ? 'You open the debate' : `${m.opp.name} opens the debate`) : ''}</p>
          </div>
        </div>
        {m && (
          <>
            <div className={`rim me ${m.me.side === 'negate' ? 'against' : 'for'}`} ref={rimMe} aria-hidden="true">
              <span className="rim-side">{SIDE_WORD[m.me.side]}</span><span className="rim-name">{m.me.name}</span><span className="rim-elo">{m.me.elo}</span>
            </div>
            <div className={`rim opp ${m.opp.side === 'negate' ? 'against' : 'for'}`} ref={rimOpp} aria-hidden="true">
              <span className="rim-side">{SIDE_WORD[m.opp.side]}</span><span className="rim-name">{m.opp.name}</span><span className="rim-elo">{m.opp.elo}</span>
            </div>
            <p className="visually-hidden">{`${m.me.name} (${SIDE_WORD[m.me.side]}) against ${m.opp.name} (${SIDE_WORD[m.opp.side]}).`}</p>
          </>
        )}
      </main>
      <div className="blackout" ref={blackRef} aria-hidden="true" />
    </>
  );
}
