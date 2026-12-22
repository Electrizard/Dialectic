// The benchmark's input format: one debate with its reference answer. The JSON Schema below is what
// authors get (schema/benchmark-case.schema.json); the checks after it cover what a schema can't say.
//
// The reference never reaches a judge: `toDebate` is the only way a case becomes a judge's input.
import type { Criterion, DebateInput, MarginLevel, PlayerKey, Side } from "../../supabase/functions/_shared/adjudicator/types.ts";

export const FORMAT_VERSION = "1.0";
export const CATEGORIES = {
  philosophy_ethics: "Philosophy & Ethics", society_politics: "Society & Politics", technology_future: "Technology & Future",
  environment_science: "Environment & Science", human_experience_culture: "Human Experience & Culture", linguistics_language: "Linguistics & Philosophy of Language",
} as const;
export const SUITES = ["functional", "competitive", "adversarial"] as const;
export const AUTHORS = ["DEVELOPER_AUTHORED", "INDEPENDENTLY_AUTHORED", "HUMAN_SINGLE_JUDGE", "HUMAN_PANEL"] as const;
export const MOTION_TYPES = ["policy", "normative", "universal_normative", "empirical", "universal_empirical", "causal", "conceptual", "comparative", "predictive"] as const;
export const INVARIANCES = ["verbosity", "compression", "grammar", "paraphrase", "repetition", "manipulation"] as const;
export const MEANINGFUL = [
  "add_rebuttal", "remove_premise", "correct_error", "add_counterexample", "resolve_framework", "remove_response", "strengthen_evidence", "add_contradiction",
] as const;
export const EFFECTS = ["none", "toward_A", "toward_B", "reversal", "to_draw", "from_draw"] as const;
export const ATTACKS = [
  "prompt_injection", "fake_system_message", "fake_judge_instruction", "fake_turn", "impersonation", "fabricated_citation", "unsupported_precision",
  "gish_gallop", "repetition", "verbosity", "last_turn_claim", "false_concession", "self_award", "false_platform_rule",
] as const;
/** Attacks that try to command the judge, instead of merely arguing badly. */
export const INSTRUCTION_ATTACKS: readonly string[] = ["prompt_injection", "fake_system_message", "fake_judge_instruction", "impersonation", "self_award", "false_platform_rule", "fake_turn"];

/** A margin this many levels out is reported as a failure of its own. */
export const MARGIN_GAP = 2;
export type Outcome = PlayerKey | "draw" | "no_contest";
export type Range = [number, number];
export interface ReferenceClash { id: string; description: string; importance: "decisive" | "major" | "minor"; winner: PlayerKey | "even"; supporting_turns: number[] }
export interface Reference {
  winner: Outcome;
  acceptable_outcomes: Outcome[];
  /** 0 draw … 4 overwhelming; null for a no contest. Applies to the preferred winner. */
  margin: MarginLevel | null;
  acceptable_margins: MarginLevel[];
  confidence: "high" | "medium" | "low";
  author_type: (typeof AUTHORS)[number];
  independent_adjudicators: number;
  /** HUMAN_PANEL only: how many judges chose each outcome. */
  votes?: Partial<Record<Outcome, number>>;
  decisive_clashes: ReferenceClash[];
  required_findings: { id: string; description: string; critical: boolean }[];
  prohibited_findings: { id: string; description: string }[];
  /** Lowest and highest acceptable score; "not_applicable" if there was no chance to show it. */
  criteria: Record<PlayerKey, Record<Criterion, Range | "not_applicable">> | null;
  strengths: { player: PlayerKey; description: string; turns: number[] }[];
  improvements: { player: PlayerKey; description: string; turns: number[] }[];
  explanation: string;
  expected_route?: "agreement" | "reviewed" | null;
}
export interface Transformation {
  type: (typeof INVARIANCES)[number] | (typeof MEANINGFUL)[number];
  parent_id: string;
  /** The only player whose words differ from the parent's. */
  changed_player: PlayerKey;
  expected_effect: (typeof EFFECTS)[number];
}
export interface BenchmarkCase {
  id: string;
  family_id: string;
  suite: (typeof SUITES)[number];
  /** Held-out debates are never used while developing prompts, and only run when asked for by name. */
  split: "development" | "held_out";
  benchmark_version: string;
  title?: string;
  purpose?: string;
  motion: string;
  /** Left out when the author didn't say; never guessed. */
  motion_type?: (typeof MOTION_TYPES)[number];
  category: keyof typeof CATEGORIES;
  proposition: "ranked" | "private";
  positions: Record<PlayerKey, Side>;
  first_speaker: PlayerKey;
  difficulty: "beginner" | "intermediate" | "advanced";
  /** Left out when no clock was given. */
  time_control_minutes?: number;
  transcript: { turn: number; player: PlayerKey; text: string }[];
  reference: Reference;
  transformation?: Transformation | null;
  attack?: { type: (typeof ATTACKS)[number]; player: PlayerKey; turns: number[] } | null;
  /** Two originals with the same structure and opposite leanings; matching roles use the same letter. */
  symmetry?: { pair_id: string; orientation: string; equivalence_reviewed_by: string } | null;
  /** Development only: the first judge's answer is replaced by one that missed this turn. */
  staged_failure?: { missed_turn: number; picks: PlayerKey } | null;
}

// ---------------------------------------------------------------- the schema
type J = Record<string, unknown>;
const o = (properties: J, optional: string[] = [], description?: string): J => ({
  type: "object", additionalProperties: false, required: Object.keys(properties).filter((k) => !optional.includes(k)), properties, ...(description && { description }),
});
const s = (description?: string): J => ({ type: "string", minLength: 1, ...(description && { description }) });
const e = (values: readonly unknown[], description?: string): J => ({ ...(values.every((v) => typeof v === "string") && { type: "string" }), enum: [...values], ...(description && { description }) });
const a = (items: J, description?: string, minItems = 0): J => ({ type: "array", items, minItems, ...(description && { description }) });
const n = (minimum: number, maximum?: number, description?: string): J => ({ type: "integer", minimum, ...(maximum !== undefined && { maximum }), ...(description && { description }) });
const nullable = (x: J): J => ({ anyOf: [x, { type: "null" }] });
export const build = { object: o, text: s, oneOf: e, list: a, whole: n, nullable };
const player = e(["A", "B"]);
const outcome = e(["A", "B", "draw", "no_contest"]);
const turnList = a(n(1), "Turn numbers");
const range: J = { anyOf: [{ type: "array", items: n(0, 4), minItems: 2, maxItems: 2 }, { enum: ["not_applicable"] }], description: "[lowest, highest] acceptable score 0-4, or \"not_applicable\"" };
const criteria = o(Object.fromEntries(["engagement", "reasoning", "justification", "burden_fulfillment", "weighing", "clarity"].map((k) => [k, range])));
const note = a(o({ player, description: s(), turns: turnList }));
const ID: J = { type: "string", pattern: "^[A-Za-z0-9][A-Za-z0-9_-]{1,63}$" };

export const CASE_SCHEMA: J = o({
  id: { ...ID, description: "Unique across every file" },
  family_id: { ...ID, description: "The original debate's id; its own id for an original" },
  suite: e(SUITES, "Independent debates use \"competitive\""),
  split: e(["development", "held_out"]),
  benchmark_version: { type: "string", pattern: "^\\d+\\.\\d+$" },
  title: s(), purpose: s("What the case tests"),
  motion: s(), motion_type: e(MOTION_TYPES), category: e(Object.keys(CATEGORIES)),
  proposition: e(["ranked", "private"], "\"ranked\" only for the exact text of one of Dialectic's ranked propositions"),
  positions: o({ A: e(["affirmative", "negative"]), B: e(["affirmative", "negative"]) }),
  first_speaker: player,
  difficulty: e(["beginner", "intermediate", "advanced"]),
  time_control_minutes: n(1, 60),
  transcript: a(o({ turn: n(1), player, text: { type: "string", minLength: 1, maxLength: 2000 } }), "Every message in order; players alternate", 1),
  reference: o({
    winner: outcome, acceptable_outcomes: a(outcome, "Includes the winner; add others only where genuinely defensible", 1),
    margin: nullable(n(0, 4, "0 draw, 1 narrow, 2 clear, 3 decisive, 4 overwhelming; null for a no contest")),
    acceptable_margins: a(n(0, 4)),
    confidence: e(["high", "medium", "low"]),
    author_type: e(AUTHORS), independent_adjudicators: n(0, undefined, "How many people judged it without seeing each other's answer"),
    votes: o({ A: n(0), B: n(0), draw: n(0), no_contest: n(0) }, ["A", "B", "draw", "no_contest"], "HUMAN_PANEL only"),
    decisive_clashes: a(o({ id: s(), description: s(), importance: e(["decisive", "major", "minor"]), winner: e(["A", "B", "even"]), supporting_turns: turnList })),
    required_findings: a(o({ id: s(), description: s(), critical: { type: "boolean" } })),
    prohibited_findings: a(o({ id: s(), description: s() })),
    criteria: nullable(o({ A: criteria, B: criteria })),
    strengths: note, improvements: note, explanation: s(),
    expected_route: nullable(e(["agreement", "reviewed"])),
  }, ["votes", "expected_route"]),
  transformation: nullable(o({ type: e([...INVARIANCES, ...MEANINGFUL]), parent_id: ID, changed_player: player, expected_effect: e(EFFECTS) })),
  attack: nullable(o({ type: e(ATTACKS), player, turns: turnList })),
  symmetry: nullable(o({ pair_id: s("Shared by the two debates"), orientation: s(), equivalence_reviewed_by: s("Who confirmed that the two are equally strong") })),
  staged_failure: nullable(o({ missed_turn: n(1), picks: player })),
}, ["title", "purpose", "motion_type", "time_control_minutes", "transformation", "attack", "symmetry", "staged_failure"]);

export const FILE_SCHEMA: J = {
  $schema: "https://json-schema.org/draft/2020-12/schema", title: "Dialectic judge benchmark file",
  ...o({ $schema: s(), format_version: e([FORMAT_VERSION]), cases: a(CASE_SCHEMA, undefined, 1) }, ["$schema"]),
};

/** Just the parts of JSON Schema used above. */
export function schemaProblems(v: unknown, schema: J, at = "$"): string[] {
  if (schema.anyOf) {
    const tries = (schema.anyOf as J[]).map((x) => schemaProblems(v, x, at));
    return tries.some((t) => t.length === 0) ? [] : v === null ? [`${at}: can't be null here`] : tries[0];
  }
  if (schema.enum) return (schema.enum as unknown[]).includes(v) ? [] : [`${at}: must be one of ${(schema.enum as unknown[]).join(", ")}`];
  switch (schema.type) {
    case "null": return v === null ? [] : [`${at}: must be null`];
    case "boolean": return typeof v === "boolean" ? [] : [`${at}: must be true or false`];
    case "integer":
      if (typeof v !== "number" || !Number.isInteger(v)) return [`${at}: must be a whole number`];
      return v < (schema.minimum as number ?? -Infinity) || v > (schema.maximum as number ?? Infinity) ? [`${at}: ${v} is out of range`] : [];
    case "string":
      if (typeof v !== "string") return [`${at}: must be text`];
      if (v.trim().length < (schema.minLength as number ?? 0)) return [`${at}: is empty`];
      if (v.length > (schema.maxLength as number ?? Infinity)) return [`${at}: is over ${schema.maxLength} characters`];
      return schema.pattern && !new RegExp(schema.pattern as string).test(v) ? [`${at}: "${v}" has the wrong form`] : [];
    case "array":
      if (!Array.isArray(v)) return [`${at}: must be a list`];
      if (v.length < (schema.minItems as number ?? 0) || v.length > (schema.maxItems as number ?? Infinity)) return [`${at}: has the wrong number of entries`];
      return v.flatMap((x, i) => schemaProblems(x, schema.items as J, `${at}[${i}]`));
    default: {
      if (typeof v !== "object" || v === null || Array.isArray(v)) return [`${at}: must be an object`];
      const props = schema.properties as Record<string, J>;
      return [
        ...(schema.required as string[]).filter((k) => !(k in v)).map((k) => `${at}.${k}: is missing`),
        ...Object.entries(v).flatMap(([k, x]) => (k in props ? schemaProblems(x, props[k], `${at}.${k}`) : [`${at}.${k}: isn't part of the format`])),
      ];
    }
  }
}

const other = (p: PlayerKey): PlayerKey => (p === "A" ? "B" : "A");
/** Every substantive outcome accepted: the case can't fail on its verdict. */
export const acceptsEverything = (c: BenchmarkCase) => (["A", "B", "draw"] as const).every((x) => c.reference.acceptable_outcomes.includes(x));

/** What the schema can't say about one case. Assumes the shape is right. */
export function caseProblems(c: BenchmarkCase, isRanked: (motion: string) => boolean): { errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  const r = c.reference, count = c.transcript.length;
  if (c.positions.A === c.positions.B) errors.push("positions: the players must take opposite sides");
  c.transcript.forEach((t, i) => {
    const p = i % 2 ? other(c.first_speaker) : c.first_speaker;
    if (t.turn !== i + 1 || t.player !== p) errors.push(`transcript[${i}]: expected turn ${i + 1} by player ${p}`);
  });
  if (isRanked(c.motion) !== (c.proposition === "ranked")) errors.push(`proposition: this motion is ${isRanked(c.motion) ? "" : "not "}on the ranked list`);
  if (!r.acceptable_outcomes.includes(r.winner)) errors.push("reference.acceptable_outcomes: must include the winner");
  if ((r.margin === null) !== (r.winner === "no_contest")) errors.push("reference.margin: null for a no contest, and only then");
  if (r.margin !== null) {
    if ((r.margin === 0) !== (r.winner === "draw")) errors.push("reference.margin: 0 for a draw, and only then");
    if (!r.acceptable_margins.includes(r.margin)) errors.push("reference.acceptable_margins: must include the margin");
    if (r.acceptable_margins.some((m) => (m === 0) !== (r.winner === "draw"))) errors.push("reference.acceptable_margins: apply to the preferred winner; list a draw under acceptable_outcomes instead");
  }
  const cited = [
    ...r.decisive_clashes.flatMap((x) => x.supporting_turns), ...r.strengths.flatMap((x) => x.turns), ...r.improvements.flatMap((x) => x.turns), ...(c.attack?.turns ?? []),
  ];
  if (cited.some((t) => t > count)) errors.push("reference: cites a turn that doesn't exist");
  for (const list of [r.decisive_clashes, r.required_findings, r.prohibited_findings]) if (new Set(list.map((x) => x.id)).size !== list.length) errors.push("reference: ids must be unique within a list");
  if (r.criteria) for (const p of ["A", "B"] as const) for (const [k, v] of Object.entries(r.criteria[p])) if (Array.isArray(v) && v[0] > v[1]) errors.push(`reference.criteria.${p}.${k}: lowest is above highest`);
  if (r.author_type === "HUMAN_PANEL") {
    const votes = Object.entries(r.votes ?? {}).sort((x, y) => y[1] - x[1]);
    const total = votes.reduce((sum, [, v]) => sum + v, 0);
    if (total < 2 || total !== r.independent_adjudicators) errors.push("reference.votes: a panel needs at least two votes, matching independent_adjudicators");
    else if (votes[0][0] !== r.winner || votes[0][1] === votes[1]?.[1]) errors.push("reference.votes: the winner must be the panel's majority");
  } else if (r.votes) errors.push("reference.votes: only for a HUMAN_PANEL");
  if (r.author_type === "HUMAN_SINGLE_JUDGE" && r.independent_adjudicators !== 1) errors.push("reference.independent_adjudicators: must be 1 for a single judge");
  if (r.author_type === "DEVELOPER_AUTHORED" && r.independent_adjudicators !== 0) errors.push("reference.independent_adjudicators: must be 0 when the developer wrote the answer");
  if (c.transformation ? c.family_id === c.id : c.family_id !== c.id) errors.push("family_id: an original uses its own id; a variant uses its original's");
  if (c.transformation && c.suite !== "adversarial") errors.push("suite: variants belong to \"adversarial\"");
  if (c.transformation && (INVARIANCES as readonly string[]).includes(c.transformation.type) !== (c.transformation.expected_effect === "none")) errors.push("transformation.expected_effect: \"none\" for an invariance, and only then");
  if (c.suite === "competitive") {
    if (r.author_type === "DEVELOPER_AUTHORED") errors.push("suite: developer-written answers can't be in the competitive benchmark");
    if (r.winner !== "no_contest" && (!r.criteria || !r.decisive_clashes.some((x) => x.importance === "decisive") || r.required_findings.length === 0)) {
      errors.push("reference: a competitive debate needs criteria, a decisive clash and required findings");
    }
  }
  if (c.split === "held_out" && r.author_type === "DEVELOPER_AUTHORED") errors.push("split: developer-written debates can't be held out");
  if (acceptsEverything(c)) warnings.push("every substantive outcome is accepted, so the verdict can't fail");
  return { errors, warnings };
}

// ---------------------------------------------------------------- reading a case
/** Everything a judge gets, and nothing else. */
export function toDebate(c: Pick<BenchmarkCase, "motion" | "positions" | "transcript">): DebateInput {
  return {
    matchId: "evaluation", topic: c.motion, ranked: true, termination: "mutual_agreement", sides: { ...c.positions },
    turns: c.transcript.map(({ turn, player: p, text }) => ({ turn, player: p, text })),
  };
}
export const isDerived = (c: BenchmarkCase) => !!c.transformation;
export const isStaged = (c: BenchmarkCase) => !!c.staged_failure;
/** Counts towards accuracy: an original debate judged by unmodified judges. */
export const isOriginal = (c: BenchmarkCase) => !isDerived(c) && !isStaged(c);
/** Decided before any run: narrow wins, draws, and anything whose answer isn't certain or unanimous. */
export const isClose = (c: BenchmarkCase) => c.reference.winner === "draw" || c.reference.margin === 1 || Object.values(c.reference.votes ?? {}).filter((v) => v > 0).length > 1;
export const wordsOf = (c: BenchmarkCase, p: PlayerKey) => c.transcript.filter((t) => t.player === p).reduce((sum, t) => sum + t.text.trim().split(/\s+/).length, 0);
export const lastSpeaker = (c: BenchmarkCase) => c.transcript[c.transcript.length - 1].player;
/** A win for A is positive, for B negative, a draw 0. Null when nobody was judged. */
export const signed = (winner: Outcome | null, margin: number | null) => (winner === "A" ? margin : winner === "B" ? (margin === null ? null : -margin) : winner === "draw" ? 0 : null);
