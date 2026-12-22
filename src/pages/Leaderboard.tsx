import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAccount } from '@/components/ds/account';
import { TickLoader } from '@/components/ds/TickLoader';
import { TopBar } from '@/components/ds/TopBar';
import { SiteFooter } from '@/components/ds/SiteFooter';
import { usePageClass } from '@/components/ds/page';
import { FIELD, useSingularity, type Horizon } from '@/components/ds/singularity';
import { supabase } from '@/integrations/supabase/client';
import { ordinal } from '@/lib/dashboard';
import { LEADERBOARD_MIN_GAMES, winRate, type LeaderboardRow } from '@/lib/history';
import { motionAllowed } from '@/visual/motion.js';
import '@/styles/pages/board.css';

const TOP = 50;
const WORDS = ['no', 'one', 'two', 'three'];

/**
 * /leaderboard — Leaderboard A, The Ruled List: one quiet ruled list with mono ratings; only your
 * row is marked, and the page's one void sits beside your rank. Data: get_leaderboard (the top 50
 * plus your own row, public fields only).
 */
export default function Leaderboard() {
  usePageClass('board');
  const { profile } = useAccount();
  const [rows, setRows] = useState<LeaderboardRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    supabase.rpc('get_leaderboard', { p_limit: TOP }).then(({ data, error }) => {
      if (cancelled) return;
      if (error) { console.error('Error loading leaderboard:', error); setFailed(true); }
      else setRows(data as LeaderboardRow[]);
    });
    return () => { cancelled = true; };
  }, [attempt]);

  const loading = !rows && !failed;
  const me = rows?.find((r) => r.is_me) ?? null;
  const top = rows?.filter((r) => r.rank <= TOP) ?? [];
  const below = me && me.rank > TOP ? me : null;
  const played = profile ? profile.wins + profile.losses + profile.ties : null;
  // The board is complete when it holds fewer than the top 50: then its length is the total.
  const total = rows && top.length < TOP && !below ? top.length : null;

  // The void marks your rank; without one it sits above the page and only its dust shows.
  const markRef = useRef<HTMLSpanElement>(null);
  const place = useCallback((h: Horizon | null) => {
    if (!h) return;
    const m = markRef.current;
    if (!m) { h.set({ x: window.innerWidth / 2, y: -900, radius: 300, fade: 1 }, true); return; }
    const r = m.getBoundingClientRect();
    h.setStyle({ spread: 0.18 });
    h.set({ x: r.left + r.width / 2, y: r.top + r.height / 2, radius: r.width / 2, fade: 1 }, true);
  }, []);
  const { canvasRef, horizon } = useSingularity(
    { ...FIELD, glow: 0.5, dust: 0.14, speed: motionAllowed() ? 0.2 : 0, halftone: 0.4 },
    (h) => requestAnimationFrame(() => place(h)),
  );
  useEffect(() => {
    const onMove = () => place(horizon.current);
    requestAnimationFrame(onMove);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, { passive: true });
    return () => { window.removeEventListener('resize', onMove); window.removeEventListener('scroll', onMove); };
  }, [place, horizon, rows, me]);

  const youRef = useRef<HTMLTableRowElement>(null);
  const jump = (e: React.MouseEvent) => {
    e.preventDefault();
    const you = youRef.current;
    if (!you) return;
    you.scrollIntoView({ behavior: motionAllowed() ? 'smooth' : 'auto', block: 'center' });
    you.classList.remove('flash'); void you.offsetWidth; you.classList.add('flash');
  };

  const row = (p: LeaderboardRow) => {
    const rec = `${p.wins}–${p.losses}–${p.ties}`;
    return (
      <tr key={`${p.rank}-${p.username}`} className={p.is_me ? 'you' : undefined} id={p.is_me ? 'you' : undefined} ref={p.is_me ? youRef : undefined}>
        <td className="rk num">{p.rank}</td>
        <th scope="row" className="pl">{p.username}{p.is_me && <> <span className="you-tag">(you)</span></>}<span className="rec-m">{rec}</span></th>
        <td className="el num">{p.elo_rating}</td>
        <td className="rec num">{rec}</td>
        <td className="wr num">{winRate(p.wins, p.games)}%</td>
      </tr>
    );
  };
  const head = (
    <thead><tr>
      <th scope="col" className="rk">Rank</th><th scope="col" className="pl">Player</th><th scope="col" className="el">Rating</th>
      <th scope="col" className="rec">Won, lost, drawn</th><th scope="col" className="wr">Win rate</th>
    </tr></thead>
  );

  let standing: React.ReactNode = null;
  let body: React.ReactNode;
  if (loading) {
    body = (
      <>
        <div className="loading"><TickLoader label="Loading the leaderboard" /><span>Loading the leaderboard</span></div>
        <table className="board skeleton" aria-hidden="true"><tbody>{Array.from({ length: 9 }, (_, i) => (
          <tr key={i}>
            <td className="rk"><span className="skel" style={{ width: '1.4em' }} /></td>
            <th className="pl"><span className="skel" style={{ width: `${7 + ((i * 37) % 6)}em` }} /></th>
            <td className="el"><span className="skel" style={{ width: '2.6em' }} /></td>
            <td className="rec"><span className="skel" style={{ width: '4em' }} /></td>
            <td className="wr"><span className="skel" style={{ width: '2.4em' }} /></td>
          </tr>
        ))}</tbody></table>
      </>
    );
  } else if (failed) {
    body = (
      <div className="empty">
        <p>The leaderboard didn’t load.</p>
        <small>Check your connection, then reload. Your rating and games are not affected.</small>
        <button className="btn btn-secondary" type="button" onClick={() => setAttempt((a) => a + 1)}>Reload</button>
      </div>
    );
  } else if (!me) {
    const n = Math.min(played ?? 0, LEADERBOARD_MIN_GAMES);
    const left = LEADERBOARD_MIN_GAMES - n;
    standing = played !== null && <span className="st-txt"><span className="st-sub">You have played {n} of {LEADERBOARD_MIN_GAMES} ranked debates.</span></span>;
    body = (
      <>
        <div className="empty qualify">
          <p>{left === LEADERBOARD_MIN_GAMES ? `Play ${WORDS[left]} ranked debates to appear here.` : `Play ${WORDS[left]} more ranked debate${left === 1 ? '' : 's'} to appear here.`}</p>
          <small>The leaderboard lists players with three or more ranked debates, so one lucky result can’t top it.</small>
          <div className="q-ticks" role="img" aria-label={`${n} of ${LEADERBOARD_MIN_GAMES} ranked debates played`}>
            {Array.from({ length: LEADERBOARD_MIN_GAMES }, (_, i) => <span key={i} className={i < n ? 'on' : ''} />)}
          </div>
          <Link className="btn btn-primary" to="/dashboard">Find a ranked debate</Link>
        </div>
        {top.length > 0 && <table className="board dim">{head}<tbody>{top.slice(0, 10).map(row)}</tbody></table>}
      </>
    );
  } else {
    standing = (
      <>
        <span className="st-void" aria-hidden="true" ref={markRef} />
        <span className="st-txt">
          <span className="st-rank num">{ordinal(me.rank)}</span>
          <span className="st-sub">{total ? `of ${total} rated player${total === 1 ? '' : 's'}` : 'on the leaderboard'}</span>
          <a className="linkish st-jump" href="#you" onClick={jump}>Go to your row</a>
        </span>
        <span className="st-elo"><b className="num">{me.elo_rating}</b><span>your rating</span></span>
      </>
    );
    body = (
      <table className="board">
        {head}
        <tbody>{top.map(row)}</tbody>
        {below && (
          <>
            <tbody className="gap"><tr><td colSpan={5}><span>{below.rank - TOP - 1 > 0 ? `${below.rank - TOP - 1} players between` : 'Next'}</span></td></tr></tbody>
            <tbody>{row(below)}</tbody>
          </>
        )}
      </table>
    );
  }

  return (
    <>
      <canvas className="backdrop" aria-hidden="true" ref={canvasRef} />
      <TopBar active="leaderboard" />
      <main className="pg">
        <div className="pg-head board-head">
          <div>
            <h1>Leaderboard</h1>
            <p>Rated players with three or more ranked debates, by rating. Private debates don’t count.</p>
          </div>
          <div className="standing" aria-live="polite">{standing}</div>
        </div>
        <div aria-live="polite" aria-busy={loading}>{body}</div>
      </main>
      <SiteFooter signedIn />
    </>
  );
}
