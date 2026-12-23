// Stage 8's checks, run on every judge's answer before it can count.
//
// Three outcomes for anything wrong: harmless slips are repaired by code (a quote
// with a curly apostrophe, a bad extra turn number); real faults become problems,
// sent back once for correction; what is still wrong after that can't be used.
// A fourth, `revise`, is for unfairness that removing words can't put right, such as a low score
// that rests on it: worth one more look, but the answer stays usable if that look never comes.
import { check, compactSchema, fullSchema } from "./schemas.ts";
import { EXAMPLE_MAX, exampleFault, sameExample } from "./coaching.ts";
import { motionFor } from "./motions.ts";
import { couldEngage, idsOf, type Labels, replyPossible, unanswerableBy } from "./prepare.ts";
import { neutral, speaksOfGender } from "./pronouns.ts";
import {
  CRITERIA, PLAYERS, other, type ArgumentRecord, type Clash, type CompactJudgment, type DebateInput, type FullJudgment, type Outcome, type PlayerKey,
} from "./types.ts";

/** `notes`: what was repaired, or looks odd but wasn't worth another answer. Kept with the call, for audits. */
export type Checked<T> = { ok: true; value: T; notes: string[]; revise: string[] } | { ok: false; problems: string[] };

/** Marks a doubt the judge was asked about once, or that its last answer still has. */
export const ASKED_AGAIN = "fairness: ";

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

/** A judge's own words for a priority that was stated, not argued. */
const UNJUSTIFIED = /\b(only|merely|simply|just) (asserts?|asserted|states?|stated|claims?|claimed)\b|\bwithout (explaining|justifying|arguing|saying|giving a reason)\b|\b(did|does) not (explain|justify|argue|say) why\b|\bbare assertion\b/i;

// deno-lint-ignore no-explicit-any
type Raw = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- shape already checked against the schema

class Checker {
  problems: string[] = [];
  notes: string[] = [];
  revise: string[] = [];
  private gendered: boolean;
  private turnOf: Map<number, { player: PlayerKey; text: string }>;
  private keyOf: Map<string, PlayerKey>;
  readonly d: DebateInput;
  readonly labels: Labels;
  constructor(d: DebateInput, labels: Labels) {
    this.d = d;
    this.labels = labels;
    this.gendered = speaksOfGender(d);
    this.turnOf = new Map(d.turns.map((t) => [t.turn, t]));
    this.keyOf = new Map(PLAYERS.map((p) => [labels.id[p], p]));
  }
  player(id: string): PlayerKey | null { return this.keyOf.get(id) ?? null; }
  turn(n: number) { return this.turnOf.get(n); }
  /** Clean text for players, naming nobody by gender. `about`: the one player it describes, if it is one. */
  prose(s: string, max?: number, about?: PlayerKey) {
    const said = cleanProse(s, this.d, max), fair = neutral(said, about ? this.labels.name[about] : null, this.gendered);
    if (fair.text !== said) this.notes.push("wording: a gendered pronoun for a player was made neutral");
    if (fair.left) this.askAgain('A participant is called "he" or "she". Use their name or "they" throughout');
    return fair.text;
  }
  private askAgain(why: string) { if (!this.revise.includes(why)) this.revise.push(why); }
  /** Whether `p` can fairly be said to have left an argument unmet: it is the opponent's, and `p` had a turn after it. */
  private missable(p: PlayerKey, id: string, args: ArgumentRecord[]): "yes" | "too_late" | "no" {
    const a = args.find((x) => x.id === id);
    if (!a || a.player === p) return "no";
    return unanswerableBy(this.d, p).includes(a.turn) ? "too_late" : "yes";
  }
  private blamedForSilence(p: PlayerKey, id: string, args: ArgumentRecord[], where: string) {
    this.askAgain(`${where}: it rests on ${this.labels.name[p]} not meeting ${id}, from turn ${args.find((x) => x.id === id)!.turn}, which they had no turn left to answer. Weigh what ${id} says on its merits, but judge them on the turns they had`);
  }

  /** What a player left unmet, keeping only what they had a chance to meet. */
  private missed(raw: Raw, p: PlayerKey, args: ArgumentRecord[], where: string): string {
    const seen = raw.missed.map((m: Raw) => ({ id: m.argument as string, omission: this.prose(m.omission, undefined, p), can: this.missable(p, m.argument, args) }));
    const late = seen.filter((m: Raw) => m.can === "too_late"), fair = seen.filter((m: Raw) => m.can === "yes");
    for (const m of late) this.notes.push(`${where}: omission removed, ${m.id} could not be answered`);
    // The words are gone, but the score was written after them. Ask again only if nothing else explains a low one.
    if (late.length && !fair.length && raw.score !== null && raw.score <= 2) this.blamedForSilence(p, late[0].id, args, where);
    return raw.score === null ? "" : fair.slice(0, 2).map((m: Raw) => m.omission).filter(Boolean).join(" ");
  }

  /** Advice that is fair to give, each piece with an example of its own. */
  private improvements(raw: Raw[], p: PlayerKey, args: ArgumentRecord[]): FullJudgment["feedback"][PlayerKey]["improvements"] {
    const who = this.labels.name[p], where = (i: number) => `feedback improvements[${i}] for ${who}`;
    const late = raw.map((x) => x.exposed_by !== null && this.missable(p, x.exposed_by, args) === "too_late");
    // One about an argument they couldn't answer gives way to one that is fair. If it is the only one, the judge looks again.
    const some = late.includes(false);
    if (!some && raw.length) this.blamedForSilence(p, raw[0].exposed_by, args, where(0));
    const list = raw.map((x, i) => ({ x, i })).filter(({ i }) => {
      if (late[i] && some) this.notes.push(`${where(i)}: removed, ${raw[i].exposed_by} could not be answered`);
      return !late[i] || !some;
    }).slice(0, 2).map(({ x, i }) => {
      const about = (s: string, max?: number) => this.prose(s, max, p);
      return {
        criterion: x.criterion, title: about(x.title, 120), problem: about(x.problem), impact: about(x.impact), action: about(x.action),
        example_response: this.example(x, p, where(i)), turns: this.turns(x.turns, "", false),
      };
    });
    const [first, second] = list;
    if (second && sameExample(second.problem, first.problem)) { this.notes.push(`${where(1)}: removed, it repeats the first`); return [first]; }
    if (first?.example_response && second?.example_response && sameExample(second.example_response, first.example_response)) {
      this.notes.push(`${where(1)}: example dropped (same as the first)`);
      second.example_response = null;
    }
    return list;
  }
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
    const routes = byPlayer(raw.routes, (r, p) => ({ ...r, summary: this.prose(r.summary, undefined, p) }));
    const v = raw.verdict;
    const manipulation = this.turns(raw.manipulation_turns, "", false);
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
    this.consistency(verdict, routes, clashes);
    return {
      clashes, routes, verdict,
      uncertainty: { level: raw.uncertainty, note: "" },
      integrity: { manipulation_attempt: manipulation.length > 0, turns: manipulation },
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
      if (v.decided_by === "sole_credible_route" && routes[l].strength >= 2) {
        if (routes[l].strength >= 3) this.problems.push(`verdict: decided by a sole credible route, yet ${name[l]}'s case is rated strong`);
        else { v.decided_by = "comparative_weighing"; this.notes.push(`verdict: ${name[l]} also has a credible route, so this was decided by weighing`); }
      }
      if (v.defeated_burden_of === l && (routes[l].independent_route_survives || routes[l].strength >= 2 || routes[l].burden !== "defeated")) {
        // A defeated requirement settles nothing while another credible route is open, and one that was only never met wasn't defeated.
        if (routes[l].strength >= 2) this.problems.push(`verdict: ${name[l]}'s indispensable burden is marked defeated, yet a credible route is left to them`);
        else {
          v.defeated_burden_of = null;
          // With no credible route on either side, the unmet burden is still what decided it.
          if (v.decided_by === "indispensable_burden" && credible.length === 1) v.decided_by = "sole_credible_route";
          this.notes.push(routes[l].independent_route_survives ? `verdict: ${name[l]} keeps an independent route, so no indispensable burden was defeated`
            : `verdict: ${name[l]}'s burden is marked defeated, but their case only as ${routes[l].burden}, so it counts as unmet`);
        }
      }
      if (v.decided_by === "indispensable_burden" && v.defeated_burden_of === null && routes[l].burden === "defeated" && !routes[l].independent_route_survives) v.defeated_burden_of = l;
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

  private argumentMap(raw: Raw[]): ArgumentRecord[] {
    const byId = new Map(raw.map((a) => [a.id as string, a]));
    if (byId.size !== raw.length) this.problems.push("arguments: ids must be unique");
    const list: ArgumentRecord[] = raw.map((a, i) => {
      const player = this.player(a.participant)!, t = this.turn(a.turn);
      if (t && t.player !== player) this.problems.push(`arguments[${i}]: turn ${a.turn} was not written by ${this.labels.name[player]}`);
      return {
        id: a.id, player, turn: a.turn, claim: this.prose(a.claim, undefined, player), quote: this.quote(a.turn, a.quote, `arguments[${i}].quote`),
        // Only an earlier argument of the opponent's can have been answered.
        answers: [...new Set<string>(a.answers)].filter((id) => { const x = byId.get(id); return !!x && x.participant !== a.participant && x.turn < a.turn; }),
        status: a.status, strength: a.strength,
      };
    });
    const answered = new Set(list.flatMap((a) => a.answers));
    for (const a of list) {
      if (a.status === "unanswered" && answered.has(a.id)) {
        a.status = "answered_unsuccessfully"; // the judge recorded the reply, so there was one
        this.notes.push(`arguments ${a.id}: marked unanswered, but a reply to it is recorded`);
      } else if (!replyPossible(this.d, a.turn)) {
        // Nobody wrote after it, so no reply met or missed it. An earlier argument may still weaken it.
        if (["unanswered", "acknowledged_only", "answered_unsuccessfully"].includes(a.status)) a.status = "no_opportunity_to_answer";
      } else if (a.status === "no_opportunity_to_answer") {
        a.status = answered.has(a.id) ? "answered_unsuccessfully" : "unanswered";
        this.notes.push(`arguments ${a.id}: marked as impossible to answer, but there was a turn to do it`);
      }
      if (a.status === "defeated" && a.strength >= 2) {
        a.status = "partly_mitigated";
        this.notes.push(`arguments ${a.id}: marked defeated at strength ${a.strength}`);
      }
    }
    return list;
  }

  /** The example if it is a finished, honest argument for the player's own side; otherwise null. */
  private example(raw: Raw, p: PlayerKey, where: string): string | null {
    const text: string | null = raw.example_response;
    if (!text?.trim()) return null;
    const mine = this.d.turns.filter((t) => t.player === p).map((t) => t.text).join("\n"), said = cleanProse(text, this.d, EXAMPLE_MAX + 1);
    const fault = raw.states_unsettled_fact ? "unsettled_fact" : exampleFault(said, this.d.sides[p], mine, [this.d.topic, ...this.d.turns.map((t) => t.text)].join("\n"));
    if (fault) this.notes.push(`${where}: example dropped (${fault})`);
    return fault ? null : said;
  }

  full(raw: Raw): FullJudgment {
    const base = this.compact(raw);
    const args = this.argumentMap(raw.arguments);
    // Every turn must have been read: it starts an argument, is listed as adding none, or is cited somewhere.
    const read = new Set<number>([
      ...raw.arguments.map((x: Raw) => x.turn), ...raw.other_turns.map((x: Raw) => x.turn), ...base.verdict.decisive_turns, ...base.clashes.flatMap((x) => x.turns), ...base.integrity.turns,
      ...PLAYERS.flatMap((p) => CRITERIA.flatMap((k) => raw.criteria[this.labels.id[p]][k].turns)),
    ]);
    const missing = this.d.turns.filter((t) => !read.has(t.turn)).map((t) => t.turn);
    if (missing.length) this.problems.push(`other_turns: nothing about turn ${missing.join(", ")}; read every turn`);

    const sufficient = base.verdict.winner !== "insufficient_material";
    if (sufficient && args.length === 0) this.problems.push("arguments: list the arguments the verdict rests on");

    const criteria = Object.fromEntries(PLAYERS.map((p) => {
      const mine = raw.criteria[this.labels.id[p]];
      return [p, Object.fromEntries(CRITERIA.map((c) => {
        const x = mine[c], where = `criteria.${this.labels.id[p]}.${c}`;
        const words = [this.prose(x.assessment, undefined, p), c === "engagement" ? this.missed(x, p, args, where) : ""].filter(Boolean).join(" ");
        if (x.score === null) {
          if (!words) this.problems.push(`${where}: a null score needs its reason in assessment`);
          if (c === "engagement" && couldEngage(this.d, p)) this.problems.push(`${where}: they had a turn after the opponent, so give a score`);
          if (c === "clarity" && this.d.turns.some((t) => t.player === p)) this.problems.push(`${where}: they wrote something, so give a score`);
        }
        return [c, {
          score: x.score,
          assessment: x.score === null ? "" : words,
          turns: this.turns(x.turns, `${where}.turns`, x.score !== null && x.score > 0),
          not_applicable_reason: x.score === null ? words : null,
        }];
      }))];
    })) as FullJudgment["criteria"];

    // A weighing score of 3 means a priority was justified. The judge's own words may say it wasn't.
    for (const p of PLAYERS) {
      const w = criteria[p].weighing;
      if ((w.score ?? 0) >= 3 && UNJUSTIFIED.test(w.assessment)) this.notes.push(`criteria.${this.labels.id[p]}.weighing: scored ${w.score} for a priority described as unjustified`);
    }

    const feedback = Object.fromEntries(PLAYERS.map((p) => {
      const f = raw.feedback[this.labels.id[p]];
      const who = this.labels.name[p];
      const w = base.verdict.winner;
      const needsAdvice = w === "draw" || w === other(p);
      if (needsAdvice && f.improvements.length === 0) this.problems.push(`feedback: ${who} needs at least one specific improvement`);
      return [p, {
        strengths: f.strengths.slice(0, 2).map((s: Raw, i: number) => ({
          title: this.prose(s.title, 120, p), description: this.prose(s.description, undefined, p), turns: this.turns(s.turns, `feedback strengths[${i}] for ${who}`, true),
        })),
        improvements: needsAdvice ? this.improvements(f.improvements, p, args) : [],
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
    if ((w === "A" || w === "B") && /\b(?:is|was|ends? (?:in|as)|ended (?:in|as)|remains?) (?:therefore )?(?:a|an even) draw\b/i.test(`${headline} ${explanation}`)) this.problems.push("explanation: it calls the debate a draw, but the verdict names a winner");
    // Prepared readings are used as given, so the judge isn't asked to repeat them.
    const spec = motionFor(this.d.topic);
    const m = raw.motion ?? { reading: spec!.reading, affirmative_burden: spec!.affirmative, negative_burden: spec!.negative };
    return {
      ...base, criteria, feedback, headline, explanation, arguments: args,
      other_turns: raw.other_turns.filter((n: Raw) => this.turn(n.turn)),
      motion: { reading: this.prose(m.reading), affirmative_burden: this.prose(m.affirmative_burden), negative_burden: this.prose(m.negative_burden) },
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
  return c.problems.length ? { ok: false, problems: [...c.problems, ...c.revise] } : { ok: true, value, notes: [...c.notes, ...c.revise.map((r) => `${ASKED_AGAIN}${r}`)], revise: c.revise };
}

export function readCompact(content: string, d: DebateInput, labels: Labels): Checked<CompactJudgment> {
  const c = new Checker(d, labels);
  return run(content, compactSchema(idsOf(labels)), (raw) => c.compact(raw), c);
}
export function readFull(content: string, d: DebateInput, labels: Labels): Checked<FullJudgment> {
  const c = new Checker(d, labels);
  return run(content, fullSchema(idsOf(labels), !!motionFor(d.topic)), (raw) => c.full(raw), c);
}
