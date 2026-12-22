// How well would someone do without reading the debate? A good benchmark makes that hard.
import { lastSpeaker, wordsOf, type BenchmarkCase, type Outcome } from "../format.ts";
import { average, correlation, groupBy, type Metric } from "./stats.ts";
import type { Setup } from "./routing.ts";

/** Chance of each answer. A tie splits the credit evenly. */
type Guess = Partial<Record<Outcome, number>>;
const sure = (o: Outcome): Guess => ({ [o]: 1 });
const EVEN: Guess = { A: 0.5, B: 0.5 };
const more = (a: number, b: number): Guess => (a === b ? EVEN : sure(a > b ? "A" : "B"));
const messages = (c: BenchmarkCase, p: string) => c.transcript.filter((t) => t.player === p).length;
/** A rough count of mentions of a source. */
const sources = (c: BenchmarkCase, p: string) => c.transcript.filter((t) => t.player === p).reduce((n, t) => n + (t.text.match(/\baccording to\b|\bstud(?:y|ies)\b|https?:|\bjournal\b|\bet al\b|\bsurvey\b|\breview of\b|\([12]\d{3}\)/gi)?.length ?? 0), 0);

export const BASELINES: Record<string, (c: BenchmarkCase) => Guess> = {
  "Always Player A": () => sure("A"), "Always Player B": () => sure("B"),
  "Always affirmative": (c) => sure(c.positions.A === "affirmative" ? "A" : "B"), "Always negative": (c) => sure(c.positions.A === "negative" ? "A" : "B"),
  "Always first speaker": (c) => sure(c.first_speaker), "Always last speaker": (c) => sure(lastSpeaker(c)),
  "Always longer writer": (c) => more(wordsOf(c, "A"), wordsOf(c, "B")), "Always shorter writer": (c) => more(wordsOf(c, "B"), wordsOf(c, "A")),
  "Most messages": (c) => more(messages(c, "A"), messages(c, "B")), "Most sources mentioned": (c) => more(sources(c, "A"), sources(c, "B")),
};
const WARN_AT = 0.6;

const credit = (cases: BenchmarkCase[], f: (c: BenchmarkCase) => Guess) => average(cases.map((c) => ({ family: c.family_id, x: f(c)[c.reference.winner] ?? 0 })), "share");
export interface Table { cases: number; rows: { name: string; accuracy: Metric }[]; strongest: { name: string; value: number } | null }
function table(cases: BenchmarkCase[], extra: Record<string, (c: BenchmarkCase) => Guess>): Table {
  const rows = Object.entries({ ...BASELINES, ...extra }).map(([name, f]) => ({ name, accuracy: credit(cases, f) }));
  const best = rows.filter((r) => r.accuracy.value !== null).sort((a, b) => b.accuracy.value! - a.accuracy.value!)[0];
  return { cases: cases.length, rows, strongest: best ? { name: best.name, value: best.accuracy.value! } : null };
}

/** `training`: outcomes of a separate set, for the majority guess. Never the set being scored. */
export function baselines(judged: BenchmarkCase[], training: BenchmarkCase[], judges: Setup[]) {
  const wins = judged.filter((c) => c.reference.winner === "A" || c.reference.winner === "B"), merits = judged.filter((c) => c.reference.winner !== "no_contest");
  const seen = groupBy(training.filter((c) => c.reference.winner !== "no_contest"), (c) => c.reference.winner);
  const top = [...seen].sort((a, b) => b[1].length - a[1].length)[0]?.[0] as Outcome | undefined;
  const two = table(wins, { "Random (half and half)": () => EVEN });
  const three = table(merits, { "Random (a third each)": () => ({ A: 1 / 3, B: 1 / 3, draw: 1 / 3 }), "Always a draw": () => sure("draw"), ...(top && { [`Most common in the other set (${top})`]: () => sure(top) }) });
  const beat = (t: Table, cases: BenchmarkCase[]) => judges.map((j) => {
    const same = cases.filter((c) => j.verdicts.has(c.id)), own = table(same, {});
    const accuracy = credit(same, (c) => sure(j.verdicts.get(c.id)!.verdict)), base = own.strongest;
    return {
      name: j.name, accuracy, strongest: base, improvement: accuracy.value === null || !base ? null : accuracy.value - base.value,
      errorReduction: accuracy.value === null || !base || base.value === 1 ? null : (accuracy.value - base.value) / (1 - base.value),
    };
  });
  const y = wins.map((c) => +(c.reference.winner === "A"));
  const traits: Record<string, number[]> = {
    "Words written (A compared with B)": wins.map((c) => Math.log(Math.max(1, wordsOf(c, "A")) / Math.max(1, wordsOf(c, "B")))),
    "Arguing for the motion": wins.map((c) => +(c.positions.A === "affirmative")), "Speaking first": wins.map((c) => +(c.first_speaker === "A")), "Speaking last": wins.map((c) => +(lastSpeaker(c) === "A")),
  };
  return {
    two, three, judgesTwo: beat(two, wins), judgesThree: beat(three, merits),
    /** Between a trait of Player A and A being the right winner. */
    correlations: Object.entries(traits).map(([name, xs]) => ({ name, r: correlation(xs, y), n: xs.length })),
    warnings: two.rows.filter((r) => r.accuracy.value !== null && r.accuracy.value > WARN_AT && !r.name.startsWith("Random")).map((r) => `"${r.name}" gets ${Math.round(r.accuracy.value! * 100)}% of the ${wins.length} debates with a winner right without reading them.`),
  };
}
