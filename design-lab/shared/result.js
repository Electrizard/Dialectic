// Round six: what the result screens share. Every way a debate can end (Debate.tsx's outcome
// kinds), the copy for each, and the rating ticking over. Results A and B lay these out.

import { ME, OPP, OUTCOMES, ROOM, FULL_JUDGMENT } from './data.js';
import { fmtDelta, motionAllowed } from './lab.js';

export const RESULT_STATES = [
  { id: 'judging', label: 'Judging' },
  { id: 'won', label: 'Won' },
  { id: 'lost', label: 'Lost' },
  { id: 'draw', label: 'Draw' },
  { id: 'opp-forfeit', label: 'They forfeited' },
  { id: 'you-forfeit', label: 'You forfeited' },
  { id: 'aborted', label: 'Aborted' },
  { id: 'no-contest', label: 'No contest' },
  { id: 'private', label: 'Private game' },
];

// The judge's first sentence for each judged result (the live text comes from ai-judge's reasoning).
const JUDGE_LINE = {
  won: 'mara_k wins. The line between perceiving and judging held, and theo.v’s evidence never met it on its own terms.',
  lost: FULL_JUDGMENT.reasoning,
  draw: 'No clear winner. Both sides were clear and responsive, and neither justified its central claim well enough to decide the debate.',
};

/** Everything a result screen needs to show for one state. */
export function resultFor(id) {
  const priv = id === 'private';
  const o = OUTCOMES[priv ? 'won' : id];
  if (!o) return { id, judging: true, proposition: ROOM.proposition };
  const kind = priv ? 'won' : id;
  return {
    id, kind, private: priv,
    word: o.word, line: o.line,
    rated: !priv && o.delta !== null,
    delta: priv ? null : o.delta,
    from: ME.elo, to: ME.elo + (o.delta ?? 0),
    judged: o.judged, void: !!o.void,
    judgeLine: o.judged ? JUDGE_LINE[kind] : null,
    // Who the balance tips toward: 1 you, -1 theo.v, 0 level, null nothing to weigh.
    lean: { won: 1, 'opp-forfeit': 1, lost: -1, 'you-forfeit': -1, draw: 0 }[kind] ?? null,
    proposition: ROOM.proposition,
    mode: priv ? 'Private debate with theo.v, not rated' : 'Ranked debate with theo.v',
    opponent: OPP,
  };
}

/** Counts a rating from one value to another in the given element. */
export function countRating(el, from, to, { delay = 500, ms = 1300 } = {}) {
  el.textContent = String(from);
  if (from === to || !motionAllowed()) { el.textContent = String(to); return () => {}; }
  let raf = 0, t0 = 0;
  const timer = setTimeout(() => {
    const step = now => {
      t0 ||= now;
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      el.textContent = String(Math.round(from + (to - from) * e));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }, delay);
  return () => { clearTimeout(timer); cancelAnimationFrame(raf); };
}

export { fmtDelta };
