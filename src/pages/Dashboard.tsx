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
import { categoriesOf, featuredTopics, RANKED_SECONDS, type Topic } from '@/lib/dashboard';
import type { HistoryEntry, LeaderboardRow } from '@/lib/history';
import { fmtClock } from '@/visual/util.js';
import { PrivateDebate } from './dashboard/PrivateDebate';
import { TopicDrawer } from './dashboard/TopicDrawer';
import { MePanel, RecentDebates } from './dashboard/panels';
import { useOrbit } from './dashboard/useOrbit';
import '@/styles/pages/dash.css';

type PopSide = 'for' | 'against' | 'either';
const SIDE: Record<PopSide, string> = { for: 'You argue for', against: 'You argue against', either: 'Either side' };
const TO_SERVER: Record<PopSide, 'affirm' | 'negate' | 'any'> = { for: 'affirm', against: 'negate', either: 'any' };
const FROM_PARAM: Record<string, PopSide> = { affirm: 'for', negate: 'against', any: 'either' };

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
  const { profile, profileLoading, profileFailed, limited, refreshProfile, startCheckout, confirmCheckout, handleAccountBlock } = useAccount();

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
    onFound: (id) => { refreshProfile(); navigate(`/match/${id}`); },
    onError: (error) => {
      const msg = errorMessage(error, '');
      if (/daily debate limit/i.test(msg)) { refreshProfile(); setUpOpen(true); return; }
      if (/already in a debate/i.test(msg)) { toast({ title: 'You’re already in a debate', description: 'Opening it now.' }); return; }
      if (handleAccountBlock(error)) return;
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

  // The orbit and the void (imperative, as in design-lab/dash-h/main.js).
  const selected = choice ? orbitTopics.indexOf(choice.topic) : -1;
  const { canvasRef, horizon } = useSingularity(FIELD);
  const ready = !!profile && !!topicsQ.data;
  const { coreRef, voidRef, satsRef, linesRef, footRef } = useOrbit({
    ready, topics: orbitTopics, horizon, mode, selected, held: !!pending || drawer,
    layoutKey: `${choice?.topic.id ?? ''}|${choice?.side ?? ''}|${limited}`,
  });
  const ctaRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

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

  const history = historyQ.data;
  const myRank = boardQ.data?.find((r) => r.is_me)?.rank ?? null;
  const used = profile?.debates_today ?? 0;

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
          <MePanel profile={profile} history={history} rank={myRank} onUpgrade={startCheckout} />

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
            <RecentDebates history={history} />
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
