// Turns a settled judgment into the JSON both players can read. Everything not
// copied here (argument map, routes, integrity flags, uncertainty) stays internal.
import { VERSIONS } from "./config.ts";
import { diagnosticScore, marginView } from "./score.ts";
import {
  PLAYERS, other, type DebateInput, type FullJudgment, type MarginLevel, type PlayerKey, type PublicJudgment, type PublicPlayer,
} from "./types.ts";

const PRIORITY = { decisive: 0, major: 1, minor: 2 } as const;

export function publicJudgment(d: DebateInput, j: FullJudgment, margin: MarginLevel, reviewed: boolean): PublicJudgment {
  const w: PlayerKey | null = j.verdict.winner === "A" || j.verdict.winner === "B" ? j.verdict.winner : null;
  const player = (p: PlayerKey): PublicPlayer => ({
    position: d.sides[p],
    criteria: j.criteria[p],
    diagnostic_score: diagnosticScore(j.criteria[p]),
    strengths: j.feedback[p].strengths,
    improvements: j.feedback[p].improvements.map((x, i) => ({ priority: i + 1, ...x })),
  });
  return {
    schema_version: "1.0",
    match_id: d.matchId,
    adjudication_status: "final",
    winner: w === "A" ? "Player 1" : w === "B" ? "Player 2" : "No clear winner",
    winner_id: null, // set by ai-judge, which knows who the players are
    reasoning: j.explanation,
    termination: { type: d.termination },
    result: {
      type: w ? "merits_win" : "draw",
      winner: w,
      loser: w ? other(w) : null,
      margin: marginView(w ? margin : 0, w),
      decision_basis: w ? j.verdict.decided_by : null,
      headline: j.headline,
      explanation: j.explanation,
      decisive_turns: j.verdict.decisive_turns,
    },
    players: { A: player("A"), B: player("B") },
    clashes: [...j.clashes].sort((a, b) => PRIORITY[a.priority] - PRIORITY[b.priority]).slice(0, 4),
    rating: { eligible: d.ranked, outcome: w ? { A: w === "A" ? 1 : 0, B: w === "B" ? 1 : 0 } : { A: 0.5, B: 0.5 } },
    adjudication: { rubric_version: VERSIONS.rubric, review_status: reviewed ? "reviewed" : "agreement", requires_review: false },
  };
}

export function noContest(d: DebateInput, headline: string, explanation: string): PublicJudgment {
  return {
    schema_version: "1.0", match_id: d.matchId, adjudication_status: "final",
    winner: "No contest", winner_id: null, reasoning: explanation,
    termination: { type: d.termination },
    result: {
      type: "no_contest", winner: null, loser: null, margin: null, decision_basis: null, headline, explanation, decisive_turns: [],
    },
    players: null, clashes: [], rating: { eligible: false, outcome: null },
    adjudication: { rubric_version: VERSIONS.rubric, review_status: "not_judged", requires_review: false },
  };
}

/** Every sentence a judge wrote that a player could read, for the moderation check. */
export function proseOf(j: PublicJudgment): string[] {
  const players = j.players ? PLAYERS.map((p) => j.players![p]) : [];
  return [
    j.result.headline, j.result.explanation,
    ...j.clashes.flatMap((c) => [c.question, c.finding]),
    ...players.flatMap((p) => [
      ...Object.values(p.criteria).flatMap((c) => [c.assessment, c.not_applicable_reason ?? ""]),
      ...p.strengths.flatMap((s) => [s.title, s.description]),
      ...p.improvements.flatMap((x) => [x.title, x.problem, x.impact, x.action, x.example_response ?? ""]),
    ]),
  ].filter((s) => s.trim() !== "");
}
