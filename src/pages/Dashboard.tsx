import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Cover, ReloadButton } from '@/components/ds/Cover';
import { Dialog } from '@/components/ds/Dialog';
import { TopBar } from '@/components/ds/TopBar';
import { DAILY_LIMIT, useAccount } from '@/components/ds/account';
import { usePageClass } from '@/components/ds/page';
import { FIELD, useSingularity } from '@/components/ds/singularity';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useDebateStatus } from '@/hooks/useDebateStatus';
import { useMatchmaking } from '@/hooks/useMatchmaking';
import { toast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/debate';
import {
  categoriesOf, featuredTopics, lastTen, ordinal, RANKED_SECONDS, recentResult, weekDelta, type Topic,
} from '@/lib/dashboard';
import type { HistoryEntry, LeaderboardRow } from '@/lib/history';
import { fmtClock, fmtDelta } from '@/visual/util.js';
import { motionAllowed } from '@/visual/motion.js';
import { PrivateDebate } from './dashboard/PrivateDebate';
import { TopicDrawer } from './dashboard/TopicDrawer';
import '@/styles/pages/dash.css';

type PopSide = 'for' | 'against' | 'either';
const SIDE: Record<PopSide, string> = { for: 'You argue for', against: 'You argue against', either: 'Either side' };
const TO_SERVER: Record<PopSide, 'affirm' | 'negate' | 'any'> = { for: 'affirm', against: 'negate', either: 'any' };
const FROM_PARAM: Record<string, PopSide> = { affirm: 'for', negate: 'against', any: 'either' };

const GLOW = 0.72;
const PERIOD = 240;   // seconds per revolution of the orbit
const mobile = () => window.innerWidth <= 760;

/**
 * Dashboard H, the arena. Left: who you are (rating, week, rank, last ten, today's allowance).
 * Centre: the void, a button for ranked matchmaking, with six propositions orbiting it and the
 * drawer of all of them. Right: the private debate and recent results.
 */
export default function Dashboard() {
  usePageClass('dash');
  const { user } = useAuth();
  const userId = user!.id; // RequireAuth guarantees a user.
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { profile, profileLoading, profileFailed, limited, refreshProfile, startCheckout, confirmCheckout } = useAccount();

  useDebateStatus();

  // Back from Stripe Checkout: confirm the payment with its session id.
  const sessionId = params.get('session_id');
  useEffect(() => {
    if (!sessionId) return;
    setParams((p) => { p.delete('session_id'); return p; }, { replace: true });
    confirmCheckout(sessionId);
  }, [sessionId, setParams, confirmCheckout]);

  const topicsQ = useQuery({
    queryKey: ['debate-topics'],
    queryFn: async () => {
      const { data, error } = await supabase.from('debate_topics').select('id, category, proposition').order('sort_order');
      if (error) throw error;
      return data as Topic[];
    },
    staleTime: 10 * 60_000,
  });
  const historyQ = useQuery({
    queryKey: ['my-history-recent', userId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_debate_history', { p_limit: 40, p_offset: 0 });
      if (error) throw error;
      return (data ?? []) as HistoryEntry[];
    },
  });
  const boardQ = useQuery({
    queryKey: ['leaderboard'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_leaderboard');
      if (error) throw error;
      return (data ?? []) as LeaderboardRow[];
    },
    staleTime: 60_000,
  });

  const topics = useMemo(() => topicsQ.data ?? [], [topicsQ.data]);
  const orbitTopics = useMemo(() => featuredTopics(topics), [topics]);
  const categories = useMemo(() => categoriesOf(topics), [topics]);

  // Ranked: a chosen proposition and side, the side picker, the drawer, the upgrade dialog.
  const [choice, setChoice] = useState<{ topic: Topic; side: PopSide } | null>(null);
  const [pending, setPending] = useState<Topic | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [upOpen, setUpOpen] = useState(false);

  // Old links: /queue?type=choose_topic&topic=…&side=… and /topic-selection land here.
  useEffect(() => {
    if (!topics.length) return;
    const t = params.get('topic');
    const browse = params.get('browse');
    if (!t && !browse) return;
    const topic = t && topics.find((x) => x.proposition === t);
    if (topic) setChoice({ topic, side: FROM_PARAM[params.get('side') ?? ''] ?? 'either' });
    if (browse) setDrawer(true);
    setParams((p) => { p.delete('topic'); p.delete('side'); p.delete('browse'); return p; }, { replace: true });
  }, [topics, params, setParams]);

  const mm = useMatchmaking(userId, {
    onFound: (id) => { refreshProfile(); navigate(`/debate/${id}`, { replace: true }); },
    onError: (error) => {
      const msg = errorMessage(error, '');
      if (/daily debate limit/i.test(msg)) { refreshProfile(); setUpOpen(true); return; }
      if (/already in a debate/i.test(msg)) { toast({ title: 'You’re already in a debate', description: 'Opening it now.' }); return; }
      toast({ title: 'The search didn’t start', description: 'Check your connection and try again.' });
    },
  });
  // Phones list the propositions below the void instead of around it.
  const [narrow, setNarrow] = useState(mobile);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 760px)');
    const on = () => setNarrow(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const mode = mm.phase === 'idle' ? 'idle' : mm.phase === 'found' ? 'found' : 'searching';

  // The search clock.
  const [, setTick] = useState(0);
  useEffect(() => {
    if (mode !== 'searching') return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [mode]);
  const searchSeconds = mm.phase === 'searching' ? Math.max(0, Math.floor((Date.now() - mm.since) / 1000)) : 0;

  const start = () => {
    if (limited) { setUpOpen(true); return; }
    if (mode !== 'idle') return;
    mm.start(choice ? { type: 'choose_topic', topic: choice.topic.proposition, side: TO_SERVER[choice.side] } : { type: 'quick_play' });
  };

  // ---------- The orbit and the void (imperative, as in design-lab/dash-h/main.js) ----------
  const coreRef = useRef<HTMLElement>(null);
  const voidRef = useRef<HTMLDivElement>(null);
  const satsRef = useRef<HTMLUListElement>(null);
  const linesRef = useRef<SVGSVGElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  const ctaRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const live = useRef({ mode: 'idle', selected: -1, held: false });
  const selected = choice ? orbitTopics.indexOf(choice.topic) : -1;
  live.current.mode = mode;
  live.current.selected = selected;
  live.current.held = !!pending || drawer;
  const api = useRef<{ layout: (immediate?: boolean) => void; place: () => void } | null>(null);

  const { canvasRef, horizon } = useSingularity(FIELD);
  const ready = !!profile && !!topicsQ.data;

  useEffect(() => {
    const core = coreRef.current, voidEl = voidRef.current, satsEl = satsRef.current, lines = linesRef.current, foot = footRef.current;
    if (!ready || !core || !voidEl || !satsEl || !lines || !foot) return;
    const satItems = [...satsEl.querySelectorAll('li')] as HTMLLIElement[];
    const pins = [...satsEl.querySelectorAll('.pin')] as HTMLElement[];
    const n = satItems.length;
    let phase = -Math.PI / 2 + Math.PI / 6;   // start with no label at the exact top or bottom
    let orbit: null | { cx: number; cy: number; R: number; rx: number; ry: number; LW: number; LH: number[] } = null;
    let geo: null | { R: number; x: number; y: number } = null;

    const draw = () => {
      if (!orbit || !n) return;
      const { cx, cy, R, rx, ry, LW, LH } = orbit;
      let sel = '';
      satItems.forEach((li, i) => {
        const a = phase + i * (2 * Math.PI / n);
        const c = Math.cos(a), s = Math.sin(a);
        const x = cx + rx * c, y = cy + ry * s;
        // The label sits outside the orbit: above it at the top, below at the bottom, level at the sides.
        const ly = y + s * (LH[i] / 2 + 14);
        const depth = (s + 1) / 2;
        li.style.transform = `translate(${x - LW / 2}px, ${ly - LH[i] / 2}px) scale(${0.94 + 0.06 * depth})`;
        li.style.opacity = String(0.66 + 0.34 * depth);
        pins[i].style.transform = `translate(${x}px, ${y}px)`;
        if (i === live.current.selected) {
          const t = Math.atan2(y - cy, x - cx);
          sel = `<line x1="${x}" y1="${y}" x2="${cx + Math.cos(t) * (R + 24)}" y2="${cy + Math.sin(t) * (R + 24)}"/>`;
        }
      });
      lines.innerHTML = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"/>${sel}`;
    };

    const place = (immediate = false) => {
      const h = horizon.current;
      if (!geo || !h) return;
      const { R, x, y } = geo;
      const m = live.current.mode;
      const s = m === 'searching' ? { radius: R * 0.9, disperse: -0.28 }
        : m === 'found' ? { radius: R * 1.04, disperse: 0 }
          : { radius: R, disperse: 0 };
      // A tight halo, so the orbiting labels sit on dark sky rather than on the light.
      h.setStyle({ spread: Math.min(0.22, 30 / R) });
      h.set({ x, y, dissolve: 0, fade: 1, ...s }, immediate);
    };

    const layout = (immediate = false) => {
      const w = core.clientWidth, h = core.clientHeight;
      if (mobile() || !n) {
        orbit = null;
        lines.innerHTML = '';
        voidEl.style.cssText = '';
        const r = voidEl.getBoundingClientRect();
        geo = { R: r.width / 2, x: r.left + r.width / 2, y: r.top + r.height / 2 };
      } else {
        const LW = satItems[0].offsetWidth;
        const LH = satItems.map((li) => li.offsetHeight);
        const maxLH = Math.max(...LH);
        const cy = (h - foot.offsetHeight) / 2;
        const cx = w / 2;
        const R = Math.max(110, Math.min(w / 2 - LW - 20, (cy - maxLH - 18) / 1.3, 300));
        const rx = R + LW / 2 + 14;
        const ry = Math.min(R * 1.3, cy - maxLH - 18);
        orbit = { cx, cy, R, rx, ry, LW, LH };
        Object.assign(voidEl.style, { left: `${cx - R}px`, top: `${cy - R}px`, width: `${2 * R}px`, height: `${2 * R}px` });
        const cr = core.getBoundingClientRect();
        geo = { R, x: cr.left + cx, y: cr.top + cy };
      }
      draw();
      place(immediate);
    };
    api.current = { layout, place: () => { draw(); place(); } };

    // The drift stops while you point at or focus a proposition, choose a side or browse them all,
    // and for people who prefer reduced motion.
    const held = () => !motionAllowed() || live.current.held || satsEl.matches(':hover') || satsEl.matches(':focus-within');
    let last = performance.now(), raf = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (orbit && !held() && !document.hidden) { phase += dt * 2 * Math.PI / PERIOD; draw(); }
      raf = requestAnimationFrame(tick);
    };
    const onResize = () => layout(true);
    const enter = () => { if (live.current.mode === 'idle') horizon.current?.setStyle({ glow: 0.9 }); };
    const leave = () => horizon.current?.setStyle({ glow: GLOW });
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, { passive: true });
    voidEl.addEventListener('pointerenter', enter);
    voidEl.addEventListener('pointerleave', leave);
    const ro = new ResizeObserver(() => layout(true));
    ro.observe(core);
    layout(true);
    document.fonts?.ready.then(() => layout(true));
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize);
      voidEl.removeEventListener('pointerenter', enter);
      voidEl.removeEventListener('pointerleave', leave);
      api.current = null;
    };
  }, [ready, orbitTopics, horizon]);

  // The void and the selection line follow the state.
  useEffect(() => { api.current?.place(); }, [mode, selected]);
  // A choice changes the void's text and the foot's buttons: lay out again.
  useEffect(() => { api.current?.layout(); }, [choice, limited]);

  // Focus follows the search: into Cancel when it starts, back to the button when it ends.
  const prevMode = useRef(mode);
  useEffect(() => {
    if (mode === 'searching' && prevMode.current !== 'searching') cancelRef.current?.focus();
    if (mode === 'idle' && prevMode.current !== 'idle' && document.activeElement === document.body) ctaRef.current?.focus();
    prevMode.current = mode;
  }, [mode]);

  const openPop = (topic: Topic, from: HTMLElement | null) => { opener.current = from; setPending(topic); };
  const closePop = () => { setPending(null); opener.current?.focus(); };
  const pickSide = (side: PopSide) => {
    if (pending) setChoice({ topic: pending, side });
    setPending(null);
    opener.current?.focus();
  };
  const popRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (pending) popRef.current?.querySelector('button')?.focus(); }, [pending]);

  // ---------- Left panel figures ----------
  const history = historyQ.data;
  const fresh = !!profile && profile.total_debates === 0 && (!history || history.length === 0);
  const form = useMemo(() => (history ? lastTen(history) : []), [history]);
  const week = useMemo(() => (history ? weekDelta(history) : null), [history]);
  const myRank = boardQ.data?.find((r) => r.is_me)?.rank ?? null;
  const used = profile?.debates_today ?? 0;
  const left = Math.max(0, DAILY_LIMIT - used);

  if (profileFailed || topicsQ.isError) {
    return (
      <>
        <canvas className="backdrop" aria-hidden="true" ref={canvasRef} />
        <TopBar active="arena" />
        <Cover title="Your arena didn’t load." text="Check your connection, then reload. Your rating and your debates are safe.">
          <ReloadButton />
        </Cover>
      </>
    );
  }

  const vText = (() => {
    if (mode === 'searching') return {
      mode: 'Searching', prop: `Opponents near ${profile?.elo_rating ?? ''}`,
      sub: choice ? `${SIDE[choice.side]}: ${choice.topic.proposition}` : 'Quick play', meta: fmtClock(searchSeconds),
    };
    if (mode === 'found') return { mode: 'Opponent found', prop: '', sub: 'Opening the debate.', meta: '' };
    if (choice) return { mode: SIDE[choice.side], prop: choice.topic.proposition, sub: choice.topic.category, meta: `${fmtClock(RANKED_SECONDS)} each` };
    if (limited) return {
      mode: 'Ranked', prop: `${used} of ${DAILY_LIMIT} today`,
      sub: 'Free ranked debates come back at midnight. Private debates are always open.', meta: '',
    };
    return {
      mode: 'Ranked', prop: 'Quick play',
      sub: `Dialectic chooses the proposition and your side, or pick one ${narrow ? 'below' : 'from the orbit'}.`,
      meta: `${fmtClock(RANKED_SECONDS)} each`,
    };
  })();

  return (
    <>
      <a className="visually-hidden" href="#main">Skip to content</a>
      <canvas className="backdrop" aria-hidden="true" ref={canvasRef} />
      <TopBar active="arena" />
      {(!ready || profileLoading) && <Cover loading title="Opening the arena" />}
      {ready && (
        <main id="main" className="arena">
          <h1 className="visually-hidden">Your arena</h1>

          {/* Left: who you are */}
          <section className="me" aria-labelledby="me-title">
            <h2 id="me-title" className="handle">{profile.username}</h2>
            <p className="label">Rating</p>
            <p className="elo">{profile.elo_rating}</p>
            {fresh ? (
              <p className="elo-sub">Everyone starts at 1200. Your first ranked debate moves it.</p>
            ) : (
              <p className="elo-sub">
                {week !== null ? <><b className={week > 0 ? 'up' : ''}>{fmtDelta(week)}</b> this week. </> : 'No rated debates this week. '}
                {myRank !== null && <><b>{ordinal(myRank)}</b> on the leaderboard.</>}
              </p>
            )}
            {!fresh && form.length > 0 && (
              <div className="me-form">
                <div className="form" role="img" aria-label={`Last ${form.length} rated results: ${form.filter((f) => f === 'w').length} won, ${form.filter((f) => f === 'l').length} lost, ${form.filter((f) => f === 'd').length} drawn`}>
                  {form.map((f, i) => <i key={i} className={f} />)}
                </div>
                <p className="label">
                  Last {form.length === 10 ? 'ten' : form.length}: {form.filter((f) => f === 'w').length} won, {form.filter((f) => f === 'l').length} lost, {form.filter((f) => f === 'd').length} drawn
                </p>
              </div>
            )}
            <div className="me-allow">
              {profile.is_premium ? (
                <p>Unlimited ranked debates. {used} played today.</p>
              ) : (
                <>
                  <div className="allowance" role="img" aria-label={`${Math.min(used, DAILY_LIMIT)} of ${DAILY_LIMIT} free ranked debates used today`}>
                    {Array.from({ length: DAILY_LIMIT }, (_, i) => <i key={i} className={i < used ? 'used' : ''} />)}
                  </div>
                  <p>
                    {left ? `${left} of ${DAILY_LIMIT} free ranked debates left today. ` : 'No free ranked debates left today. They come back at midnight. '}
                    <a href="#upgrade" onClick={(e) => { e.preventDefault(); startCheckout(); }}>Get unlimited debates</a>
                  </p>
                </>
              )}
            </div>
          </section>

          {/* Centre: the void, with the propositions slowly orbiting it */}
          <section className="core" ref={coreRef} aria-labelledby="core-title">
            <h2 id="core-title" className="visually-hidden">Ranked debate</h2>
            <svg className="orbit-lines" ref={linesRef} aria-hidden="true" />
            <ul className="sats" ref={satsRef} aria-label="Featured propositions">
              {orbitTopics.map((t, i) => (
                <li key={t.id}>
                  <button className="sat" type="button" aria-pressed={i === selected}
                    onClick={(e) => { if (mode === 'idle') openPop(t, e.currentTarget); }}>
                    <span className="c">{t.category}</span><span className="p">{t.proposition}</span>
                  </button>
                </li>
              ))}
              {orbitTopics.map((t, i) => <span key={`pin-${t.id}`} className={`pin${i === selected ? ' on' : ''}`} />)}
            </ul>
            <div ref={voidRef} className={`void${choice && mode === 'idle' ? ' chosen' : ''}${mode === 'searching' ? ' busy' : ''}${mode === 'found' ? ' found' : ''}`}
              aria-busy={mode === 'searching'}
              onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) start(); }}>
              <p className="v-mode">{vText.mode}</p>
              {vText.prop && <p className="v-prop">{vText.prop}</p>}
              <p className="v-sub">{vText.sub}</p>
              {mode === 'idle' && (
                <button ref={ctaRef} className="v-cta" type="button" onClick={start}>{limited ? 'Get unlimited debates' : 'Find an opponent'}</button>
              )}
              <p className="v-meta num" aria-live="polite">{vText.meta}</p>
              {mode === 'searching' && (
                <button ref={cancelRef} className="v-cancel" type="button" onClick={() => { mm.cancel(); requestAnimationFrame(() => ctaRef.current?.focus()); }}>Cancel search</button>
              )}
            </div>
            <div className="core-foot" ref={footRef}>
              {choice && mode === 'idle' && (
                <button className="btn btn-quiet" type="button" onClick={() => { setChoice(null); ctaRef.current?.focus(); }}>Back to quick play</button>
              )}
              {mode === 'idle' && (
                <button className="btn btn-quiet" type="button" onClick={(e) => { opener.current = e.currentTarget; setDrawer(true); }}>
                  Browse all {topics.length} propositions
                </button>
              )}
            </div>
            {pending && (
              <div className="side-pop" ref={popRef} role="dialog" aria-label="Choose your side"
                onKeyDown={(e) => { if (e.key === 'Escape') closePop(); }}>
                <p className="side-prop">{pending.proposition}</p>
                <div className="side-btns">
                  <button className="btn btn-primary" type="button" onClick={() => pickSide('for')}>Argue for</button>
                  <button className="btn btn-secondary" type="button" onClick={() => pickSide('against')}>Argue against</button>
                  <button className="btn btn-quiet" type="button" onClick={() => pickSide('either')}>Either side</button>
                </div>
              </div>
            )}
          </section>

          {/* Right: private debate, recent results */}
          <section className="side-panel" aria-labelledby="private-title">
            <PrivateDebate userId={userId} />
            <div className="recent-wrap">
              <h2 className="recent-title">Recent debates</h2>
              <ul className="recent">
                {history && history.length === 0 && (
                  <li className="recent-empty">Debates you finish appear here, with the judge’s verdict and your rating change.</li>
                )}
                {history?.slice(0, 4).map((h) => {
                  const r = recentResult(h);
                  const d = h.my_elo_change;
                  return (
                    <li key={h.id}>
                      <span className={`r${r.won ? ' won' : ''}`}>{r.label}</span>
                      <span className="o"><b>{h.opponent_username ?? 'Unknown'}</b><span>{h.topic}</span></span>
                      <span className={`d${d && d > 0 ? ' up' : ''}`}>{h.source !== 'ranked' || d === null ? 'Unrated' : fmtDelta(d)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        </main>
      )}

      <TopicDrawer open={drawer} topics={topics} categories={categories}
        onClose={() => { setDrawer(false); opener.current?.focus(); }}
        onPick={(t) => { setDrawer(false); openPop(t, opener.current); }} />

      <Dialog open={upOpen} onClose={() => setUpOpen(false)} labelledBy="up-title">
        <h2 id="up-title">You’ve used today’s five free debates.</h2>
        <p>Unlimited ranked debates for $15 a month. Cancel any time. Your free debates come back at midnight, and private debates are always open.</p>
        <div className="acts">
          <button className="btn btn-primary" type="button" onClick={() => { setUpOpen(false); startCheckout(); }}>Get unlimited debates</button>
          <button className="btn btn-quiet" type="button" onClick={() => setUpOpen(false)}>Not now</button>
        </div>
      </Dialog>
    </>
  );
}
