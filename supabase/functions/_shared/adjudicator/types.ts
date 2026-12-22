// The adjudication engine's vocabulary. Pure types and constants: shared by the
// Edge Function (Deno), the tests and evaluations (Node), and, as types only, the app.
//
// Inside the engine the players are always "A" (debates.player1) and "B" (player2).
// Judges see neutral labels instead (see prepare.ts); usernames, ratings and IDs
// never enter this folder.

export type Side = "affirmative" | "negative";
export type PlayerKey = "A" | "B";
export const PLAYERS: readonly PlayerKey[] = ["A", "B"];
export const other = (p: PlayerKey): PlayerKey => (p === "A" ? "B" : "A");

export const CRITERIA = [
  "engagement", "reasoning", "justification", "burden_fulfillment", "weighing", "clarity",
] as const;
export type Criterion = (typeof CRITERIA)[number];

/** Diagnostic weights. They describe performance; they never decide the winner. */
export const WEIGHTS: Record<Criterion, number> = {
  engagement: 25, reasoning: 20, justification: 20, burden_fulfillment: 20, weighing: 10, clarity: 5,
};

export interface Turn { turn: number; player: PlayerKey; text: string }

export interface DebateInput {
  matchId: string;
  topic: string;
  sides: Record<PlayerKey, Side>;
  turns: Turn[];
  ranked: boolean;
  termination: Termination;
}
export type Termination = "time_expired" | "mutual_agreement" | "other";

export type Strength = 0 | 1 | 2 | 3 | 4;
export type MarginLevel = 0 | 1 | 2 | 3 | 4;
export type DecidedBy =
  | "indispensable_burden" | "sole_credible_route" | "comparative_weighing" | "substantive_tiebreaker" | "none";
export type Outcome = PlayerKey | "draw" | "insufficient_material";

// ---------------------------------------------------------------- what judges return
// (after labels are mapped back to A/B; schemas.ts holds the wire format)

export interface Clash {
  id: string;
  question: string;
  priority: "decisive" | "major" | "minor";
  winner: PlayerKey | null;
  finding: string;
  turns: number[];
}

export interface Route {
  summary: string;
  strength: Strength;
  burden: "established" | "partly_established" | "not_established" | "defeated";
  independent_route_survives: boolean;
}

export interface Verdict {
  winner: Outcome;
  decided_by: DecidedBy;
  /** Whose indispensable burden was defeated, if anyone's. */
  defeated_burden_of: PlayerKey | null;
  advantage: "material" | "limited" | "none";
  decisive_turns: number[];
  decisive_quotes: { turn: number; quote: string }[];
}

export interface Uncertainty { level: "none" | "material" | "outcome_determinative"; note: string }
export interface Integrity { manipulation_attempt: boolean; turns: number[] }

/** What both judges return: enough to compare them. */
export interface CompactJudgment {
  clashes: Clash[];
  routes: Record<PlayerKey, Route>;
  uncertainty: Uncertainty;
  integrity: Integrity;
  verdict: Verdict;
}

/**
 * What became of an argument. A reply that failed is still a reply: "unanswered" means nobody responded.
 * "no_opportunity_to_answer" marks an argument from a turn its opponent had no turn after. The judge says it while
 * listing the argument, so what follows builds on it, and code puts it right either way: it knows who could reply.
 */
export const STATUSES = [
  "unanswered", "acknowledged_only", "answered_unsuccessfully", "partly_mitigated", "defeated", "restored", "conceded", "no_opportunity_to_answer",
] as const;

export interface ArgumentRecord {
  id: string;
  player: PlayerKey;
  turn: number;
  claim: string;
  quote: string;
  /** Ids of the opponent's earlier arguments that this one responds to. */
  answers: string[];
  status: (typeof STATUSES)[number];
  strength: Strength;
}

export interface CriterionScore {
  score: Strength | null;
  assessment: string;
  turns: number[];
  not_applicable_reason: string | null;
}
export interface StrengthNote { title: string; description: string; turns: number[] }
export interface Improvement {
  criterion: Criterion;
  title: string;
  problem: string;
  impact: string;
  action: string;
  /** Hypothetical coaching text; never the player's words. */
  example_response: string | null;
  turns: number[];
}

/** The primary's (and, when called, the chief's) complete judgment. */
export interface FullJudgment extends CompactJudgment {
  motion: { reading: string; affirmative_burden: string; negative_burden: string };
  /** Turns that added no argument of their own. */
  other_turns: { turn: number; content: "repetition" | "irrelevant" | "no_argument" }[];
  arguments: ArgumentRecord[];
  criteria: Record<PlayerKey, Record<Criterion, CriterionScore>>;
  headline: string;
  explanation: string;
  feedback: Record<PlayerKey, { strengths: StrengthNote[]; improvements: Improvement[] }>;
}

// ---------------------------------------------------------------- what the app receives

export type ResultType = "merits_win" | "draw" | "no_contest";

export interface PublicPlayer {
  position: Side;
  criteria: Record<Criterion, CriterionScore>;
  diagnostic_score: number | null;
  strengths: StrengthNote[];
  improvements: (Improvement & { priority: number })[];
}

/** Stored as JSON in debates.ai_judgment. Both players can read all of it. */
export interface PublicJudgment {
  schema_version: "1.0";
  match_id: string;
  adjudication_status: "final";
  /** Kept from the older format, for history, admin tools and older app builds. */
  winner: "Player 1" | "Player 2" | "No clear winner" | "No contest";
  winner_id: string | null;
  reasoning: string;
  termination: { type: Termination };
  result: {
    type: ResultType;
    winner: PlayerKey | null;
    loser: PlayerKey | null;
    margin: { level: MarginLevel; label: string; scale: Record<PlayerKey, number>; rotation_degrees: number } | null;
    decision_basis: DecidedBy | null;
    headline: string;
    explanation: string;
    decisive_turns: number[];
  };
  players: Record<PlayerKey, PublicPlayer> | null;
  clashes: Clash[];
  rating: { eligible: boolean; outcome: Record<PlayerKey, 0 | 0.5 | 1> | null };
  /** "single": one judge. "agreement" and "reviewed": a panel (verdicts from before one judge became the default, or JUDGE_MODE=panel). */
  adjudication: { rubric_version: string; review_status: "single" | "agreement" | "reviewed" | "not_judged"; requires_review: false };
  /** Set by ai-judge when moderation flags the verdict's words. */
  moderation_hold?: true;
}

export type EscalationReason =
  | "opposite_winners" | "win_versus_draw" | "different_basis" | "margin_gap"
  | "factual_uncertainty" | "invalid_output" | "integrity" | "material_dispute";
