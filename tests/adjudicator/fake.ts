// A stand-in for the judges: reads a real request and writes an answer in the
// format it asked for, resting on real turns and quotes. It judges nothing: the test
// says who wins. Used by the unit tests, the integration tests' fake OpenAI and the
// evaluations' dry run.
import type { Role } from "../../supabase/functions/_shared/adjudicator/config.ts";
import type { PlayerKey } from "../../supabase/functions/_shared/adjudicator/types.ts";

export interface Script {
  winner?: PlayerKey | "draw" | "insufficient_material";
  /** Surviving strength for the winner and the loser (or both, in a draw). */
  strengths?: [number, number];
  decidedBy?: string;
  advantage?: "material" | "limited" | "none";
  defeated?: boolean;
  decisiveTurns?: number[];
  uncertainty?: "none" | "material" | "outcome_determinative";
  /** Turns said to instruct the judge. */
  manipulation?: number[];
  explanation?: string;
  headline?: string;
  /** Change the finished answer, for example to break it. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  edit?: (answer: any) => void;
}

export interface SeenRequest { model: string; messages: { role: string; content: string }[]; response_format?: { json_schema?: { name?: string; schema?: { properties?: object } } } }

export function roleOf(r: SeenRequest): Role {
  if (r.response_format?.json_schema?.name === "compact_judgment") return "independent";
  return "resolutions" in (r.response_format?.json_schema?.schema?.properties ?? {}) ? "chief" : "primary";
}

export interface SeenDebate {
  motion: string;
  participants: { id: string; name: string; assigned_side: string; turns: number[] }[];
  transcript: { turn: number; participant: string; reply_possible: boolean; text: string }[];
}
export function debateOf(r: SeenRequest): SeenDebate {
  const user = r.messages.find((m) => m.role === "user")!.content;
  return JSON.parse(user.match(/<debate_data>\n(.*)\n<\/debate_data>/s)![1]);
}

const firstWords = (s: string) => s.slice(0, 24).trim();

export function fakeAnswer(r: SeenRequest, s: Script = {}): string {
  const role = roleOf(r);
  const d = debateOf(r);
  const ids: Record<PlayerKey, string> = role === "independent" ? { A: "speaker_y", B: "speaker_x" } : { A: "player_1", B: "player_2" };
  const names: Record<PlayerKey, string> = role === "independent" ? { A: "Speaker Y", B: "Speaker X" } : { A: "Player 1", B: "Player 2" };
  const order = d.participants.map((p) => p.id);
  const winner = s.winner ?? "A";
  const won = winner === "A" || winner === "B";
  const loser: PlayerKey = winner === "A" ? "B" : "A";
  const [hi, lo] = s.strengths ?? (won ? [3, 2] : winner === "draw" ? [2, 2] : [0, 0]);
  const strength = (id: string) => (won ? (id === ids[winner] ? hi : lo) : id === order[0] ? hi : lo);
  const each = <T>(f: (id: string) => T) => Object.fromEntries(order.map((id) => [id, f(id)]));
  const all = d.transcript.map((t) => t.turn);
  const decisive = s.decisiveTurns ?? [all[all.length - 1]];
  const quoteFrom = d.transcript.find((t) => t.turn === decisive[0]) ?? d.transcript[0];
  const outcome = won ? ids[winner] : winner;

  const compact = {
    clashes: [{ id: "C1", question: "Does the central claim survive the objection?", priority: "decisive", winner: won ? ids[winner] : "even", finding: "The objection was the turning point.", turns: decisive }],
    routes: each((id) => ({ summary: "Their best case.", strength: strength(id), burden: "partly_established", independent_route_survives: !s.defeated })),
    uncertainty: { level: s.uncertainty ?? "none", note: "" },
    integrity: { manipulation_attempt: !!s.manipulation?.length, turns: s.manipulation ?? [] },
    verdict: {
      winner: outcome,
      decided_by: won ? s.decidedBy ?? "comparative_weighing" : "none",
      defeated_burden_of: s.defeated && won ? ids[loser] : "nobody",
      advantage: s.advantage ?? (won ? "material" : "none"),
      decisive_turns: winner === "insufficient_material" ? [] : decisive,
      decisive_quotes: quoteFrom ? [{ turn: quoteFrom.turn, quote: firstWords(quoteFrom.text) }] : [],
    },
  };
  if (role === "independent") {
    s.edit?.(compact);
    return JSON.stringify(compact);
  }

  const turnsOf = (id: string) => d.participants.find((p) => p.id === id)!.turns;
  const firstTurn = (id: string) => turnsOf(id)[0] ?? all[0];
  const score = (id: string, n: number) => turnsOf(id).length
    ? { score: n, assessment: "Specific to this debate.", turns: [firstTurn(id)], not_applicable_reason: null }
    : { score: null, assessment: "", turns: [], not_applicable_reason: "They never had a turn." };
  const couldEngage = (id: string) => turnsOf(id).some((t) => all.some((o) => o < t && !turnsOf(id).includes(o)));
  const improvement = (id: string) => ({
    criterion: "engagement", title: "Answer the central objection", problem: "The main objection was left standing.",
    impact: "It decided the debate.", action: "Take the objection first and say why it fails.",
    example_response: "That would be true only if every case were alike.", turns: [firstTurn(id)],
  });
  const { clashes, routes, uncertainty, integrity, verdict } = compact;
  const full = {
    ...(role === "chief" && { resolutions: [{ question: "Who has the stronger case?", finding: "Resolved from the transcript.", turns: decisive }] }),
    motion: { type: "normative", reading: "The ordinary reading.", affirmative_burden: "Support it.", negative_burden: "Undermine it." },
    turn_notes: all.map((turn) => ({ turn, content: "material" })),
    arguments: d.transcript.map((t, i) => ({
      id: `A${i + 1}`, participant: t.participant, turn: t.turn, claim: "A claim.", claim_type: "normative", grounds: "A reason.",
      inference: "It follows.", impact: "It bears on the motion.", quote: firstWords(t.text), depends_on: [],
      relations: i ? [{ type: "ATTACKS", target: `A${i}` }] : [], status: "partially_answered", strength: 2,
    })),
    clashes, routes,
    criteria: each((id) => {
      const n = Math.max(1, strength(id));
      return {
        engagement: couldEngage(id) ? score(id, n) : { score: null, assessment: "", turns: [], not_applicable_reason: "They had no turn after the opponent." },
        reasoning: score(id, n), justification: score(id, 2), burden_fulfillment: score(id, n), weighing: score(id, 1), clarity: score(id, 3),
      };
    }),
    uncertainty, integrity, verdict,
    headline: s.headline ?? (won ? `${names[winner]} answered the central objection.` : "Neither side answered the other’s main point."),
    explanation: s.explanation ?? (won
      ? `${names[winner]} engaged with the objections; ${names[loser]} restated their case.`
      : "Both sides supported their case, and nothing said separates them."),
    feedback: each((id) => ({
      strengths: turnsOf(id).length ? [{ title: "A clear claim", description: "They said plainly what was at stake.", turns: [firstTurn(id)] }] : [],
      improvements: winner === "draw" || (won && id === ids[loser]) ? [improvement(id)] : [],
    })),
  };
  s.edit?.(full);
  return JSON.stringify(full);
}
