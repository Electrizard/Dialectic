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

/** How far the winner's case came out ahead, from the judge's findings. Never model confidence. */
export function marginOf(j: Pick<CompactJudgment, "verdict" | "routes">): MarginLevel {
  const w = j.verdict.winner;
  if (w !== "A" && w !== "B") return 0;
  const l = other(w);
  const win = j.routes[w].strength, lose = j.routes[l].strength;
  if (win >= 3 && lose === 0) return 4;
  // A defeated burden is decisive only if it was the loser's and nothing credible is left to them.
  if (j.verdict.defeated_burden_of === l && lose <= 1 && !j.routes[l].independent_route_survives) return 3;
  if (win >= 3 && lose <= 1) return 3;
  if (j.verdict.decided_by === "substantive_tiebreaker") return 1;
  return j.verdict.advantage === "material" ? 2 : 1;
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
