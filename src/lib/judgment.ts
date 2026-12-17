import { parseJudgment, withUsernames, type Debate } from './debate';
import { CRITERIA, fmtDelta, levelOf } from './result';

export interface Side { name: string; side: 'for' | 'against' }
export interface CriterionView {
  key: string; name: string; test: string;
  /** For then against: the level 1..3 (0 = not assessed) and its word. */
  scores: [{ level: number; word: string | null }, { level: number; word: string | null }];
  /** A plain comparison of the two levels: nothing beyond what the judge recorded. */
  comparison: string;
}
export interface JudgmentView {
  meta: string;
  /** The winner (null for no clear winner). */
  winner: Side | null;
  sub: string;
  reasoning: string | null;
  overall: string[];
  feedback: { side: 'for' | 'against'; title: string; text: string }[];
  standards: string | null;
  /** The six criteria, or null when this judgment recorded none (older rows). */
  criteria: CriterionView[] | null;
  /** Each player's side, by user id, for the transcript. */
  sideOf: Record<string, Side>;
}

const paragraphs = (s?: string) => (s ? s.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) : []);

/** Everything Judgment A shows for a judged debate, or null if it has no readable judgment. */
export function judgmentView(
  d: Pick<Debate, 'player1_id' | 'player2_id' | 'player1_side' | 'player2_side' | 'source' | 'ai_judgment' | 'winner_id' | 'ended_at' | 'player1_elo_change' | 'player2_elo_change'>,
  userId: string,
  names: Record<string, string>,
): JudgmentView | null {
  const j = parseJudgment(d.ai_judgment);
  if (!j) return null;
  const n1 = names[d.player1_id] ?? 'Player 1', n2 = names[d.player2_id] ?? 'Player 2';
  const p1For = d.player1_side === 'affirm' || (d.player1_side !== 'negate' && d.player2_side !== 'affirm');
  const sideOf: Record<string, Side> = {
    [d.player1_id]: { name: n1, side: p1For ? 'for' : 'against' },
    [d.player2_id]: { name: n2, side: p1For ? 'against' : 'for' },
  };
  const amP1 = d.player1_id === userId;
  const me = sideOf[userId], oppId = amP1 ? d.player2_id : d.player1_id;
  const text = (s?: string) => (s ? withUsernames(s, n1, n2) : '');
  const ranked = d.source !== 'custom';
  const date = d.ended_at ? new Date(d.ended_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : null;

  const winner = d.winner_id ? sideOf[d.winner_id] ?? null : null;
  const change = amP1 ? d.player1_elo_change : d.player2_elo_change;
  const ratingLine = !ranked ? 'Private debates aren’t rated.' : change !== null && change !== undefined ? `Your rating changed by ${fmtDelta(change)}.` : '';
  const sub = [winner ? `You argued ${me?.side ?? 'for'}.` : 'The judge found neither case decisive.', ratingLine].filter(Boolean).join(' ');

  // As before: the winner's strengths and the loser's improvements, or both players' for a draw.
  const a = j.detailed_analysis;
  const feedback: JudgmentView['feedback'] = [];
  if (a) {
    const of = (p: 'player1' | 'player2') => ({
      who: p === 'player1' ? sideOf[d.player1_id] : sideOf[d.player2_id],
      strengths: text(a[`${p}_strengths`]), weaknesses: text(a[`${p}_weaknesses`]),
    });
    if (winner) {
      const w = of(d.winner_id === d.player1_id ? 'player1' : 'player2');
      const l = of(d.winner_id === d.player1_id ? 'player2' : 'player1');
      if (w.strengths) feedback.push({ side: w.who.side, title: `What ${w.who.name} did well`, text: w.strengths });
      if (l.weaknesses) feedback.push({ side: l.who.side, title: `What ${l.who.name} could improve`, text: l.weaknesses });
    } else {
      for (const p of ['player1', 'player2'] as const) {
        const x = of(p);
        if (x.strengths) feedback.push({ side: x.who.side, title: `${x.who.name}: strengths`, text: x.strengths });
        if (x.weaknesses) feedback.push({ side: x.who.side, title: `${x.who.name}: to improve`, text: x.weaknesses });
      }
    }
  }

  const m = j.minimum_standards_met;
  const standards = m && (typeof m.player1 === 'boolean' || typeof m.player2 === 'boolean')
    ? `Minimum standards: ${[[n1, m.player1], [n2, m.player2]].filter(([, v]) => typeof v === 'boolean')
      .map(([n, v]) => `${n} ${v ? 'met them' : 'did not meet them'}`).join(', ')}.`
    : null;

  // The six criteria, for side first.
  const ca = j.criteria_assessments;
  const forP = p1For ? 'player1' : 'player2', againstP = p1For ? 'player2' : 'player1';
  const forName = p1For ? n1 : n2, againstName = p1For ? n2 : n1;
  const criteria = ca && (ca.player1 || ca.player2)
    ? CRITERIA.map((c) => {
      const score = (p: 'player1' | 'player2') => {
        const raw = ca[p]?.[c.key];
        const level = levelOf(c.key, raw);
        return { level, word: level ? c.levels[level - 1] : null };
      };
      const f = score(forP), g = score(againstP);
      let comparison: string;
      if (!f.level && !g.level) comparison = 'Not assessed for either player.';
      else if (!f.level || !g.level) comparison = `Not assessed for ${!f.level ? forName : againstName}.`;
      else if (f.level === g.level) comparison = `Level: both ${f.word}.`;
      else {
        const [hi, lo, hiName] = f.level > g.level ? [f, g, forName] : [g, f, againstName];
        comparison = `${hiName} ahead: ${hi.word} to ${lo.word}.`;
      }
      return { key: c.key, name: c.name, test: c.test, scores: [f, g], comparison } as CriterionView;
    })
    : null;

  return {
    meta: [`${ranked ? 'Ranked debate' : 'Private debate'} with ${names[oppId] ?? 'your opponent'}`, date].filter(Boolean).join(', '),
    winner,
    sub,
    reasoning: j.reasoning ? text(j.reasoning) : null,
    overall: paragraphs(text(a?.overall_assessment)),
    feedback,
    standards,
    criteria,
    sideOf,
  };
}
