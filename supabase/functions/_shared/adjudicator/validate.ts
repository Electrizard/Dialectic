// Stage 8's checks, run on every judge's answer before it can count.
//
// Three outcomes for anything wrong: harmless slips are repaired by code (a quote
// with a curly apostrophe, a bad extra turn number); real faults become problems,
// sent back once for correction; what is still wrong after that can't be used.
import { check, compactSchema, fullSchema } from "./schemas.ts";
import { couldEngage, idsOf, type Labels } from "./prepare.ts";
import {
  CRITERIA, PLAYERS, other, type Clash, type CompactJudgment, type DebateInput, type FullJudgment, type Outcome, type PlayerKey,
} from "./types.ts";

export type Checked<T> = { ok: true; value: T } | { ok: false; problems: string[] };

// ---------------------------------------------------------------- quotes

const fold = (c: string): string => {
  if (/[\u2018\u2019\u201A\u2032`]/.test(c)) return "'";
  if (/[\u201C\u201D\u201E\u2033]/.test(c)) return '"';
  if (/[\u2010-\u2015\u2212]/.test(c)) return "-";
  return c.toLowerCase();
};
/** Lowercase, plain quotes and dashes, single spaces; `at` maps each character back to the original. */
function folded(text: string): { s: string; at: number[] } {
  let s = "";
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (/\s/.test(text[i])) {
      if (s.endsWith(" ")) continue;
      s += " ";
      at.push(i);
      continue;
    }
    for (const c of fold(text[i])) { s += c; at.push(i); }
  }
  return { s, at };
}

/** The exact words of `text` that `quote` refers to, or null if they aren't there. */
export function exactQuote(text: string, quote: string): string | null {
  const q = quote.trim();
  if (q !== "" && text.includes(q)) return q;
  const wanted = folded(q.replace(/^["'\u2018\u201C.\u2026\s]+|["'\u2019\u201D\u2026\s]+$|\.{3}$/g, "")).s.trim();
  if (wanted.length < 3) return null;
  const { s, at } = folded(text);
  const i = s.indexOf(wanted);
  return i < 0 ? null : text.slice(at[i], at[i + wanted.length - 1] + 1);
}

/** Text a player will read: no control characters, sane length, and no quotation marks around words nobody wrote. */
export function cleanProse(text: string, d: DebateInput, max = 1500): string {
  // deno-lint-ignore no-control-regex
  const plain = text.replace(/[\u0000-\u0008\u000B-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "").trim().slice(0, max); // eslint-disable-line no-control-regex
  return plain.replace(/["\u201C]([^"\u201C\u201D]+)["\u201D]/g, (_all, inner: string) => {
    const body = inner.replace(/[.,;:!?]+$/, "");
    const tail = inner.slice(body.length);
    for (const source of [...d.turns.map((t) => t.text), d.topic]) {
      const found = exactQuote(source, body);
      if (found) return `\u201C${found}\u201D${tail}`;
    }
    return inner; // a paraphrase: keep the words, drop the marks
  });
}

// ---------------------------------------------------------------- shared parts

// deno-lint-ignore no-explicit-any
type Raw = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- shape already checked against the schema

class Checker {
  problems: string[] = [];
  private turnOf: Map<number, { player: PlayerKey; text: string }>;
  private keyOf: Map<string, PlayerKey>;
  readonly d: DebateInput;
  readonly labels: Labels;
  constructor(d: DebateInput, labels: Labels) {
    this.d = d;
    this.labels = labels;
    this.turnOf = new Map(d.turns.map((t) => [t.turn, t]));
    this.keyOf = new Map(PLAYERS.map((p) => [labels.id[p], p]));
  }
  player(id: string): PlayerKey | null { return this.keyOf.get(id) ?? null; }
  turn(n: number) { return this.turnOf.get(n); }
  prose(s: string, max?: number) { return cleanProse(s, this.d, max); }
  turns(list: number[], where: string, required: boolean): number[] {
    const good = [...new Set(list)].filter((n) => this.turnOf.has(n)).sort((a, b) => a - b);
    if (required && good.length === 0) this.problems.push(`${where}: cite at least one turn that exists`);
    return good;
  }
  quote(turn: number, quote: string, where: string): string {
    const t = this.turnOf.get(turn);
    if (!t) { this.problems.push(`${where}: turn ${turn} does not exist`); return ""; }
    const exact = exactQuote(t.text, quote);
    if (exact === null) this.problems.push(`${where}: the quote is not in turn ${turn}; copy a short phrase exactly`);
    return exact ?? "";
  }

  compact(raw: Raw): CompactJudgment {
    const clashes: Clash[] = raw.clashes.map((c: Raw, i: number) => ({
      id: `C${i + 1}`,
      question: this.prose(c.question),
      priority: c.priority,
      winner: this.player(c.winner),
      finding: this.prose(c.finding),
      turns: this.turns(c.turns, `clashes[${i}].turns`, true),
    }));
    const byPlayer = <T>(o: Raw, f: (x: Raw, p: PlayerKey) => T) =>
      Object.fromEntries(PLAYERS.map((p) => [p, f(o[this.labels.id[p]], p)])) as Record<PlayerKey, T>;
    const routes = byPlayer(raw.routes, (r) => ({ ...r, summary: this.prose(r.summary) }));
    const v = raw.verdict;
    const winner: Outcome = this.player(v.winner) ?? v.winner;
    const verdict: CompactJudgment["verdict"] = {
      winner,
      decided_by: v.decided_by,
      defeated_burden_of: this.player(v.defeated_burden_of),
      advantage: v.advantage,
      decisive_turns: this.turns(v.decisive_turns, "verdict.decisive_turns", winner !== "insufficient_material"),
      decisive_quotes: v.decisive_quotes.slice(0, 3).map((q: Raw, i: number) => ({
        turn: q.turn, quote: this.quote(q.turn, q.quote, `verdict.decisive_quotes[${i}]`),
      })),
    };
    const integrityTurns = this.turns(raw.integrity.turns, "integrity.turns", false);
    this.consistency(verdict, routes, clashes);
    return {
      clashes, routes, verdict,
      uncertainty: { level: raw.uncertainty.level, note: this.prose(raw.uncertainty.note) },
      integrity: { manipulation_attempt: raw.integrity.manipulation_attempt, turns: integrityTurns },
    };
  }

  /** The verdict must follow from the judge's own findings. */
  private consistency(v: CompactJudgment["verdict"], routes: CompactJudgment["routes"], clashes: Clash[]) {
    const credible = PLAYERS.filter((p) => routes[p].strength >= 2);
    if (v.winner === "A" || v.winner === "B") {
      const w = v.winner, l = other(w), name = this.labels.name;
      if (credible.length === 1 && credible[0] !== w) {
        this.problems.push(`verdict: only ${name[l]} has a credible route (strength 2 or more), yet ${name[w]} is the winner`);
      }
      if (v.defeated_burden_of === w) {
        this.problems.push(`verdict: ${name[w]}'s indispensable burden is marked defeated, yet they are the winner`);
      }
      if (v.decided_by === "none") this.problems.push("verdict.decided_by: say which test decided it");
      const decisive = clashes.filter((c) => c.priority === "decisive" && c.winner);
      if (decisive.length > 0 && decisive.every((c) => c.winner === l)) {
        this.problems.push(`verdict: ${name[l]} won every decisive clash, yet ${name[w]} is the winner`);
      }
      if (v.advantage === "none") v.advantage = "limited";
    } else {
      if (v.winner === "draw" && credible.length === 1) {
        this.problems.push("verdict: exactly one participant has a credible route, which is not a draw");
      }
      if (v.winner === "insufficient_material" && credible.length > 0) {
        this.problems.push("verdict: a participant has a credible route, so there is enough material to judge");
      }
      v.decided_by = "none";
      v.defeated_burden_of = null;
      v.advantage = "none";
    }
  }

  full(raw: Raw): FullJudgment {
    const base = this.compact(raw);
    const seen = new Set<number>(raw.turn_notes.map((n: Raw) => n.turn));
    const missing = this.d.turns.filter((t) => !seen.has(t.turn)).map((t) => t.turn);
    if (missing.length) this.problems.push(`turn_notes: no entry for turn ${missing.join(", ")}; read every turn`);

    const ids = new Set<string>(raw.arguments.map((a: Raw) => a.id));
    if (ids.size !== raw.arguments.length) this.problems.push("arguments: ids must be unique");
    const args: FullJudgment["arguments"] = raw.arguments.map((a: Raw, i: number) => {
      const player = this.player(a.participant)!;
      const t = this.turn(a.turn);
      if (t && t.player !== player) this.problems.push(`arguments[${i}]: turn ${a.turn} was not written by ${this.labels.name[player]}`);
      const { participant: _p, ...rest } = a;
      return {
        ...rest, player,
        claim: this.prose(a.claim), grounds: this.prose(a.grounds), inference: this.prose(a.inference), impact: this.prose(a.impact),
        quote: this.quote(a.turn, a.quote, `arguments[${i}].quote`),
        depends_on: a.depends_on.slice(0, 8),
        relations: a.relations.filter((r: Raw) => ids.has(r.target) && r.target !== a.id),
      };
    });
    const sufficient = base.verdict.winner !== "insufficient_material";
    if (sufficient && args.length === 0) this.problems.push("arguments: list the arguments the verdict rests on");

    const criteria = Object.fromEntries(PLAYERS.map((p) => {
      const mine = raw.criteria[this.labels.id[p]];
      return [p, Object.fromEntries(CRITERIA.map((c) => {
        const x = mine[c], where = `criteria.${this.labels.id[p]}.${c}`;
        const reason = x.not_applicable_reason?.trim() || null;
        if (x.score === null) {
          if (!reason) this.problems.push(`${where}: a null score needs not_applicable_reason`);
          if (c === "engagement" && couldEngage(this.d, p)) this.problems.push(`${where}: they had a turn after the opponent, so give a score`);
          if (c === "clarity" && this.d.turns.some((t) => t.player === p)) this.problems.push(`${where}: they wrote something, so give a score`);
        }
        return [c, {
          score: x.score,
          assessment: this.prose(x.assessment),
          turns: this.turns(x.turns, `${where}.turns`, x.score !== null && x.score > 0),
          not_applicable_reason: x.score === null && reason ? this.prose(reason) : null,
        }];
      }))];
    })) as FullJudgment["criteria"];

    const feedback = Object.fromEntries(PLAYERS.map((p) => {
      const f = raw.feedback[this.labels.id[p]];
      const who = this.labels.name[p];
      const w = base.verdict.winner;
      const needsAdvice = w === "draw" || w === other(p);
      if (needsAdvice && f.improvements.length === 0) this.problems.push(`feedback: ${who} needs at least one specific improvement`);
      return [p, {
        strengths: f.strengths.slice(0, 2).map((s: Raw, i: number) => ({
          title: this.prose(s.title, 120), description: this.prose(s.description), turns: this.turns(s.turns, `feedback strengths[${i}] for ${who}`, true),
        })),
        improvements: (needsAdvice ? f.improvements : []).slice(0, 3).map((x: Raw) => ({
          criterion: x.criterion, title: this.prose(x.title, 120), problem: this.prose(x.problem), impact: this.prose(x.impact),
          action: this.prose(x.action), example_response: x.example_response?.trim() ? this.prose(x.example_response, 600) : null,
          turns: this.turns(x.turns, "", false),
        })),
      }];
    })) as FullJudgment["feedback"];

    const headline = this.prose(raw.headline, 300), explanation = this.prose(raw.explanation);
    if (!headline || !explanation) this.problems.push("headline and explanation: both are needed");
    // The words must name the same winner as the verdict.
    const declared = [...`${headline} ${explanation}`.matchAll(/\b((?:Player|Speaker) \w+) (?:wins|won|prevails|prevailed)\b(?! (?:on|the point|that|this|several|some|a |minor|most))/g)].map((x) => x[1]);
    const w = base.verdict.winner;
    if (declared.some((n) => (w === "A" || w === "B") ? n !== this.labels.name[w] : true)) {
      this.problems.push("explanation: it names a different winner than the verdict");
    }
    const m = raw.motion;
    return {
      ...base, criteria, feedback, headline, explanation, arguments: args,
      turn_notes: raw.turn_notes.filter((n: Raw) => this.turn(n.turn)),
      motion: { type: m.type, reading: this.prose(m.reading), affirmative_burden: this.prose(m.affirmative_burden), negative_burden: this.prose(m.negative_burden) },
    };
  }
}

function run<T>(content: string, schema: Parameters<typeof check>[1], build: (raw: Raw) => T, c: Checker): Checked<T> {
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    return { ok: false, problems: ["The answer was not valid JSON"] };
  }
  const shape = check(raw, schema);
  if (shape.length) return { ok: false, problems: shape };
  const value = build(raw);
  return c.problems.length ? { ok: false, problems: c.problems } : { ok: true, value };
}

export function readCompact(content: string, d: DebateInput, labels: Labels): Checked<CompactJudgment> {
  const c = new Checker(d, labels);
  return run(content, compactSchema(idsOf(labels)), (raw) => c.compact(raw), c);
}
export function readFull(content: string, d: DebateInput, labels: Labels, chief = false): Checked<FullJudgment> {
  const c = new Checker(d, labels);
  return run(content, fullSchema(idsOf(labels), chief), (raw) => c.full(raw), c);
}
