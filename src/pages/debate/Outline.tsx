import { useEffect, useRef } from 'react';
import { openingWords, shortClock } from '@/lib/room';
import { motionAllowed } from '@/visual/motion.js';

/** against: the turn's side argues against the proposition (cobalt, wherever sides appear). */
export interface Turn { id: string; n: number; mine: boolean; against: boolean; text: string; seconds: number }

/**
 * Room F's outline, on the left: each turn's opening words and how long it took, the one you're
 * reading lit, those you still mean to answer marked; then the pace line.
 */
export function Outline({ turns, next, nextAgainst, opponent, pinnedTurns, pace }: {
  turns: Turn[]; next: null | 'mine' | 'theirs'; nextAgainst: boolean; opponent: string; pinnedTurns: Set<number>;
  pace: null | { avg: number; more: string };
}) {
  const list = useRef<HTMLOListElement>(null);

  // The outline follows what you're reading.
  useEffect(() => {
    const ol = list.current;
    if (!ol) return;
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        const n = (en.target as HTMLElement).dataset.n;
        ol.querySelectorAll('li').forEach((li) => li.classList.toggle('here', li.dataset.n === n));
      }
    }, { rootMargin: '-45% 0px -45% 0px' });
    document.querySelectorAll('.arg[data-n]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [turns.length]);

  return (
    <nav className="outline" aria-label="Turns">
      <ol ref={list}>
        {turns.map((t) => (
          <li key={t.id} className={`${t.against ? 'against' : 'for'}${pinnedTurns.has(t.n) ? ' pinned' : ''}`} data-n={t.n}>
            <a href={`#turn-${t.n}`} onClick={(e) => {
              e.preventDefault();
              document.getElementById(`turn-${t.n}`)?.scrollIntoView({ behavior: motionAllowed() ? 'smooth' : 'auto', block: 'center' });
            }}>
              <span className="o-n num">{t.n}</span><span className="o-t">{openingWords(t.text)}</span><span className="o-s num">{shortClock(t.seconds)}</span>
            </a>
          </li>
        ))}
        {next && (
          <li className={`next ${nextAgainst ? 'against' : 'for'}${next === 'mine' ? ' mine' : ''}`}>
            <span className="o-n num">{turns.length + 1}</span><span className="o-t">{next === 'mine' ? 'Your turn' : `${opponent} is writing`}</span>
          </li>
        )}
      </ol>
      <p className="pace">
        {pace && <>Your turns take <span className="num">{shortClock(pace.avg)}</span> on average. At that pace your clock covers {pace.more}.</>}
      </p>
    </nav>
  );
}
