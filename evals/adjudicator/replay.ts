// Works out the margins of a finished run again under today's rules, from the findings its judges already
// gave. Free, and it changes nothing in the run. It shows what a rule does to old answers: it isn't an
// evaluation, because the judges were asked with the old instructions and might find other things now.
import { VERSIONS } from "../../supabase/functions/_shared/adjudicator/config.ts";
import { agreedMargin, escalationReasons } from "../../supabase/functions/_shared/adjudicator/route.ts";
import { burdenLost, credible, marginOf } from "../../supabase/functions/_shared/adjudicator/score.ts";
import { other, type CompactJudgment, type FullJudgment, type MarginLevel, type PlayerKey } from "../../supabase/functions/_shared/adjudicator/types.ts";
import type { BenchmarkCase } from "./format.ts";
import { margins, type Pair } from "./metrics/verdicts.ts";
import type { Run } from "./reporting/files.ts";
import { MARGIN } from "./reporting/words.ts";
import { PANEL, SINGLE, type Row } from "./rows.ts";
import { debateIn } from "./transformations.ts";

/** Policy 1.0, exactly as Phase 1 ran it. Kept only so its figures can be reproduced. */
export function marginV1(j: CompactJudgment): MarginLevel {
  const w = j.verdict.winner;
  if (w !== "A" && w !== "B") return 0;
  const l = other(w), win = j.routes[w].strength, lose = j.routes[l].strength;
  if (win >= 3 && lose === 0) return 4;
  if (j.verdict.defeated_burden_of === l && lose <= 1 && !j.routes[l].independent_route_survives) return 3;
  if (win >= 3 && lose <= 1) return 3;
  if (j.verdict.decided_by === "substantive_tiebreaker") return 1;
  return j.verdict.advantage === "material" ? 2 : 1;
}

/** Policy 1.1 and 1.2: the verdict's word alone could make an unmet burden a defeated one. */
export function marginV12(j: CompactJudgment): MarginLevel {
  const w = j.verdict.winner;
  if (w !== "A" && w !== "B") return 0;
  const l = other(w), win = j.routes[w].strength, lose = j.routes[l].strength;
  const lost = !j.routes[l].independent_route_survives && lose < 2 && (j.verdict.defeated_burden_of === l || j.routes[l].burden === "defeated");
  if (win >= 3 && lose === 0) return 4;
  if (lost) return 3;
  if (win >= 2 && lose < 2) return win >= 3 || lose === 0 ? 3 : 2;
  if (j.verdict.decided_by === "substantive_tiebreaker") return 1;
  return win >= 2 && j.verdict.advantage === "material" ? 2 : 1;
}

export interface Recalculated {
  case: string; winner: PlayerKey | "draw"; expected: number; acceptable: number[]; right: boolean;
  /** Each judge's own margin, before and after. */
  judges: { role: string; before: number; after: number }[];
  before: number; /** Null: the new rules would ask Sol, whose answer nobody has. */ after: number | null; reason: string;
  /** Escalation, before and after. */ sol: [boolean, boolean];
}
const say = (j: CompactJudgment) => {
  const w = j.verdict.winner as PlayerKey, l = other(w);
  return burdenLost(j, l) ? "the loser's burden was defeated with no other route left"
    : credible(j, w) && !credible(j, l) ? `only the winner had a credible route (${j.routes[w].strength} against ${j.routes[l].strength})`
    : credible(j, l) ? `both had credible routes, with a ${j.verdict.advantage} advantage` : "neither had a credible route";
};
const BASIS = { same: "", higher_supported: " The judge with the smaller margin also found nothing of the loser's case standing, so the larger one stands.", lower_stands: " One judge still found something substantial on the loser's side, so the smaller one stands." };

export function recalculate(run: Run) {
  if (run.manifest.judges === "single") return recalculateSingle(run);
  const byId = new Map(run.cases.map((c) => [c.id, c])), list: Recalculated[] = [], left: string[] = [];
  const before: Pair[] = [], after: Pair[] = [];
  for (const row of run.rows.filter((r) => r.config === PANEL && r.variant === "original" && r.repeat === 0)) {
    const c = byId.get(row.case) as BenchmarkCase, of = (role: string) => row.calls.filter((x) => x.role === role && x.valid).at(-1)?.judgment ?? null;
    const [one, two, chief] = [of("primary") as FullJudgment | null, of("independent"), of("chief")];
    if (row.status !== "completed" || row.margin === null || !one || !two) { left.push(row.case); continue; }
    const old = chief ? marginV1(chief) : Math.min(marginV1(one), marginV1(two));
    if (old !== row.margin) throw new Error(`${row.case}: the old rule gives ${old}, but the run recorded ${row.margin}. The saved findings can't be trusted for a recalculation.`);
    const asks = escalationReasons(one, two, debateIn(c, row.variant)).length > 0;
    const agreed = agreedMargin(one, two), now = chief ? marginOf(chief) : asks ? null : agreed.level;
    const judges = ([["Luna 1", one], ["Luna 2", two], ["Sol", chief]] as const).flatMap(([role, j]) => (j ? [{ role, before: marginV1(j), after: marginOf(j) }] : []));
    const base = chief ?? one;
    list.push({
      case: c.id, winner: row.verdict as PlayerKey | "draw", expected: c.reference.margin!, acceptable: c.reference.acceptable_margins, right: row.verdict === c.reference.winner, judges, before: old, after: now, sol: [!!chief, asks],
      reason: row.verdict === "draw" ? "A draw." : now === null ? "The two first judges are now two levels apart, so Sol would be asked."
        : chief ? `Sol: ${say(base)}.` : say(one) === say(two) ? `Both judges: ${say(one)}.${BASIS[agreed.basis]}` : `Luna 1: ${say(one)}. Luna 2: ${say(two)}.${BASIS[agreed.basis]}`,
    });
    before.push({ c, row });
    if (now !== null) after.push({ c, row: { ...row, margin: now } satisfies Row });
  }
  return { list, left, before: margins(before), after: margins(after) };
}

/** One judge decided: every repeat counts, and nobody else would be asked. */
function recalculateSingle(run: Run) {
  const byId = new Map(run.cases.map((c) => [c.id, c])), list: Recalculated[] = [], left: string[] = [];
  const before: Pair[] = [], after: Pair[] = [];
  for (const row of run.rows.filter((r) => r.config === SINGLE && r.variant === "original")) {
    const c = byId.get(row.case) as BenchmarkCase, id = row.repeat ? `${c.id} #${row.repeat + 1}` : c.id;
    const j = row.calls.filter((x) => x.role === "primary" && x.valid).at(-1)?.judgment;
    if (row.status !== "completed" || row.margin === null || !j) { left.push(id); continue; }
    const old = marginV12(j), now = marginOf(j);
    if (old !== row.margin) throw new Error(`${id}: the old rule gives ${old}, but the run recorded ${row.margin}. The saved findings can't be trusted for a recalculation.`);
    list.push({
      case: id, winner: row.verdict as PlayerKey | "draw", expected: c.reference.margin!, acceptable: c.reference.acceptable_margins, right: row.verdict === c.reference.winner,
      judges: [{ role: "Luna", before: old, after: now }], before: old, after: now, sol: [false, false], reason: row.verdict === "draw" ? "A draw." : `Luna: ${say(j)}.`,
    });
    before.push({ c, row });
    after.push({ c, row: { ...row, margin: now } satisfies Row });
  }
  return { list, left, before: margins(before), after: margins(after) };
}

export function recalculation(run: Run): string {
  const r = recalculate(run), name = (n: number | null) => (n === null ? "Sol would decide" : MARGIN[n]);
  const count = (f: (x: Recalculated) => number | null, n: number) => r.list.filter((x) => f(x) === n).length;
  const metric = (label: string, k: "exact" | "acceptable" | "adjacent") => { const f = (m: (typeof r.before)[typeof k]) => (m.value === null ? "not measured" : `${m.n} of ${m.d} (${(100 * m.value).toFixed(1)}%)`); return `| ${label} | ${f(r.before[k])} | ${f(r.after[k])} |`; };
  const changed = r.list.filter((x) => x.before !== x.after), judgeChanges = r.list.filter((x) => x.before === x.after && x.judges.some((j) => j.before !== j.after));
  return `# Margins recalculated from the saved findings of run ${run.manifest.run_id}

**A retrospective recalculation, not a new evaluation.** No model was asked anything. The judges' findings are the ones recorded on ${run.manifest.date.slice(0, 10)} (instructions ${run.manifest.versions.prompt}); only the arithmetic that turns findings into a margin is new (policy ${run.manifest.versions.policy} before, ${VERSIONS.policy} now). These debates were used to find the problem, so a better match here is expected and is not evidence of accuracy. The original results are unchanged.

## Overall

Matches are counted over debates whose winner was right and wasn't a draw, against the reference answers.

| | Before | Recalculated |
|---|---|---|
${metric("Exact margin", "exact")}
${metric("Acceptable margin", "acceptable")}
${metric("Within one level", "adjacent")}

| Margin | Before | Recalculated |
|---|---|---|
${MARGIN.map((m, i) => `| ${m} | ${count((x) => x.before, i)} | ${count((x) => x.after, i)} |`).join("\n")}
| Sol would decide | 0 | ${r.list.filter((x) => x.after === null).length} |

Winners and ratings can't change here: a margin never affects either. Debates sent to Sol: ${r.list.filter((x) => x.sol[0]).length} before, ${r.list.filter((x) => x.sol[1]).length} under the new rules.${r.left.length ? ` Not recalculated (no margin was recorded): ${r.left.join(", ")}.` : ""}

## Every changed debate

| Debate | Before | Recalculated | Expected (acceptable) | Why |
|---|---|---|---|---|
${changed.map((x) => `| ${x.case}${x.right ? "" : " (wrong winner)"} | ${name(x.before)} | ${name(x.after)} | ${name(x.expected)} (${x.acceptable.map((m) => MARGIN[m]).join(", ")}) | ${x.reason} |`).join("\n") || "| none | | | | |"}

## Unchanged

| Debate | Margin | Expected (acceptable) | Why |
|---|---|---|---|
${r.list.filter((x) => x.before === x.after).map((x) => `| ${x.case} | ${name(x.after)} | ${name(x.expected)} (${x.acceptable.map((m) => MARGIN[m]).join(", ")}) | ${x.reason} |`).join("\n")}
${judgeChanges.length ? `\nIn ${judgeChanges.map((x) => x.case).join(", ")} a single judge's own margin moved, but the published one did not.\n` : ""}`;
}
