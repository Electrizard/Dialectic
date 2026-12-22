import { parseJudgment, withUsernames, type Debate, type DebateOutcome, type Judgment } from './debate';

/** The six criteria of the first judge (until December 2026), for its saved verdicts, with its words for levels 1..3. */
export const CRITERIA = [
  { key: 'clarity', name: 'Clarity', test: 'Is the argument unambiguous, with key terms used intelligibly?', levels: ['Low', 'Medium', 'High'] },
  { key: 'relevance', name: 'Relevance', test: 'Does it address the proposition rather than a tangent?', levels: ['Off-topic', 'Tangential', 'On-topic'] },
  { key: 'coherence', name: 'Coherence', test: 'Is it free of contradiction, with premises that support the conclusion?', levels: ['Contradictory', 'Incomplete', 'Logical'] },
  { key: 'responsiveness', name: 'Responsiveness', test: 'Does it engage the opponent’s strongest claims?', levels: ['Ignored', 'Avoided', 'Engaged'] },
  { key: 'justification', name: 'Justification', test: 'Are claims supported with reasons or evidence?', levels: ['Unsupported', 'Partial', 'Well-supported'] },
  { key: 'logical_validity', name: 'Logical validity', test: 'Does the conclusion follow, free of fallacies?', levels: ['Invalid', 'Questionable', 'Valid'] },
] as const;

/** 1..3 for one of the judge's level words (any case), or 0 when it is missing or unknown. */
export function levelOf(key: string, value: unknown): number {
  const c = CRITERIA.find((x) => x.key === key);
  if (!c || typeof value !== 'string') return 0;
  const i = c.levels.findIndex((l) => l.toLowerCase() === value.trim().toLowerCase());
  return i + 1;
}

/** One player's six levels, or null when the judgment has none for them (older rows). */
export function levelsFor(j: Judgment | null, player: 'player1' | 'player2'): number[] | null {
  const a = j?.criteria_assessments?.[player];
  if (!a || typeof a !== 'object') return null;
  const levels = CRITERIA.map((c) => levelOf(c.key, a[c.key]));
  return levels.some((l) => l > 0) ? levels : null;
}

/** The reasoning stored with any row, including aborted and no-contest ones (no winner check). */
export function storedReasoning(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v.reasoning === 'string' && v.reasoning.trim() ? v.reasoning.trim() : null;
  } catch {
    return null;
  }
}

/** Whole sentences up to about `max` characters; a single long sentence is cut at a word. */
export function excerpt(text: string, max = 280): string {
  const t = text.trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  const sentences = t.match(/[^.?!]+[.?!]+(?=\s|$)/g) ?? [];
  let out = '';
  for (const s of sentences) {
    if ((out + s).length > max) break;
    out += s;
  }
  if (out.trim()) return out.trim();
  const cut = t.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : max).replace(/[,;:]$/, '')}…`;
}

export function fmtDelta(d: number): string {
  if (d === 0) return '±0';
  return d > 0 ? `+${d}` : `−${Math.abs(d)}`;
}

/**
 * Seconds of judging after which the wait says it is taking longer than usual. In the benchmark
 * (60 debates, December 2026) the judge took 28 s in the middle and 50 s at most, corrections included.
 */
export const SLOW_JUDGING_S = 90;

/**
 * What the wait says, from the stage the server recorded: only what is really happening, never a
 * percentage or a guess, and never who is ahead. Unknown or missing stages read as the first,
 * unless the last attempt ended without a verdict (`idle`) and the next one hasn't begun.
 */
export function waitingWords(stage: string | null, idle = false): { title: string; note: string } {
  const leave = 'You can leave: the result will be in your history.';
  if (!stage && idle) return { title: 'The judge will read it again.', note: `The last try didn’t finish; the next starts within a few minutes. ${leave}` };
  switch (stage) {
    // Only while a panel judges (JUDGE_MODE=panel): one judge never gets here.
    case 'resolving': return { title: 'Two readings differed. A third is deciding.', note: `This one takes a little longer. ${leave}` };
    case 'preparing': return { title: 'The verdict is being prepared.', note: 'Almost there.' };
    default: return { title: 'The judge is reading the debate.', note: `This usually takes under a minute. ${leave}` };
  }
}

/** An attempt shows its first stage at once, so none after this long means it failed. */
export const judgingIdle = (d: { judging_stage: string | null; judging_started_at: string | null }, now: number) =>
  !d.judging_stage && !!d.judging_started_at && now - Date.parse(d.judging_started_at) > 20_000;

/** Dots shared between the pans of a judged debate. */
export const BALANCE_DOTS = 20;

export interface ResultView {
  kind: Exclude<DebateOutcome['kind'], 'active' | 'judging'>;
  /** "Ranked debate with theo_v" */
  mode: string;
  /** The verdict sentence. */
  sentence: string;
  /** The judge's words (judged), or why there is no result (aborted, no contest). */
  line: string | null;
  /** Names on the beam's pans: for (left), against (right, cobalt). */
  names: [string, string];
  /** Levels awarded per side, for then against; null when there is nothing to weigh. */
  levels: [number[], number[]] | null;
  /** The judge's margin as a balance: dots for then against, and the tilt in degrees (positive drops against). */
  balance: { dots: [number, number]; tilt: number } | null;
  /** "Decisive victory"; null when the judge recorded no margin. */
  margin: string | null;
  /** Without levels or a balance, which way the beam tips: 1 toward for, -1 toward against, 0 level, null empty. */
  lean: 1 | -1 | 0 | null;
  /** Greyed beam: nothing was decided. */
  void: boolean;
  /** A written judgment to read in full. */
  judged: boolean;
  rating: { from: number; to: number; delta: number } | { elo: number | null; note: string; /** Today's rating, which other debates may have moved. */ now?: true };
}

interface Names { me: string; opp: string }

/**
 * Everything Result C shows for a finished debate. `myElo` is the player's current rating,
 * `startingElo` the one seen before the result (null if the page opened afterwards).
 */
export function resultView(
  d: Pick<Debate, 'player1_id' | 'player2_id' | 'player1_side' | 'player2_side' | 'source' | 'ai_judgment' | 'player1_elo_change' | 'player2_elo_change'>,
  kind: ResultView['kind'],
  userId: string,
  names: Names,
  myElo: number | null,
  startingElo: number | null,
): ResultView {
  const amP1 = d.player1_id === userId;
  const ranked = d.source !== 'custom';
  const p1For = d.player1_side === 'affirm' || (d.player1_side !== 'negate' && d.player2_side !== 'affirm');
  const iFor = amP1 === p1For;
  const forName = iFor ? names.me : names.opp;
  const againstName = iFor ? names.opp : names.me;
  const p1Name = amP1 ? names.me : names.opp;
  const p2Name = amP1 ? names.opp : names.me;

  const j = kind === 'win' || kind === 'loss' || kind === 'draw' ? parseJudgment(d.ai_judgment) : null;
  const l1 = levelsFor(j, 'player1'), l2 = levelsFor(j, 'player2');
  const levels: ResultView['levels'] = l1 && l2 ? (p1For ? [l1, l2] : [l2, l1]) : null;

  // Which way the beam tips toward: the winner's pan.
  const towardMe: Partial<Record<ResultView['kind'], boolean>> = { win: true, opponent_forfeited: true, loss: false, you_forfeited: false };
  const lean: ResultView['lean'] = kind in towardMe ? ((towardMe[kind] === iFor) ? 1 : -1) : kind === 'draw' ? 0 : null;

  // The recorded result picks the pan; the judgment only says how far. So it can't tip to the loser.
  const m = j?.full?.result.margin ?? null;
  const share = m ? Math.max(m.scale.A, m.scale.B) : 50;
  const heavy = Math.round((share / 100) * BALANCE_DOTS), light = BALANCE_DOTS - heavy;
  const balance: ResultView['balance'] = !m ? null
    : !lean ? { dots: [BALANCE_DOTS / 2, BALANCE_DOTS / 2], tilt: 0 }
      : lean > 0 ? { dots: [heavy, light], tilt: -m.rotation_degrees } : { dots: [light, heavy], tilt: m.rotation_degrees };

  const side = (isFor: boolean) => (isFor ? 'for' : 'against');
  const sentence = {
    win: `You win, arguing ${side(iFor)}.`,
    loss: `${names.opp} wins, arguing ${side(!iFor)}.`,
    draw: 'Level. No clear winner.',
    opponent_forfeited: `${names.opp} forfeited. You win.`,
    you_forfeited: `You forfeited. ${names.opp} wins.`,
    aborted: 'Aborted.',
    no_contest: 'No contest.',
  }[kind];

  const words = j?.full?.result.headline || j?.reasoning;
  const reasoning = words ? excerpt(withUsernames(words, p1Name, p2Name)) : null;
  const stored = storedReasoning(d.ai_judgment);
  const line = kind === 'aborted'
    ? stored ?? 'The debate was aborted before both sides had argued. No result was recorded.'
    : kind === 'no_contest'
      ? stored ?? 'The judge couldn’t assess this debate, so no result was recorded. Your rating is unchanged.'
      : reasoning;

  const recorded = amP1 ? d.player1_elo_change : d.player2_elo_change;
  const voided = kind === 'aborted' || kind === 'no_contest';
  let rating: ResultView['rating'];
  if (!ranked) rating = { elo: myElo, note: 'Not rated' };
  else if (voided) rating = { elo: myElo, note: 'Unchanged' };
  else if (recorded !== null && recorded !== undefined) {
    // Seen before and after: the change can be shown as a step from one to the other. If the page
    // was opened later, or another debate moved the rating meanwhile, today's rating isn't where
    // this debate led, so the two are named apart.
    const watched = startingElo !== null && (myElo === null || myElo === startingElo || myElo === startingElo + recorded);
    rating = watched
      ? { from: startingElo, to: startingElo + recorded, delta: recorded }
      : { elo: myElo, note: `${fmtDelta(recorded)} from this debate`, now: true };
  } else if (!j?.full && startingElo !== null && myElo !== null) rating = { from: startingElo, to: myElo, delta: myElo - startingElo };
  else rating = { elo: myElo, note: '' };

  return {
    kind,
    mode: `${ranked ? 'Ranked debate' : 'Private debate'} with ${names.opp}${ranked ? '' : ', not rated'}`,
    sentence,
    line,
    names: [forName, againstName],
    levels,
    balance,
    margin: m?.label ?? null,
    lean,
    void: voided,
    judged: !!j,
    rating,
  };
}
