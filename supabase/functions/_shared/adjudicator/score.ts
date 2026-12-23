// Deterministic arithmetic: the diagnostic score, the margin and the scale.
// Judges return findings; every number a player sees is computed here.
import {
  CRITERIA, WEIGHTS, other, type CompactJudgment, type Criterion, type CriterionScore, type MarginLevel, type PlayerKey,
} from "./types.ts";

/** 0..100 over the criteria that applied, or null if none did. Secondary to the verdict. */
export function diagnosticScore(c: Record<Criterion, Pick<CriterionScore, "score">>): number | null {
  let sum = 0, weight = 0;
  for (const k of CRITERIA) {
    const s = c[k].score;
    if (s === null) continue;
    sum += WEIGHTS[k] * s;
    weight += WEIGHTS[k];
  }
  return weight === 0 ? null : Math.round((100 * sum) / (4 * weight));
}

type Findings = Pick<CompactJudgment, "verdict" | "routes">;

/** A route to victory a reasonable judge could accept: plausible (2) or better. */
export const credible = (j: Findings, p: PlayerKey): boolean => j.routes[p].strength >= 2;

/**
 * Something `p`'s side cannot do without was defeated, and nothing else is left standing for them.
 * The analysis of their case decides, not the verdict's label: a burden nobody met is not one that was defeated.
 */
export function burdenLost(j: Findings, p: PlayerKey): boolean {
  const r = j.routes[p];
  return !r.independent_route_survives && !credible(j, p) && r.burden === "defeated";
}

/**
 * How convincingly the winner prevailed, from the judge's findings about what survived.
 *   4 Overwhelming  a strong case against no surviving opposition at all
 *   3 Decisive      the loser's indispensable burden was defeated with no other route left; or a strong
 *                   case against a weak one; or an adequate case against one that was wholly defeated
 *   2 Clear         only the winner has a credible route; or both do, with a material advantage
 *   1 Narrow        both have credible routes and the advantage is limited or came from a tie-breaker;
 *                   or neither does and the loser merely failed a burden
 * Never the criterion scores, never the size of a gap between numbers, never model confidence.
 */
export function marginOf(j: Findings): MarginLevel {
  const w = j.verdict.winner;
  if (w !== "A" && w !== "B") return 0;
  const l = other(w), win = j.routes[w].strength, lose = j.routes[l].strength;
  if (win >= 3 && lose === 0) return 4;
  if (burdenLost(j, l)) return 3;
  if (credible(j, w) && !credible(j, l)) return win >= 3 || lose === 0 ? 3 : 2;
  if (j.verdict.decided_by === "substantive_tiebreaker") return 1;
  return credible(j, w) && j.verdict.advantage === "material" ? 2 : 1;
}

export const MARGINS: Record<MarginLevel, { label: string; winnerShare: number; rotation: number }> = {
  0: { label: "Draw", winnerShare: 50, rotation: 0 },
  1: { label: "Narrow victory", winnerShare: 55, rotation: 4 },
  2: { label: "Clear victory", winnerShare: 65, rotation: 9 },
  3: { label: "Decisive victory", winnerShare: 80, rotation: 15 },
  4: { label: "Overwhelming victory", winnerShare: 95, rotation: 22 },
};

export function marginView(level: MarginLevel, winner: PlayerKey | null) {
  const { label, winnerShare, rotation } = MARGINS[level];
  const scale = !winner ? { A: 50, B: 50 }
    : winner === "A" ? { A: winnerShare, B: 100 - winnerShare } : { A: 100 - winnerShare, B: winnerShare };
  return { level, label, scale, rotation_degrees: rotation };
}
