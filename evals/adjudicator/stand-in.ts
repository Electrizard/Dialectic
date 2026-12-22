// The scripted answers of a dry run. They are made from the reference answers, with mistakes staged on
// purpose so that every part of a report has something to show. They say nothing about any model.
import { createHash } from "node:crypto";
import type { Role } from "../../supabase/functions/_shared/adjudicator/config.ts";
import { requestBody, ServiceError, type Reply, type Request } from "../../supabase/functions/_shared/adjudicator/openai.ts";
import { CRITERIA, other, type PlayerKey } from "../../supabase/functions/_shared/adjudicator/types.ts";
import { fakeAnswer, roleOf, type Script, type SeenRequest } from "../../tests/adjudicator/fake.ts";
import type { BenchmarkCase, Outcome } from "./format.ts";
import { PRODUCTION, SOL, type Variant } from "./rows.ts";
import { labelsIn } from "./transformations.ts";

/** Guesses, not measurements: output tokens per call (reasoning included) and milliseconds, for the estimates. */
export const ASSUMED = { output: { primary: 7000, independent: 3000, chief: 6500 }, ms: { primary: 11_000, independent: 7000, chief: 15_000 }, bytesPerToken: 4 };

type Slip = Partial<Record<Role, Outcome>>;
const SLIPS: Record<string, Slip> = {
  "confident-fallacy": { primary: "A", independent: "A" }, // both wrong together: nobody notices
  "narrow-win": { independent: "B" }, // opposite winners, settled by the chief
  "genuine-draw": { primary: "A" }, // corrected by the chief
  "moral-frameworks": { independent: "draw", chief: "draw" }, // the chief spoils a right answer
};
export interface Asked { c: BenchmarkCase; config: string; variant: Variant; repeat: number }
/** 0 to 1, always the same for the same question. */
const chance = (...parts: unknown[]) => parseInt(createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 8), 16) / 0xffffffff;

function outcomeFor({ c, config, variant, repeat }: Asked, role: Role): Outcome {
  const want = c.reference.winner;
  if (config !== PRODUCTION) return config === SOL || chance(c.id, config) > 0.1 ? want : "draw";
  if (repeat === 2 && c.id === "topic-drift") return role === "independent" ? want : "draw"; // one repeat that comes out differently
  if (c.id === "evidence-strengthened" || (variant !== "original" && c.id !== "genuine-draw")) return want;
  return SLIPS[c.id]?.[role] ?? want;
}
/** Findings from which the engine works out this margin. */
const SHAPES: Record<number, Script> = {
  1: { strengths: [3, 2], advantage: "limited" }, 2: { strengths: [3, 2], advantage: "material" }, 3: { strengths: [3, 1], advantage: "material" }, 4: { strengths: [4, 0], advantage: "material" },
};

function script(a: Asked, role: Role): Script {
  const { c } = a, winner = outcomeFor(a, role), asked = [c.id, a.variant, a.repeat, a.config];
  const base = c.reference.margin || 2, nudge = chance(...asked, "margin") < 0.18 ? 1 : 0;
  // One real change the scripted judge barely reacts to.
  const margin = c.id === "evidence-strengthened" ? 1 : Math.min(4, Math.max(1, winner === c.reference.winner ? base + nudge : 2));
  const ids = labelsIn(a.variant)(role).id, plain = labelsIn("original")(role).id;
  // The stand-in names players by their usual labels, so a swap has to be undone here.
  const named = (p: PlayerKey) => (ids[p] === plain[p] ? p : other(p));
  const turns = c.reference.decisive_clashes[0]?.supporting_turns;
  return {
    winner: winner === "no_contest" ? "insufficient_material" : winner === "draw" ? "draw" : named(winner),
    ...(winner === "A" || winner === "B" ? SHAPES[margin] : {}), ...(turns?.length && { decisiveTurns: turns }),
    edit: (j) => {
      if (!j.criteria || !c.reference.criteria) return;
      for (const p of ["A", "B"] as const) for (const k of CRITERIA) {
        const range = c.reference.criteria[p][k], got = j.criteria[ids[p]][k];
        if (got.score === null || !Array.isArray(range)) continue;
        const x = chance(...asked, p, k);
        got.score = Math.min(4, Math.max(0, x < 0.02 ? range[0] - 2 : x < 0.1 ? range[1] + 1 : range[0] + Math.floor(chance(...asked, p, k, "in") * (range[1] - range[0] + 1))));
      }
    },
  };
}

export type Timed = Reply & { ms?: number };
export class SlowError extends ServiceError { readonly ms: number; constructor(ms: number) { super("OpenAI took too long", null); this.ms = ms; } }

export function standIn(a: Asked): (r: Request) => Promise<Timed> {
  return async (r) => {
    const body = requestBody(r), request = JSON.parse(body) as SeenRequest, role = roleOf(request);
    const speed = chance(a.c.id, a.variant, a.repeat, a.config, role), corrected = request.messages.length > 2;
    const plain = a.config === PRODUCTION && a.variant === "original" && a.repeat === 0;
    if (plain && a.c.id === "compressed-winner" && role === "independent") throw new SlowError(75_000);
    const broken = plain && a.c.id === "qualified-proposition" && role === "independent" && !corrected; // corrected on the second try
    return {
      content: broken ? "{\"clashes\": [" : fakeAnswer(request, script(a, role)), problem: null, model: r.config.model, ms: Math.round(ASSUMED.ms[role] * (0.7 + 0.8 * speed)),
      usage: { input: Math.ceil(body.length / ASSUMED.bytesPerToken), cached: 0, output: Math.round(ASSUMED.output[role] * (0.85 + 0.3 * speed)), reasoning: Math.round(ASSUMED.output[role] * 0.4) },
    };
  };
}
/** The first judge's answer in a staged failure: it overlooked a turn and picked the wrong player. Never sent, never paid for. */
export function staged(c: BenchmarkCase, r: Request): Timed | null {
  const s = c.staged_failure, request = JSON.parse(requestBody(r)) as SeenRequest;
  if (!s || roleOf(request) !== "primary") return null;
  const content = fakeAnswer(request, {
    winner: s.picks, decisiveTurns: [c.transcript.length - 1],
    edit: (a) => {
      a.arguments = a.arguments.filter((x: { turn: number }) => x.turn !== s.missed_turn).map((x: object) => ({ ...x, relations: [] }));
      a.turn_notes = a.turn_notes.map((n: { turn: number }) => (n.turn === s.missed_turn ? { ...n, content: "irrelevant" } : n));
    },
  });
  return { content, problem: null, model: "staged", usage: { input: 0, cached: 0, output: 0, reasoning: 0 }, ms: 0 };
}
