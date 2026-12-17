// Round six: what the judgment pages share. The fields follow Judgment.tsx and ai-judge's JSON:
// reasoning, overall assessment, strengths and weaknesses per player, six criteria in three
// levels each, and whether each player met the minimum standards. Judgments A and B lay it out.

import { ROOM, CRITERIA, FULL_JUDGMENT as J } from './data.js';
import { escapeHTML, dotsHTML } from './lab.js';
import { showCover } from './app.js';

export const JUDGE_STATES = [
  { id: 'decided', label: 'Decided' },
  { id: 'draw', label: 'Draw' },
  { id: 'brief', label: 'No detailed analysis' },
];

// Round nine: when there is no judgment to show yet, or none at all, or it didn't load.
export const JUDGE_MISSING = [
  { id: 'judging', label: 'Still judging' },
  { id: 'none', label: 'No judgment' },
  { id: 'load-failed', label: 'Didn’t load' },
];
const ARENA_H = '<a class="btn btn-secondary" href="../dash-h/index.html">Back to the arena</a>';
/** Shows the cover for a missing-judgment state and returns true, or hides it and returns false.
    onReady runs when a judgment that was still being judged arrives. */
export function judgeCover(id, onReady) {
  clearTimeout(judgeCover.t);
  if (id === 'judging') {
    showCover({ loading: true, title: 'The judge is still reading this debate', text: 'The judgment opens here as soon as it’s ready, usually within a few seconds.', actions: ARENA_H });
    judgeCover.t = setTimeout(() => { showCover(null); onReady?.(); }, 3200);
  } else if (id === 'none') {
    showCover({ title: 'This debate has no judgment.', text: 'It ended without a verdict: it was aborted, or the judge couldn’t read it, so no result was recorded.', actions: `<a class="btn btn-primary" href="../history-a/index.html">Open your history</a>${ARENA_H}` });
  } else if (id === 'load-failed') {
    showCover({ title: 'The judgment didn’t load.', text: 'Check your connection, then reload. The verdict is saved, so nothing is lost.', actions: `<button class="btn btn-primary" type="button" data-reload>Reload</button>${ARENA_H}` });
  } else { showCover(null); return false; }
  return true;
}

export const NAME = { affirm: 'mara_k', negate: 'theo.v' };
export const SIDE = { affirm: 'for', negate: 'against' };

// As the app's withUsernames does: the judge writes "Affirm" and "Negate"; players see names.
const named = t => t.replace(/\bAffirm\b/g, NAME.affirm).replace(/\bNegate\b/g, NAME.negate);

/** The judgment as one state shows it. */
export function judgmentFor(id) {
  const draw = id === 'draw';
  const brief = id === 'brief';
  const levels = draw
    ? { affirm: { ...J.affirm, coherence: 3 }, negate: { ...J.negate, justification: 2 } }
    : { affirm: J.affirm, negate: J.negate };
  return {
    id, draw, brief,
    winner: draw ? null : J.winner,
    loser: draw ? null : (J.winner === 'negate' ? 'affirm' : 'negate'),
    headline: draw ? 'No clear winner.' : `${NAME[J.winner]} won, arguing against.`,
    sub: draw ? 'The judge found neither case decisive. Neither rating moved more than a point.' : 'You argued for. Your rating changed by −15.',
    reasoning: draw
      ? 'No clear winner. Both sides were clear and responsive, and neither justified its central claim well enough to decide the debate.'
      : J.reasoning,
    overall: brief ? [] : J.overall.map(p => ({ ...p, text: named(p.text) })),
    strengths: brief ? null : J.strengths,
    weaknesses: brief ? null : J.weaknesses,
    levels,
    standards: J.standards,
    findings: J.findings,
    notes: J.notes.map(n => ({ ...n, note: named(n.note) })),
    turns: ROOM.turns.map((t, i) => ({ ...t, n: i + 1 })),
    proposition: ROOM.proposition,
    meta: 'Ranked debate with theo.v, 16 December 2026',
  };
}

export function levelHTML(c, level) {
  return `<span class="lvl">${dotsHTML(level)}<span>${escapeHTML(c.levels[level - 1])}</span></span>`;
}

/** The transcript; phrases is an optional map of turn number -> phrase to underline. */
export function transcriptHTML(turns, { phrases = {}, idPrefix = 't' } = {}) {
  return `<ol class="transcript">${turns.map(t => {
    let body = escapeHTML(t.text);
    const p = phrases[t.n];
    if (p) {
      const e = escapeHTML(p), i = body.indexOf(e);
      if (i >= 0) body = `${body.slice(0, i)}<mark>${e}</mark>${body.slice(i + e.length)}`;
    }
    return `<li class="${SIDE[t.side]}" id="${idPrefix}-${t.n}"><p class="by"><b>${NAME[t.side]}</b> &nbsp;Turn ${t.n}</p><p>${body}</p></li>`;
  }).join('')}</ol>`;
}

export { CRITERIA, escapeHTML };
