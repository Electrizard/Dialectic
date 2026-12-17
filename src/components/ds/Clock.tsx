import { formatClock } from '@/lib/debate';

/**
 * A chess clock (design-lab/shared/app.js clockHTML/setClock): side, name, rating, the time in
 * mono and a row of ticks for time left. Cobalt marks the side arguing against; whose turn it is
 * shows as brightness (`running`), the same for both clocks.
 */
export function Clock({ side, name, elo, you, seconds, total, running, ticks = 40 }: {
  side: 'affirm' | 'negate'; name: string; elo?: number; you?: boolean;
  seconds: number; total: number; running: boolean; ticks?: number;
}) {
  const lit = Math.round((Math.max(0, seconds) / Math.max(total, 1)) * ticks);
  const time = formatClock(seconds).padStart(5, '0');
  return (
    <div className={`clock ${side === 'negate' ? 'against' : 'for'}${running ? ' running' : ''}${seconds <= 20 ? ' low' : ''}`}>
      <span className="who">{side === 'negate' ? 'Against' : 'For'} &nbsp;<b>{name}</b>{you ? ' (you)' : ''}{elo !== undefined && <> <span className="num">{elo}</span></>}</span>
      <span className="time" role="timer" aria-label={`${name}’s clock`}>{time}</span>
      <div className="ticks" aria-hidden="true">{Array.from({ length: ticks }, (_, i) => <span key={i} className={i < lit ? 'on' : undefined} />)}</div>
    </div>
  );
}
