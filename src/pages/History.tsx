import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAccount } from '@/components/ds/account';
import { TickLoader } from '@/components/ds/TickLoader';
import { TopBar } from '@/components/ds/TopBar';
import { SiteFooter } from '@/components/ds/SiteFooter';
import { usePageClass } from '@/components/ds/page';
import { FIELD, useSingularity } from '@/components/ds/singularity';
import { supabase } from '@/integrations/supabase/client';
import { HISTORY_PAGE_SIZE, ratingLine, recordRow, sparkPath, type HistoryEntry, type RecordRow } from '@/lib/history';
import { motionAllowed } from '@/visual/motion.js';
import '@/styles/pages/history.css';

/**
 * /history — History A, The Record: finished debates as a ruled record grouped by month, newest
 * first, 20 at a time (get_my_debate_history). The head traces your rating across your last 20
 * rated debates, worked back from today's rating through the recorded changes.
 */
export default function History() {
  usePageClass('history');
  const { profile } = useAccount();
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [more, setMore] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [failed, setFailed] = useState(false);

  // The record has no void of its own: the singularity sits above the page and only its dust shows.
  const park = useCallback((h: { set: (s: object, i?: boolean) => void } | null) => h?.set({ x: window.innerWidth / 2, y: -900, radius: 300, fade: 1 }, true), []);
  const { canvasRef, horizon } = useSingularity({ ...FIELD, glow: 0.4, dust: 0.14, speed: motionAllowed() ? 0.2 : 0 }, park);
  useEffect(() => {
    const onResize = () => park(horizon.current);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [park, horizon]);

  const loadPage = useCallback(async (offset: number) => {
    const { data, error } = await supabase.rpc('get_my_debate_history', { p_limit: HISTORY_PAGE_SIZE, p_offset: offset });
    if (error) throw error;
    const page = data as HistoryEntry[];
    setEntries((prev) => (offset === 0 ? page : [...(prev ?? []), ...page]));
    setHasMore(page.length === HISTORY_PAGE_SIZE);
  }, []);

  const loadFirst = useCallback(() => {
    setFailed(false);
    setEntries(null);
    loadPage(0).catch((error) => { console.error('Error loading debate history:', error); setFailed(true); });
  }, [loadPage]);
  useEffect(() => { loadFirst(); }, [loadFirst]);

  const loadMore = async () => {
    const y = window.scrollY;
    setMore('loading');
    try {
      await loadPage(entries?.length ?? 0);
      setMore('idle');
    } catch (error) {
      console.error('Error loading more history:', error);
      setMore('failed');
    }
    window.scrollTo(0, y);
  };

  const loading = !entries && !failed;
  const rows = (entries ?? []).map(recordRow);
  const months: { month: string; rows: RecordRow[] }[] = [];
  for (const r of rows) {
    const last = months[months.length - 1];
    if (last && last.month === r.month) last.rows.push(r);
    else months.push({ month: r.month, rows: [r] });
  }
  const line = entries && profile ? ratingLine(entries, profile.elo_rating) : [];

  let body: React.ReactNode;
  if (loading) {
    body = (
      <>
        <div className="loading"><TickLoader label="Loading your debates" /><span>Loading your debates</span></div>
        <ol className="rec skeleton" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => (
          <li key={i}><div className="row">
            <span className="dt"><span className="skel" style={{ width: '3em' }} /></span>
            <span className="what"><span className="skel" style={{ width: `${14 + ((i * 7) % 9)}em`, height: '1.1em' }} /><span className="skel" style={{ width: '12em', marginTop: '.5rem' }} /></span>
            <span className="res"><span className="skel" style={{ width: '2.6em' }} /></span><span className="dl"><span className="skel" style={{ width: '2em' }} /></span><span className="go" />
          </div></li>
        ))}</ol>
      </>
    );
  } else if (failed) {
    body = (
      <div className="empty">
        <p>Your history didn’t load.</p>
        <small>Check your connection, then reload. Finished debates are kept, so nothing is lost.</small>
        <button className="btn btn-secondary" type="button" onClick={loadFirst}>Reload</button>
      </div>
    );
  } else if (rows.length === 0) {
    body = (
      <div className="empty">
        <p>No finished debates yet.</p>
        <small>Debates you finish appear here with the judge’s verdict and your rating change.</small>
        <Link className="btn btn-primary" to="/dashboard">Play one from the arena</Link>
      </div>
    );
  } else {
    body = (
      <>
        {months.map((m) => (
          <div key={m.month}>
            <h2 className="mo">{m.month}</h2>
            <ol className="rec">{m.rows.map((r) => <li key={r.id}><Row r={r} /></li>)}</ol>
          </div>
        ))}
        {hasMore ? (
          <div className="foot">
            {more === 'failed' && <p className="err">The next {HISTORY_PAGE_SIZE} didn’t load. Check your connection and try again.</p>}
            <button className="btn btn-secondary" type="button" onClick={loadMore} disabled={more === 'loading'} aria-busy={more === 'loading'}>
              {more === 'loading' ? <><TickLoader label={`Loading ${HISTORY_PAGE_SIZE} more`} /> Loading {HISTORY_PAGE_SIZE} more</> : more === 'failed' ? 'Try again' : `Show ${HISTORY_PAGE_SIZE} more`}
            </button>
            <span className="count">Showing {rows.length}</span>
          </div>
        ) : (
          <p className="foot-end">That’s every debate you’ve finished. {rows.length} in all.</p>
        )}
      </>
    );
  }

  return (
    <>
      <canvas className="backdrop" aria-hidden="true" ref={canvasRef} />
      <TopBar active="history" />
      <main className="pg">
        <div className="pg-head hist-head">
          <div>
            <h1>History</h1>
            <p>Your finished debates, newest first. Open one to read the judgment.</p>
          </div>
          {line.length >= 2 && <RatingLine values={line} />}
        </div>
        <div aria-live="polite" aria-busy={loading}>{body}</div>
      </main>
      <SiteFooter signedIn />
    </>
  );
}

function RatingLine({ values }: { values: number[] }) {
  const w = 220, h = 48;
  const d = sparkPath(values, w, h, 3);
  const [lx, ly] = d.split(/[ML]/).filter(Boolean).pop()!.trim().split(' ').map(Number);
  const first = values[0], last = values[values.length - 1], change = last - first;
  const n = values.length - 1;
  const span = `over your last ${n === 1 ? 'rated debate' : `${n} rated debates`}`;
  return (
    <figure className="line">
      <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} role="img" aria-label={`Your rating ${span}, from ${first} to ${last}`}>
        <line x1="0" x2={w} y1={h - 0.5} y2={h - 0.5} stroke="rgba(236,230,216,.13)" />
        <path d={d} fill="none" stroke="#BDB7AA" strokeWidth="1.25" strokeLinejoin="round" />
        <rect x={lx - 2.5} y={ly - 2.5} width="5" height="5" fill="#ECE6D8" />
      </svg>
      <figcaption>
        <b className="num">{last}</b> <span className={`num${change > 0 ? ' up' : ''}`}>{change === 0 ? '±0' : change > 0 ? `+${change}` : `−${Math.abs(change)}`}</span> {span}
      </figcaption>
    </figure>
  );
}

function Row({ r }: { r: RecordRow }) {
  const meta = r.mySide
    ? <>You {r.mySide}, <b>{r.opponent}</b> {r.mySide === 'for' ? 'against' : 'for'}. {r.ranked ? 'Ranked' : 'Private'}.</>
    : <>With <b>{r.opponent}</b>. {r.ranked ? 'Ranked' : 'Private'}.</>;
  const inner = (
    <>
      <span className="dt">{r.when}</span>
      <span className="what"><span className="pr">{r.topic}</span><span className="mt">{meta}</span></span>
      <span className={`res ${r.tone}`}>{r.result}</span>
      <span className={`dl${r.delta.muted ? ' muted' : ' num'}${r.delta.up ? ' up' : ''}`} title={r.delta.title}>{r.delta.text}</span>
      <span className="go">{r.go}</span>
    </>
  );
  return r.to
    ? <Link className="row" to={r.to}>{inner}</Link>
    : <div className="row nc" title={r.title}>{inner}</div>;
}
