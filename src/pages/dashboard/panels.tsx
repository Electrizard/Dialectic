import { useMemo } from 'react';
import { DAILY_LIMIT, type MyProfile } from '@/components/ds/account';
import { lastTen, ordinal, recentResult, weekDelta } from '@/lib/dashboard';
import type { HistoryEntry } from '@/lib/history';
import { fmtDelta } from '@/visual/util.js';

/** The dashboard's left panel: who you are (rating, week, rank, last ten, today's allowance). */
export function MePanel({ profile, history, rank, onUpgrade }: {
  profile: MyProfile;
  history: HistoryEntry[] | undefined;
  rank: number | null;
  onUpgrade: () => void;
}) {
  const fresh = profile.total_debates === 0 && (!history || history.length === 0);
  const form = useMemo(() => (history ? lastTen(history) : []), [history]);
  const week = useMemo(() => (history ? weekDelta(history) : null), [history]);
  const used = profile.debates_today ?? 0;
  const left = Math.max(0, DAILY_LIMIT - used);
  const won = form.filter((f) => f === 'w').length, lost = form.filter((f) => f === 'l').length, drawn = form.filter((f) => f === 'd').length;

  return (
    <section className="me" aria-labelledby="me-title">
      <h2 id="me-title" className="handle">{profile.username}</h2>
      <p className="label">Rating</p>
      <p className="elo">{profile.elo_rating}</p>
      {fresh ? (
        <p className="elo-sub">Everyone starts at 1200. Your first ranked debate moves it.</p>
      ) : (
        <p className="elo-sub">
          {week !== null ? <><b className={week > 0 ? 'up' : ''}>{fmtDelta(week)}</b> this week. </> : 'No rated debates this week. '}
          {rank !== null && <><b>{ordinal(rank)}</b> on the leaderboard.</>}
        </p>
      )}
      {!fresh && form.length > 0 && (
        <div className="me-form">
          <div className="form" role="img" aria-label={`Last ${form.length} rated results: ${won} won, ${lost} lost, ${drawn} drawn`}>
            {form.map((f, i) => <i key={i} className={f} />)}
          </div>
          <p className="label">
            Last {form.length === 10 ? 'ten' : form.length}: {won} won, {lost} lost, {drawn} drawn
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
              <a href="#upgrade" onClick={(e) => { e.preventDefault(); onUpgrade(); }}>Get unlimited debates</a>
            </p>
          </>
        )}
      </div>
    </section>
  );
}

/** The four most recent finished debates, with result and rating change. */
export function RecentDebates({ history }: { history: HistoryEntry[] | undefined }) {
  return (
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
  );
}
