// A run's folder. Everything after `adjudications.jsonl`, `cases.json`, `manifest.json` and
// `review-annotations.json` is worked out from those four, so a report can be made again for free.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { BenchmarkCase } from "../format.ts";
import { analyze, readTargets, type Analysis } from "../metrics/index.ts";
import { itemId, reviewProblems, settle, type Review } from "../reviewers/review.ts";
import type { Manifest, Row } from "../rows.ts";
import { report } from "./content.ts";
import { failures } from "./failures.ts";
import { html } from "./html.ts";
import { markdown } from "./markdown.ts";

export interface Run { manifest: Manifest; cases: BenchmarkCase[]; rows: Row[]; reviews: Review[] }
/** Quotes what needs it, and stops a spreadsheet from running text that starts like a formula. */
const field = (x: unknown) => { let s = x === null || x === undefined ? "" : String(x); if (typeof x === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, "\"\"")}"` : s; };
export const csv = (rows: Record<string, unknown>[]) => (rows.length ? `${[Object.keys(rows[0]), ...rows.map((r) => Object.values(r))].map((r) => r.map(field).join(",")).join("\r\n")}\r\n` : "");
const json = (x: unknown) => `${JSON.stringify(x, null, 1)}\n`;

export function saveRun(folder: string, run: Run): Analysis {
  mkdirSync(folder, { recursive: true });
  const write = (name: string, text: string) => writeFileSync(join(folder, name), text);
  write("manifest.json", json(run.manifest));
  write("cases.json", json(run.cases));
  write("adjudications.jsonl", run.rows.map((r) => `${JSON.stringify(r)}\n`).join(""));
  write("review-annotations.json", json(run.reviews));
  return writeReports(folder, run);
}
export function readRun(folder: string): Run {
  const read = (name: string) => { const p = join(folder, name); if (!existsSync(p)) throw new Error(`${folder} isn't a run: ${name} is missing`); return readFileSync(p, "utf8"); };
  const run: Run = { manifest: JSON.parse(read("manifest.json")), cases: JSON.parse(read("cases.json")), rows: read("adjudications.jsonl").split("\n").filter(Boolean).map((l) => JSON.parse(l)), reviews: JSON.parse(read("review-annotations.json")) };
  const problems = checkReviews(run);
  if (problems.length) throw new Error(`${join(folder, "review-annotations.json")}:\n  ${problems.slice(0, 20).join("\n  ")}`);
  return run;
}
export function checkReviews({ rows, cases, reviews }: Run): string[] {
  const byItem = new Map(rows.map((r) => [itemId(r), r])), byId = new Map(cases.map((c) => [c.id, c]));
  return reviews.flatMap((v, i) => {
    const row = byItem.get(v?.item);
    return !row?.final ? [`review ${i + 1}: no judgment ${v?.item} in this run`] : reviewProblems(v, row, byId.get(row.case)!).map((p) => `${v.item}: ${p}`);
  });
}

export function writeReports(folder: string, run: Run): Analysis {
  const { manifest, cases, rows, reviews } = run, simulated = manifest.mode === "simulated";
  const a = analyze(rows, cases, reviews, manifest, readTargets()), failed = failures(rows, cases, a, settle(reviews).byItem), content = report(a, failed);
  const byId = new Map(cases.map((c) => [c.id, c])), write = (name: string, text: string) => writeFileSync(join(folder, name), text);
  write("metrics.json", json({ simulated, ...a, manifest: undefined }));
  write("summary.json", json({
    simulated, run_id: manifest.run_id, folder: basename(folder), date: manifest.date, main_suite: a.main, reference_answers: a.main === "functional" ? "developer-written" : "independent",
    separate_debates: a.counts.debates, judgments: a.counts.adjudications, requests: a.counts.calls, budget: manifest.budget, quality_index: a.composite.score, critical_failures: a.critical,
    targets: a.targets.map((t) => ({ id: t.id, value: t.metric.value, counted: [t.metric.n, t.metric.d], interval: t.metric.ci, target: `${t.op} ${t.target}`, status: t.state, whole_interval_meets_target: t.supported })),
  }));
  write("cases.csv", csv(rows.map((r) => {
    const c = byId.get(r.case)!;
    return {
      simulated, case: r.case, family: c.family_id, suite: c.suite, author: c.reference.author_type, config: r.config, variant: r.variant, repeat: r.repeat, status: r.status,
      expected: c.reference.winner, acceptable: c.reference.acceptable_outcomes.join(" "), expected_margin: c.reference.margin, verdict: r.verdict, margin: r.margin, matches: r.verdict === c.reference.winner, is_acceptable: r.verdict !== null && c.reference.acceptable_outcomes.includes(r.verdict),
      luna_1: r.primary?.winner, luna_2: r.independent?.winner, sol: r.chief?.winner, escalation: r.reasons.join(" "), cost_usd: r.calls.reduce((s, x) => s + (x.cost ?? 0), 0), wall_ms: r.wall_ms, error: r.error,
    };
  })));
  write("calls.csv", csv(rows.flatMap((r) => r.calls.map((c) => ({
    simulated, case: r.case, config: r.config, variant: r.variant, repeat: r.repeat, role: c.role, attempt: c.attempt, model: c.model, effort: c.effort, valid: c.valid, refused: c.refused, error: c.error, problems: c.problems.join("; "),
    input: c.input, cached: c.cached, output: c.output, reasoning: c.reasoning, cost_usd: c.cost, latency_ms: c.latency_ms,
  })))));
  write("failures.json", json(failed));
  write("report.html", html(content));
  write("report.md", markdown(content));
  return a;
}
