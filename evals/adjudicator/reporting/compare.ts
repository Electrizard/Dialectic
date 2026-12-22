// Two runs side by side, only on judgments of the same unchanged debates.
import type { BenchmarkCase } from "../format.ts";
import { analyze } from "../metrics/index.ts";
import { bootstrap, mcnemar, mean, SEED, sum } from "../metrics/stats.ts";
import { isOriginal } from "../format.ts";
import { inputHash, referenceHash } from "../load.ts";
import { isMain, type Row } from "../rows.ts";
import type { Report } from "./blocks.ts";
import type { Run } from "./files.ts";
import { percent, result, seconds, signedNumber, usd } from "./words.ts";

/** The judge under test counts as the same thing in both runs, one judge or a panel. */
const spot = (r: Row) => [r.case, isMain(r.config) ? "judge" : r.config, r.variant, r.repeat].join("|");
const cost = (r: Row) => sum(r.calls.map((c) => c.cost ?? 0));

const WHO = { single: "One judge", panel: "A panel" };

export function compareRuns(a: Run, b: Run) {
  if (a.manifest.mode !== b.manifest.mode) throw new Error("A simulated run can't be compared with a real one");
  const [A, B] = [a, b].map((r) => new Map(r.cases.map((c) => [c.id, c]))), same = (x: BenchmarkCase, y: BenchmarkCase) => inputHash(x) === inputHash(y) && referenceHash(x) === referenceHash(y);
  const ids = (xs: Map<string, BenchmarkCase>, ys: Map<string, BenchmarkCase>) => [...xs.keys()].filter((id) => !ys.has(id));
  const changed = [...A.keys()].filter((id) => B.has(id) && !same(A.get(id)!, B.get(id)!)), kept = new Set([...A.keys()].filter((id) => B.has(id) && !changed.includes(id)));
  const after = new Map(b.rows.map((r) => [spot(r), r]));
  const pairs = a.rows.filter((r) => kept.has(r.case) && r.status !== "budget").flatMap((r) => { const y = after.get(spot(r)); return y && y.status !== "budget" ? [{ c: A.get(r.case)!, x: r, y }] : []; });
  const ok = (c: BenchmarkCase, r: Row) => r.status === "completed" && r.verdict !== null && c.reference.acceptable_outcomes.includes(r.verdict);
  const items = pairs.filter((p) => isMain(p.x.config) && p.x.variant === "original" && p.x.repeat === 0 && isOriginal(p.c)).map((p) => ({ family: p.c.family_id, id: p.c.id, before: ok(p.c, p.x), after: ok(p.c, p.y), p }));
  const gap = (xs: typeof items) => mean(xs.map((i) => +i.after - +i.before));
  const keys = new Set(pairs.map((p) => spot(p.x)));
  // Every figure is worked out again on the shared judgments, so a different selection can't pass for a change in quality.
  const only = (r: Run) => analyze(r.rows.filter((x) => keys.has(spot(x))), r.cases.filter((c) => kept.has(c.id)), r.reviews, r.manifest);
  const [before, now] = [only(a), only(b)], costs = [mean(items.map((i) => cost(i.p.x))), mean(items.map((i) => cost(i.p.y)))], difference = gap(items);
  const extra = costs[0] === null || costs[1] === null ? null : costs[1] - costs[0];
  return {
    added: ids(B, A), removed: ids(A, B), changed, shared: pairs.length, debates: items.length,
    accuracy: { before: mean(items.map((i) => +i.before)), after: mean(items.map((i) => +i.after)), difference, ci: bootstrap(items, gap, SEED), p: mcnemar(items.filter((i) => i.before && !i.after).length, items.filter((i) => i.after && !i.before).length) },
    broken: items.filter((i) => i.before && !i.after).map((i) => i.id), fixed: items.filter((i) => i.after && !i.before).map((i) => i.id),
    cost: { before: costs[0], after: costs[1] },
    /** Accuracy points bought by each extra dollar per 1,000 debates; null unless it costs more. */
    pointsPerDollar: extra === null || difference === null || extra <= 0 ? null : (100 * difference) / (1000 * extra),
    targets: before.targets.flatMap((t) => { const after = now.targets.find((x) => x.id === t.id); return after ? [{ label: t.label, before: t, after }] : []; }),
    escalation: [before.routing.escalation, now.routing.escalation], time: [before.latency.all.p50, now.latency.all.p50],
    notes: [
      ...((a.manifest.judges ?? "panel") !== (b.manifest.judges ?? "panel") ? [`${WHO[a.manifest.judges ?? "panel"]} before, ${WHO[b.manifest.judges ?? "panel"].toLowerCase()} after`] : []),
      ...(a.manifest.versions.prompt !== b.manifest.versions.prompt ? [`Prompts ${a.manifest.versions.prompt} and ${b.manifest.versions.prompt}`] : []),
      ...(JSON.stringify(a.manifest.config) !== JSON.stringify(b.manifest.config) ? ["Different models or effort"] : []),
      ...(pairs.length && pairs.every((p) => p.x.key === p.y.key) ? ["Same debates, prompts and models: any difference is chance or a change in the pipeline's code"] : []),
    ],
  };
}
export function comparison(a: Run, b: Run): Report {
  const c = compareRuns(a, b), list = (xs: string[]) => (xs.length ? xs.join(", ") : "None"), simulated = a.manifest.mode === "simulated";
  return {
    title: "Two runs compared", simulated, intro: simulated ? "SIMULATED DATA — NOT REAL ADJUDICATION RESULTS" : `Only judgments of the ${c.debates} original debates that neither run changed are compared.`,
    facts: [["Before", `${a.manifest.run_id}, ${a.manifest.date.slice(0, 10)}`], ["After", `${b.manifest.run_id}, ${b.manifest.date.slice(0, 10)}`], ["Shared judgments", String(c.shared)], ["What differs", list(c.notes)]],
    sections: [
      { id: "result", title: "Result", blocks: [
        { kind: "table", head: ["", "Before", "After", "Change"], rows: [
          ["Acceptable verdict", percent(c.accuracy.before), percent(c.accuracy.after), c.accuracy.difference === null ? "None" : `${signedNumber(100 * c.accuracy.difference, 1)} points`],
          ["Cost per debate", usd(c.cost.before), usd(c.cost.after), c.cost.before === null || c.cost.after === null ? "None" : usd(c.cost.after - c.cost.before)],
          ["Median time", seconds(c.time[0]), seconds(c.time[1]), ""], ["Sent to the chief", result(c.escalation[0]), result(c.escalation[1]), ""],
        ] },
        { kind: "text", text: c.accuracy.ci ? `95% interval for the change: ${signedNumber(100 * c.accuracy.ci[0], 1)} to ${signedNumber(100 * c.accuracy.ci[1], 1)} points. ${c.accuracy.p === null ? "No verdict went from right to wrong or back." : `A gap this large would come up by chance with probability ${c.accuracy.p.toFixed(2)}.`}` : "Too few shared debates for an interval." },
        { kind: "text", text: c.pointsPerDollar === null ? "The second run doesn't cost more, so there is no price for the difference." : `Each extra dollar per 1,000 debates goes with ${signedNumber(c.pointsPerDollar, 2)} accuracy points.` },
        { kind: "table", title: "Which debates", head: ["", "Debates"], rows: [["Now wrong", list(c.broken)], ["Now right", list(c.fixed)], ["Only in the second run", list(c.added)], ["Only in the first run", list(c.removed)], ["Changed, so not compared", list(c.changed)]] },
      ] },
      { id: "targets", title: "Targets", blocks: [{ kind: "table", head: ["Measure", "Before", "After", "Status now"], rows: c.targets.map((t) => [t.label, result(t.before.metric), result(t.after.metric), { text: t.after.state, state: t.after.state }]) }] },
    ],
  };
}
